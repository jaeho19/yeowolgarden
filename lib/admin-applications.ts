/**
 * 어드민의 신청 관리: 어드민 취소, 환불 완료, 재신청 허용, 신청 목록.
 *
 *   운영취소 구획 HELD/CONFIRMED → AVAILABLE   신청 → CANCELLED (ADMIN), 확정이었으면 환불 판정
 *   환불완료                                    refund_status DUE → DONE
 *   재신청허용                                  그 회원의 놓친 신청에 missed_waived_at
 *
 * 신청은 홈페이지에서만 받는다. 어드민은 신청을 넣지 않는다(대리 신청 없음, 운영자 2026-12-08).
 * 변경 기록에는 구획 번호와 상태만 적는다 (이름·번호·메모·사유 없음).
 *
 * 참고: docs/02-design/features/site-renewal-2027.design.md 4.2, 10.2, 10.3
 */
import { createId } from '@paralleldrive/cuid2'
import { and, desc, eq, inArray, sql } from 'drizzle-orm'

import {
  applications,
  auditLogs,
  bankTransactions,
  plots,
  type Application,
} from '@/db/schema'
import type { AppDb, DbReader } from '@/db/types'
import { heldByOpenDeposits, listOpenDeposits } from '@/lib/bank/reconcile'
import { loadMatchApplications } from '@/lib/bank/settle'
import { isMissedClaim, MAX_MISSED_CLAIMS } from '@/lib/claims'
import type { CorpKey } from '@/lib/corps'
import { DomainError } from '@/lib/errors'
import { refundStatusOnCancel } from '@/lib/refund'
import type { ApplicationStatus, RefundStatus } from '@/lib/schemas/application'
import { readSeason } from '@/lib/season'
import { plotPyeongOf } from '@/lib/site-data'
import { writeTx } from '@/lib/write-tx'

function auditRow(
  action: string,
  applicationId: string,
  payload: Record<string, unknown>,
  now: Date
) {
  return {
    id: createId(),
    action,
    targetType: 'Application',
    targetId: applicationId,
    payload: JSON.stringify(payload),
    actor: 'admin',
    createdAt: now,
  }
}

/** 앞선 메모 뒤에 취소 사유를 붙인다 */
function noteWithReason(existing: string | null, reason: string): string | null {
  if (reason === '') return existing
  return [existing, `취소 사유: ${reason}`].filter(Boolean).join(' / ')
}

/**
 * 운영자가 신청을 취소한다. 구획이 바로 풀린다.
 * 확정이었으면 환불 마감일로 환불 대상을 정한다(lib/refund.ts). 운영자가 바꾸지 않는다.
 * 입금 대기인데 처리하지 않은 입금의 후보면 취소하지 않는다(입금을 먼저 처리한다).
 *
 * 오류: NOT_FOUND, NOT_ACTIVE, OPEN_DEPOSIT_FIRST
 */
export async function cancelByAdmin(
  db: AppDb,
  applicationId: string,
  input: { reason: string },
  now: Date = new Date()
): Promise<{ plotNumber: number; refundStatus: 'NONE' | 'DUE' }> {
  return writeTx(db, async (tx) => {
    const app = await tx
      .select({
        status: applications.status,
        seasonYear: applications.seasonYear,
        plotId: applications.plotId,
        plotNumber: applications.plotNumber,
        adminNote: applications.adminNote,
      })
      .from(applications)
      .where(eq(applications.id, applicationId))
      .get()
    if (!app) throw new DomainError('NOT_FOUND', '없는 신청입니다.')
    if (app.status !== 'PENDING_PAYMENT' && app.status !== 'CONFIRMED') {
      throw new DomainError('NOT_ACTIVE')
    }
    const from = app.status

    if (from === 'PENDING_PAYMENT') {
      const held = heldByOpenDeposits(
        await listOpenDeposits(tx),
        await loadMatchApplications(tx, app.seasonYear)
      )
      if (held.has(applicationId)) throw new DomainError('OPEN_DEPOSIT_FIRST')
    }

    const season = await readSeason(tx, now)
    const refundStatus = refundStatusOnCancel(from, now, season.refundDeadline)

    const cancelled = await tx
      .update(applications)
      .set({
        status: 'CANCELLED',
        cancelledAt: now,
        cancelledBy: 'ADMIN',
        refundStatus,
        adminNote: noteWithReason(app.adminNote, input.reason),
      })
      .where(and(eq(applications.id, applicationId), eq(applications.status, from)))
      .returning({ id: applications.id })
    if (cancelled.length === 0) throw new DomainError('NOT_ACTIVE')

    await tx
      .update(plots)
      .set({ status: 'AVAILABLE', applicationId: null, updatedAt: now })
      .where(
        and(
          eq(plots.id, app.plotId),
          eq(plots.applicationId, applicationId),
          inArray(plots.status, ['HELD', 'CONFIRMED'])
        )
      )

    await tx
      .insert(auditLogs)
      .values(
        auditRow(
          'ADMIN_CANCEL',
          applicationId,
          { plotNumber: app.plotNumber, from, refundStatus },
          now
        )
      )
    return { plotNumber: app.plotNumber, refundStatus }
  })
}

