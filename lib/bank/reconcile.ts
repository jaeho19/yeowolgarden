/**
 * 운영자가 하는 입금 대조 처리 (어드민 '입금 대조' 화면).
 *
 *   신청 연결   미매칭·다른 계좌 입금 → 신청 확정 (해제된 신청이면 되살린다)
 *   무관한 입금 미매칭 → IGNORED
 *   일괄 해제   구획 HELD → AVAILABLE        신청 PENDING_PAYMENT → RELEASED
 *   되살리기    구획 AVAILABLE → CONFIRMED   신청 RELEASED → CONFIRMED
 *
 * 미입금 해제는 자동으로 하지 않는다. 운영자가 목록을 보고 고른 신청만,
 * 두 계좌가 모두 그 신청의 기한 뒤에 성공적으로 반영됐을 때만 푼다.
 *
 * 참고: docs/02-design/features/site-renewal-2027.design.md 4.2, 7.3
 */
import { and, eq, inArray, lt, sql } from 'drizzle-orm'

import {
  applications,
  auditLogs,
  bankSyncs,
  bankTransactions,
  plots,
  type BankTransaction,
} from '@/db/schema'
import type { AppDb, DbReader } from '@/db/types'
import { candidatesFor, type MatchApplication } from '@/lib/bank/match'
import { coveredUntilOf, overdueStateOf } from '@/lib/bank/overdue'
import {
  auditRow,
  confirmInTx,
  loadMatchApplications,
  reviveInTx,
  type SettleOptions,
} from '@/lib/bank/settle'
import { CORP_KEYS, type CorpKey } from '@/lib/corps'
import { DomainError } from '@/lib/errors'
import { readSeason } from '@/lib/season'
import { writeTx } from '@/lib/write-tx'

const OPEN_STATUSES = ['UNMATCHED', 'WRONG_ACCOUNT'] as const

/** 계좌별 마지막 성공 반영의 조회 시각. 반영된 적이 없으면 null */
export async function lastOkFetchedAt(
  db: DbReader
): Promise<Record<CorpKey, Date | null>> {
  const rows = await db
    .select({
      corp: bankSyncs.corp,
      at: sql<number>`max(${bankSyncs.fetchedAt})`,
    })
    .from(bankSyncs)
    .where(eq(bankSyncs.status, 'OK'))
    .groupBy(bankSyncs.corp)
    .all()

  const out = Object.fromEntries(CORP_KEYS.map((key) => [key, null])) as Record<
    CorpKey,
    Date | null
  >
  for (const row of rows) out[row.corp] = new Date(Number(row.at))
  return out
}

/** 처리하지 않은 입금 (미매칭, 다른 계좌 입금). 오래된 것부터 */
export function listOpenDeposits(db: DbReader): Promise<BankTransaction[]> {
  return db
    .select()
    .from(bankTransactions)
    .where(inArray(bankTransactions.matchStatus, OPEN_STATUSES))
    .orderBy(bankTransactions.txAt, bankTransactions.createdAt)
    .all()
}

/**
 * 처리하지 않은 입금의 추정 후보인 입금 대기 신청들.
 * 그 입금을 처리하기 전에는 일괄 해제에서 뺀다.
 */
export function heldByOpenDeposits(
  open: readonly BankTransaction[],
  apps: readonly MatchApplication[]
): Set<string> {
  const ids = new Set<string>()
  for (const row of open) {
    const deposit = {
      corp: row.corp,
      amountKrw: row.amountKrw,
      depositor: row.depositorRaw,
    }
    for (const app of candidatesFor(deposit, apps)) {
      if (app.status === 'PENDING_PAYMENT') ids.add(app.id)
    }
  }
  return ids
}

/**
 * 미매칭 입금이나 다른 계좌 입금을 신청에 연결해 확정한다.
 * 기한이 지나 해제된 신청이면 되살린다 (구획이 비어 있을 때만).
 *
 * 오류: NOT_FOUND, TX_ALREADY_HANDLED, NOT_LINKABLE,
 *       PLOT_NOT_AVAILABLE, APPLICANT_HAS_ACTIVE
 */
export async function linkTransaction(
  db: AppDb,
  input: { transactionId: string; applicationId: string },
  now: Date = new Date()
): Promise<{ plotNumber: number; revived: boolean }> {
  return writeTx(db, async (tx) => {
    const row = await tx
      .select({ status: bankTransactions.matchStatus })
      .from(bankTransactions)
      .where(eq(bankTransactions.id, input.transactionId))
      .get()
    if (!row) throw new DomainError('NOT_FOUND', '없는 입금입니다.')
    if (row.status !== 'UNMATCHED' && row.status !== 'WRONG_ACCOUNT') {
      throw new DomainError('TX_ALREADY_HANDLED')
    }

    const app = await tx
      .select({ status: applications.status })
      .from(applications)
      .where(eq(applications.id, input.applicationId))
      .get()
    if (!app) throw new DomainError('NOT_FOUND', '없는 신청입니다.')

    const options: SettleOptions = {
      actor: 'admin',
      by: 'ADMIN',
      bankTransactionId: input.transactionId,
      now,
    }
    let plotNumber: number
    if (app.status === 'PENDING_PAYMENT') {
      const confirmed = await confirmInTx(tx, input.applicationId, options)
      if (!confirmed) throw new DomainError('NOT_LINKABLE')
      plotNumber = confirmed.plotNumber
    } else if (app.status === 'RELEASED') {
      plotNumber = (await reviveInTx(tx, input.applicationId, options)).plotNumber
    } else {
      throw new DomainError('NOT_LINKABLE')
    }

    await tx
      .update(bankTransactions)
      .set({
        matchStatus: 'MATCHED',
        matchReason: null,
        applicationId: input.applicationId,
        matchedBy: 'ADMIN',
      })
      .where(eq(bankTransactions.id, input.transactionId))

    return { plotNumber, revived: app.status === 'RELEASED' }
  })
}

