/**
 * 어드민 '입금 대조' 화면이 읽는 것. DB를 바꾸지 않는다.
 *
 *   반영 상태        계좌별 마지막 성공 반영, 그 뒤의 실패 보고, 26시간 넘게 끊겼는지
 *   처리할 입금      미매칭, 다른 계좌 입금 (추정 후보와 함께)
 *   기한 지난 미입금 해제할 수 있는지와 함께
 *
 * 시각은 ISO 문자열로 돌려준다 (클라이언트 컴포넌트로 넘긴다).
 * 참고: docs/02-design/features/site-renewal-2027.design.md 7.3
 */
import { and, desc, eq, lt } from 'drizzle-orm'

import { applications, bankSyncs, plots } from '@/db/schema'
import type { DbReader } from '@/db/types'
import { candidatesFor, type MatchApplication } from '@/lib/bank/match'
import {
  coveredUntilOf,
  overdueStateOf,
  type OverdueState,
} from '@/lib/bank/overdue'
import {
  heldByOpenDeposits,
  lastOkFetchedAt,
  listOpenDeposits,
} from '@/lib/bank/reconcile'
import { loadMatchApplications } from '@/lib/bank/settle'
import { CORP_KEYS, type CorpKey } from '@/lib/corps'
import {
  BANK_MATCH_REASON,
  type BankMatchReason,
  type BankSource,
  type BankSyncStatus,
} from '@/lib/schemas/bank'
import { readSeason } from '@/lib/season'

/** 마지막 성공 반영이 이보다 오래됐으면 '거래내역 미반영'이다 (하루 한 번 + 여유 2시간) */
export const STALE_AFTER_MS = 26 * 60 * 60 * 1000

export interface SyncView {
  corp: CorpKey
  /** 마지막 성공 반영 */
  lastOk: {
    fetchedAt: string
    source: BankSource
    received: number
    newCount: number
    matched: number
    unmatched: number
  } | null
  /** 마지막 성공 뒤에 온 실패 보고 */
  lastFailure: { fetchedAt: string; reason: string | null } | null
  /** 성공 반영이 없거나 26시간을 넘었다 */
  stale: boolean
}

export interface OpenDepositView {
  id: string
  corp: CorpKey
  txAt: string
  amountKrw: number
  /** 거래기록사항 원문 */
  depositor: string
  bankMemo: string | null
  status: 'UNMATCHED' | 'WRONG_ACCOUNT'
  reason: BankMatchReason | null
  /** 지금의 신청 목록으로 다시 찾은 추정 후보 */
  candidates: MatchApplication[]
}

export interface OverdueView {
  id: string
  plotNumber: number
  corp: CorpKey
  applicantName: string
  applicantPhone: string
  depositorName: string
  altDepositorName: string | null
  paymentDueAt: string
  state: OverdueState
}

export interface BankOverview {
  /** 계좌별 반영 상태. CORP_KEYS 순서다 */
  syncs: SyncView[]
  /** 접수 중이거나 입금 대기 신청이 있는데 반영이 끊긴 계좌가 있다 */
  warnStale: boolean
  unmatched: OpenDepositView[]
  wrongAccount: OpenDepositView[]
  overdue: OverdueView[]
  /** 직접 찾아 연결할 수 있는 신청 (입금 대기, 해제). 구획 번호 순 */
  linkable: MatchApplication[]
}

function reasonOf(value: string | null): BankMatchReason | null {
  return BANK_MATCH_REASON.find((reason) => reason === value) ?? null
}

async function syncViewOf(db: DbReader, corp: CorpKey, now: Date): Promise<SyncView> {
  const latest = (status: BankSyncStatus) =>
    db
      .select()
      .from(bankSyncs)
      .where(and(eq(bankSyncs.corp, corp), eq(bankSyncs.status, status)))
      .orderBy(desc(bankSyncs.fetchedAt), desc(bankSyncs.createdAt))
      .limit(1)
      .get()
  const ok = await latest('OK')
  const failed = await latest('FAILED')
  const failedLater =
    failed && (!ok || failed.fetchedAt.getTime() > ok.fetchedAt.getTime())

  return {
    corp,
    lastOk: ok
      ? {
          fetchedAt: ok.fetchedAt.toISOString(),
          source: ok.source,
          received: ok.received,
          newCount: ok.newCount,
          matched: ok.matched,
          unmatched: ok.unmatched,
        }
      : null,
    lastFailure:
      failed && failedLater
        ? { fetchedAt: failed.fetchedAt.toISOString(), reason: failed.reason }
        : null,
    stale: !ok || now.getTime() - ok.fetchedAt.getTime() > STALE_AFTER_MS,
  }
}

export async function getBankOverview(
  db: DbReader,
  now: Date = new Date()
): Promise<BankOverview> {
  const season = await readSeason(db, now)
  const apps = await loadMatchApplications(db, season.seasonYear)
  const open = await listOpenDeposits(db)
  const held = heldByOpenDeposits(open, apps)
  const coveredUntil = coveredUntilOf(await lastOkFetchedAt(db))

  const deposits = open.flatMap((row): OpenDepositView[] => {
    if (row.matchStatus !== 'UNMATCHED' && row.matchStatus !== 'WRONG_ACCOUNT') {
      return []
    }
    return [
      {
        id: row.id,
        corp: row.corp,
        txAt: row.txAt.toISOString(),
        amountKrw: row.amountKrw,
        depositor: row.depositorRaw,
        bankMemo: row.bankMemo,
        status: row.matchStatus,
        reason: reasonOf(row.matchReason),
        candidates: candidatesFor(
          { corp: row.corp, amountKrw: row.amountKrw, depositor: row.depositorRaw },
          apps
        ),
      },
    ]
  })

  const overdueRows = await db
    .select({
      id: applications.id,
      plotNumber: applications.plotNumber,
      corp: plots.corp,
      applicantName: applications.applicantName,
      applicantPhone: applications.applicantPhone,
      depositorName: applications.depositorName,
      altDepositorName: applications.altDepositorName,
      paymentDueAt: applications.paymentDueAt,
    })
    .from(applications)
    .innerJoin(plots, eq(plots.id, applications.plotId))
    .where(
      and(
        eq(applications.seasonYear, season.seasonYear),
        eq(applications.status, 'PENDING_PAYMENT'),
        lt(applications.paymentDueAt, now)
      )
    )
    .orderBy(applications.paymentDueAt, applications.plotNumber)
    .all()

  const syncs: SyncView[] = []
  for (const corp of CORP_KEYS) syncs.push(await syncViewOf(db, corp, now))

  const hasPending = apps.some((app) => app.status === 'PENDING_PAYMENT')

  return {
    syncs,
    warnStale:
      (season.recruitment.open || hasPending) && syncs.some((sync) => sync.stale),
    unmatched: deposits.filter((deposit) => deposit.status === 'UNMATCHED'),
    wrongAccount: deposits.filter((deposit) => deposit.status === 'WRONG_ACCOUNT'),
    overdue: overdueRows.map((row) => ({
      ...row,
      paymentDueAt: row.paymentDueAt.toISOString(),
      state: overdueStateOf({
        paymentDueAt: row.paymentDueAt,
        coveredUntil,
        hasOpenDeposit: held.has(row.id),
      }),
    })),
    linkable: apps.filter((app) => app.status !== 'CONFIRMED'),
  }
}