/**
 * 환불을 마쳤다고 표시한다. 환불할 것(DUE)인 신청만.
 *
 * 오류: NOT_FOUND, NOT_REFUND_DUE
 */
export async function markRefundDone(
  db: AppDb,
  applicationId: string,
  now: Date = new Date()
): Promise<{ plotNumber: number }> {
  return writeTx(db, async (tx) => {
    const done = await tx
      .update(applications)
      .set({ refundStatus: 'DONE', refundedAt: now })
      .where(
        and(eq(applications.id, applicationId), eq(applications.refundStatus, 'DUE'))
      )
      .returning({ plotNumber: applications.plotNumber })
    if (done.length === 0) {
      const exists = await tx
        .select({ id: applications.id })
        .from(applications)
        .where(eq(applications.id, applicationId))
        .get()
      throw exists
        ? new DomainError('NOT_REFUND_DUE')
        : new DomainError('NOT_FOUND', '없는 신청입니다.')
    }

    const { plotNumber } = done[0]
    await tx.insert(auditLogs).values(auditRow('REFUND_DONE', applicationId, { plotNumber }, now))
    return { plotNumber }
  })
}

/**
 * 두 번 놓쳐 온라인 재신청이 막힌 회원이 문의하면, 운영자가 다시 신청할 수 있게 한다
 * (운영자 2026-12-08). 이 신청의 회원이 이번 시즌에 놓친 신청 전부에 허용 시각을 적는다.
 * 그 뒤 다시 두 번 놓치면 또 막힌다.
 *
 * 오류: NOT_FOUND, NOT_BLOCKED (회원 계정이 없거나 막혀 있지 않다)
 */
export async function allowReapply(
  db: AppDb,
  applicationId: string,
  now: Date = new Date()
): Promise<{ plotNumber: number; waived: number }> {
  return writeTx(db, async (tx) => {
    const app = await tx
      .select({
        userId: applications.userId,
        seasonYear: applications.seasonYear,
        plotNumber: applications.plotNumber,
      })
      .from(applications)
      .where(eq(applications.id, applicationId))
      .get()
    if (!app) throw new DomainError('NOT_FOUND', '없는 신청입니다.')
    if (!app.userId) throw new DomainError('NOT_BLOCKED')

    const rows = await tx
      .select({
        id: applications.id,
        status: applications.status,
        cancelledBy: applications.cancelledBy,
        missedWaivedAt: applications.missedWaivedAt,
      })
      .from(applications)
      .where(
        and(
          eq(applications.seasonYear, app.seasonYear),
          eq(applications.userId, app.userId)
        )
      )
      .all()
    const missedIds = rows.filter(isMissedClaim).map((row) => row.id)
    if (missedIds.length < MAX_MISSED_CLAIMS) throw new DomainError('NOT_BLOCKED')

    await tx
      .update(applications)
      .set({ missedWaivedAt: now })
      .where(inArray(applications.id, missedIds))

    const waived = missedIds.length
    await tx
      .insert(auditLogs)
      .values(
        auditRow('ALLOW_REAPPLY', applicationId, { plotNumber: app.plotNumber, waived }, now)
      )
    return { plotNumber: app.plotNumber, waived }
  })
}

/* ─────────────────────────────────────────────────────────
 * 어드민 화면이 읽는 것. 날짜는 ms (클라이언트 컴포넌트로 넘긴다)
 * ─────────────────────────────────────────────────────── */
export interface AdminDepositView {
  txAt: number
  amountKrw: number
  /** 거래기록사항 원문 */
  depositor: string
  /** 입금이 들어온 계좌 */
  corp: CorpKey
}

export interface AdminApplicationView {
  id: string
  plotNumber: number
  zone: number
  corp: CorpKey
  applicantName: string
  applicantPhone: string
  amountKrw: number
  /** 3평이나 5평. 도형 파일에 없는 번호면 null */
  pyeong: number | null
  depositorName: string
  altDepositorName: string | null
  status: ApplicationStatus
  paymentDueAt: number
  createdAt: number
  confirmedAt: number | null
  releasedAt: number | null
  cancelledAt: number | null
  cancelledBy: 'USER' | 'ADMIN' | null
  refundStatus: RefundStatus
  refundedAt: number | null
  adminNote: string | null
  /** 이 신청에 연결된 입금. 환불할 때 어느 계좌로 받았는지 본다 */
  deposits: AdminDepositView[]
  /**
   * 이 회원이 두 번 놓쳐 온라인 재신청이 막혀 있고, 이 신청이 그 회원의 가장 최근 놓친 신청이다.
   * 이 카드에 [다시 신청할 수 있게 하기]가 나온다
   */
  reapplyBlocked: boolean
}