/**
 * 참여 신청과 무관한 입금으로 표시한다 (퇴비 대금 등). 다시 대조하지 않는다.
 *
 * 오류: NOT_FOUND, TX_ALREADY_HANDLED
 */
export async function ignoreTransaction(
  db: AppDb,
  transactionId: string,
  now: Date = new Date()
): Promise<void> {
  await writeTx(db, async (tx) => {
    const ignored = await tx
      .update(bankTransactions)
      .set({
        matchStatus: 'IGNORED',
        matchReason: null,
        applicationId: null,
        matchedBy: 'ADMIN',
      })
      .where(
        and(
          eq(bankTransactions.id, transactionId),
          inArray(bankTransactions.matchStatus, OPEN_STATUSES)
        )
      )
      .returning({ id: bankTransactions.id })
    if (ignored.length === 0) {
      const exists = await tx
        .select({ id: bankTransactions.id })
        .from(bankTransactions)
        .where(eq(bankTransactions.id, transactionId))
        .get()
      throw exists
        ? new DomainError('TX_ALREADY_HANDLED')
        : new DomainError('NOT_FOUND', '없는 입금입니다.')
    }

    await tx
      .insert(auditLogs)
      .values(
        auditRow('IGNORE_BANK_TX', 'BankTransaction', transactionId, 'admin', {}, now)
      )
  })
}

/**
 * 기한이 지난 미입금 신청을 한꺼번에 해제한다. 구획이 바로 풀린다.
 *
 * 고른 신청 가운데 지금도 조건이 맞는 것만 푼다:
 * 입금 대기이고, 기한이 지났고, 두 계좌가 모두 그 기한 뒤에 성공적으로 반영됐고,
 * 처리하지 않은 입금의 후보가 아닐 것.
 */
export async function releaseOverdue(
  db: AppDb,
  applicationIds: readonly string[],
  now: Date = new Date()
): Promise<{ released: number[]; skipped: number }> {
  const wanted = new Set(applicationIds)

  return writeTx(db, async (tx) => {
    const { seasonYear } = await readSeason(tx, now)
    const coveredUntil = coveredUntilOf(await lastOkFetchedAt(tx))
    const held = heldByOpenDeposits(
      await listOpenDeposits(tx),
      await loadMatchApplications(tx, seasonYear)
    )
    const overdue = await tx
      .select({
        id: applications.id,
        plotId: applications.plotId,
        plotNumber: applications.plotNumber,
        paymentDueAt: applications.paymentDueAt,
      })
      .from(applications)
      .where(
        and(
          eq(applications.seasonYear, seasonYear),
          eq(applications.status, 'PENDING_PAYMENT'),
          lt(applications.paymentDueAt, now)
        )
      )
      .all()

    const released: number[] = []
    for (const app of overdue) {
      if (!wanted.has(app.id)) continue
      const state = overdueStateOf({
        paymentDueAt: app.paymentDueAt,
        coveredUntil,
        hasOpenDeposit: held.has(app.id),
      })
      if (state !== 'RELEASABLE') continue

      const done = await tx
        .update(applications)
        .set({ status: 'RELEASED', releasedAt: now })
        .where(
          and(
            eq(applications.id, app.id),
            eq(applications.status, 'PENDING_PAYMENT')
          )
        )
        .returning({ id: applications.id })
      if (done.length === 0) continue

      await tx
        .update(plots)
        .set({ status: 'AVAILABLE', applicationId: null, updatedAt: now })
        .where(
          and(
            eq(plots.id, app.plotId),
            eq(plots.status, 'HELD'),
            eq(plots.applicationId, app.id)
          )
        )
      await tx
        .insert(auditLogs)
        .values(
          auditRow(
            'RELEASE_OVERDUE',
            'Application',
            app.id,
            'admin',
            { plotNumber: app.plotNumber },
            now
          )
        )
      released.push(app.plotNumber)
    }

    released.sort((a, b) => a - b)
    return { released, skipped: wanted.size - released.length }
  })
}

/**
 * 해제된 신청을 되살려 확정한다 (입금을 따로 확인했을 때).
 * 입금 행이 미매칭 목록에 있으면 linkTransaction() 을 쓴다.
 *
 * 오류: NOT_FOUND, NOT_RELEASED, PLOT_NOT_AVAILABLE, APPLICANT_HAS_ACTIVE
 */
export function reviveApplication(
  db: AppDb,
  applicationId: string,
  now: Date = new Date()
): Promise<{ plotNumber: number }> {
  return writeTx(db, (tx) =>
    reviveInTx(tx, applicationId, {
      actor: 'admin',
      by: 'ADMIN',
      bankTransactionId: null,
      now,
    })
  )
}