const ms = (date: Date | null) => date?.getTime() ?? null

function toView(
  row: { application: Application; zone: number; corp: CorpKey },
  deposits: AdminDepositView[],
  reapplyBlocked: boolean
): AdminApplicationView {
  const app = row.application
  return {
    id: app.id,
    plotNumber: app.plotNumber,
    zone: row.zone,
    corp: row.corp,
    applicantName: app.applicantName,
    applicantPhone: app.applicantPhone,
    amountKrw: app.amountKrw,
    pyeong: plotPyeongOf(app.plotNumber),
    depositorName: app.depositorName,
    altDepositorName: app.altDepositorName,
    status: app.status,
    paymentDueAt: app.paymentDueAt.getTime(),
    createdAt: app.createdAt.getTime(),
    confirmedAt: ms(app.confirmedAt),
    releasedAt: ms(app.releasedAt),
    cancelledAt: ms(app.cancelledAt),
    cancelledBy: app.cancelledBy,
    refundStatus: app.refundStatus,
    refundedAt: ms(app.refundedAt),
    adminNote: app.adminNote,
    deposits,
    reapplyBlocked,
  }
}

/**
 * 재신청이 막힌 회원마다 가장 최근 놓친 신청 하나. rows 는 최근 것부터 온다.
 * 살아 있는 신청이 있는 회원은 막힌 것이 아니다.
 */
function blockedCards(rows: { application: Application }[]): Set<string> {
  const byUser = new Map<string, { latestMissed: string | null; missed: number; active: boolean }>()
  for (const { application: app } of rows) {
    if (!app.userId) continue
    const entry = byUser.get(app.userId) ?? { latestMissed: null, missed: 0, active: false }
    if (app.status === 'PENDING_PAYMENT' || app.status === 'CONFIRMED') entry.active = true
    else if (isMissedClaim(app)) {
      entry.missed += 1
      entry.latestMissed ??= app.id
    }
    byUser.set(app.userId, entry)
  }
  const out = new Set<string>()
  for (const entry of byUser.values()) {
    if (!entry.active && entry.missed >= MAX_MISSED_CLAIMS && entry.latestMissed) {
      out.add(entry.latestMissed)
    }
  }
  return out
}

async function depositsOf(
  db: DbReader,
  applicationIds: string[]
): Promise<Map<string, AdminDepositView[]>> {
  const out = new Map<string, AdminDepositView[]>()
  if (applicationIds.length === 0) return out
  const rows = await db
    .select({
      applicationId: bankTransactions.applicationId,
      txAt: bankTransactions.txAt,
      amountKrw: bankTransactions.amountKrw,
      depositor: bankTransactions.depositorRaw,
      corp: bankTransactions.corp,
    })
    .from(bankTransactions)
    .where(
      and(
        eq(bankTransactions.matchStatus, 'MATCHED'),
        inArray(bankTransactions.applicationId, applicationIds)
      )
    )
    .orderBy(bankTransactions.txAt)
    .all()
  for (const row of rows) {
    if (!row.applicationId) continue
    const list = out.get(row.applicationId) ?? []
    list.push({
      txAt: row.txAt.getTime(),
      amountKrw: row.amountKrw,
      depositor: row.depositor,
      corp: row.corp,
    })
    out.set(row.applicationId, list)
  }
  return out
}

const withPlot = {
  application: applications,
  zone: plots.zone,
  corp: plots.corp,
}

/** 이번 시즌 신청 전부. 최근 것부터 */
export async function listAdminApplications(
  db: DbReader,
  seasonYear: number
): Promise<AdminApplicationView[]> {
  const rows = await db
    .select(withPlot)
    .from(applications)
    .innerJoin(plots, eq(plots.id, applications.plotId))
    .where(eq(applications.seasonYear, seasonYear))
    .orderBy(desc(applications.createdAt), desc(sql`${applications}.rowid`))
    .all()
  // SQLite 의 IN 목록 한도를 넘지 않게 나눠 읽는다
  const deposits = new Map<string, AdminDepositView[]>()
  const ids = rows.map((row) => row.application.id)
  for (let i = 0; i < ids.length; i += 500) {
    for (const [id, list] of await depositsOf(db, ids.slice(i, i + 500))) {
      deposits.set(id, list)
    }
  }
  const blocked = blockedCards(rows)
  return rows.map((row) =>
    toView(row, deposits.get(row.application.id) ?? [], blocked.has(row.application.id))
  )
}
