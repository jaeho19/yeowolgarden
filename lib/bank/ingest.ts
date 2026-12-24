/**
 * 입금 내역을 받아 저장하고 신청을 확정한다.
 * 자동 조회(POST /api/bank/ingest)와 파일 올리기가 모두 ingestDeposits() 로 들어온다.
 *
 * - 같은 입금은 지문(row_key)이 같아 한 번만 처리한다
 * - 입금 한 건이 트랜잭션 하나다: 신청 → CONFIRMED, 구획 → CONFIRMED, 입금 행 저장
 * - 새 입금을 다 넣은 뒤, 앞서 못 맞춘 입금을 지금의 신청 목록으로 다시 본다
 *   ("다른 이름으로 입금했어요"를 입금 뒤에 적은 경우)
 * - 다 끝나면 반영 기록(bank_syncs)을 남긴다. 이 기록이 "오늘 반영됨"의 근거다
 * - 시간이 모자라면 처리한 데까지만 하고 done: false 를 돌려준다.
 *   같은 내용을 다시 보내면 이어서 한다
 *
 * 참고: docs/02-design/features/site-renewal-2027.design.md 3.4, 7.1, 7.2
 */
import { createId } from '@paralleldrive/cuid2'
import { eq, inArray } from 'drizzle-orm'

import { bankSyncs, bankTransactions } from '@/db/schema'
import type { AppDb, AppTx, DbReader } from '@/db/types'
import { matchDeposit, type Deposit, type MatchResult } from '@/lib/bank/match'
import { confirmInTx, loadMatchApplications } from '@/lib/bank/settle'
import type { CorpKey } from '@/lib/corps'
import type {
  BankMatchReason,
  BankSource,
  BankSyncStatus,
} from '@/lib/schemas/bank'
import { readSeason } from '@/lib/season'
import { writeTx } from '@/lib/write-tx'

export interface IngestRow {
  txAt: Date
  amountKrw: number
  /** 거래기록사항 원문 */
  depositor: string
  /** 거래내용 (은행명 등) */
  bankMemo: string | null
  /** 지문. lib/bank/row-key.ts */
  rowKey: string
}

export interface IngestInput {
  /** 어느 계좌의 내역인가 */
  corp: CorpKey
  source: BankSource
  /** 조회가 실패했으면 FAILED 와 사유만 온다 */
  status: BankSyncStatus
  /** 은행에서 조회한 시각 */
  fetchedAt: Date
  reason?: string | null
  rows: readonly IngestRow[]
}

export interface IngestResult {
  /** 받은 입금 행 */
  received: number
  /** 그중 이번에 처음 넣은 것 */
  new: number
  /** 처음 넣은 것 중 확정한 것 */
  matched: number
  /** 처음 넣은 것 중 못 맞춘 것 (다른 계좌 입금 포함) */
  unmatched: number
  /** 앞서 못 맞춘 입금 중 이번에 확정한 것 */
  rematched: number
  /** 다 처리했는가. false 면 같은 내용을 다시 보낸다 */
  done: boolean
}

export interface IngestOptions {
  /** 새 입금을 처리하는 데 쓰는 시간(ms). 넘으면 멈추고 done: false 를 준다 */
  budgetMs?: number
}

/** 서버 함수의 시간 제한 안에 응답하기 위한 기본값 */
const DEFAULT_BUDGET_MS = 6_000

const OPEN_STATUSES = ['UNMATCHED', 'WRONG_ACCOUNT'] as const

interface MatchColumns {
  matchStatus: MatchResult['status']
  matchReason: BankMatchReason | null
  applicationId: string | null
  matchedBy: 'AUTO' | null
}

/** 대조 결과를 입금 행의 열로 옮긴다 */
function columnsOf(result: MatchResult): MatchColumns {
  if (result.status === 'UNMATCHED') {
    return {
      matchStatus: 'UNMATCHED',
      matchReason: result.reason,
      applicationId: result.applicationId,
      matchedBy: null,
    }
  }
  return {
    matchStatus: result.status,
    matchReason: null,
    applicationId: result.applicationId,
    matchedBy: result.status === 'MATCHED' ? 'AUTO' : null,
  }
}

/** 지금의 신청 목록으로 대조하고, 맞으면 그 자리에서 확정한다 */
async function settle(
  tx: AppTx,
  bankTransactionId: string,
  deposit: Deposit,
  seasonYear: number,
  now: Date
): Promise<MatchResult> {
  const apps = await loadMatchApplications(tx, seasonYear)
  const result = matchDeposit(deposit, apps)
  if (result.status !== 'MATCHED') return result

  const confirmed = await confirmInTx(tx, result.applicationId, {
    actor: 'system:bank',
    by: 'AUTO',
    bankTransactionId,
    now,
  })
  // 같은 트랜잭션에서 방금 읽은 신청이라 바뀌었을 리 없다.
  // 그래도 확정이 안 됐으면 맞춘 것으로 적지 않는다
  return confirmed
    ? result
    : { status: 'UNMATCHED', reason: 'NO_CANDIDATE', applicationId: null }
}

/** 아직 넣지 않은 행만 남긴다. 오래된 입금이 앞에 온다 */
async function unseenRows(
  db: DbReader,
  rows: readonly IngestRow[]
): Promise<IngestRow[]> {
  const byKey = new Map<string, IngestRow>()
  for (const row of rows) {
    if (!byKey.has(row.rowKey)) byKey.set(row.rowKey, row)
  }
  if (byKey.size === 0) return []

  const seen = await db
    .select({ rowKey: bankTransactions.rowKey })
    .from(bankTransactions)
    .where(inArray(bankTransactions.rowKey, [...byKey.keys()]))
    .all()
  for (const { rowKey } of seen) byKey.delete(rowKey)

  return [...byKey.values()].sort((a, b) => a.txAt.getTime() - b.txAt.getTime())
}

/** 입금 한 줄을 넣는다. 그새 다른 요청이 넣었으면 DUPLICATE */
function ingestRow(
  db: AppDb,
  input: IngestInput,
  row: IngestRow,
  seasonYear: number,
  now: Date
): Promise<'DUPLICATE' | MatchResult['status']> {
  return writeTx(db, async (tx) => {
    const seen = await tx
      .select({ id: bankTransactions.id })
      .from(bankTransactions)
      .where(eq(bankTransactions.rowKey, row.rowKey))
      .get()
    if (seen) return 'DUPLICATE'

    const id = createId()
    const result = await settle(
      tx,
      id,
      { corp: input.corp, amountKrw: row.amountKrw, depositor: row.depositor },
      seasonYear,
      now
    )
    await tx.insert(bankTransactions).values({
      id,
      corp: input.corp,
      txAt: row.txAt,
      amountKrw: row.amountKrw,
      depositorRaw: row.depositor,
      bankMemo: row.bankMemo,
      rowKey: row.rowKey,
      ...columnsOf(result),
      source: input.source,
      createdAt: now,
    })
    return result.status
  })
}

/** 못 맞춘 입금을 지금의 신청 목록으로 다시 본다. 새로 확정한 건수를 돌려준다 */
async function rematchOpen(
  db: AppDb,
  seasonYear: number,
  now: Date
): Promise<number> {
  const open = await db
    .select({ id: bankTransactions.id })
    .from(bankTransactions)
    .where(inArray(bankTransactions.matchStatus, OPEN_STATUSES))
    .orderBy(bankTransactions.txAt)
    .all()

  let confirmed = 0
  for (const { id } of open) {
    const status = await writeTx(db, async (tx) => {
      const row = await tx
        .select()
        .from(bankTransactions)
        .where(eq(bankTransactions.id, id))
        .get()
      // 그새 운영자가 처리했으면 건드리지 않는다
      if (!row) return null
      if (row.matchStatus !== 'UNMATCHED' && row.matchStatus !== 'WRONG_ACCOUNT') {
        return null
      }

      const result = await settle(
        tx,
        id,
        { corp: row.corp, amountKrw: row.amountKrw, depositor: row.depositorRaw },
        seasonYear,
        now
      )
      await tx
        .update(bankTransactions)
        .set(columnsOf(result))
        .where(eq(bankTransactions.id, id))
      return result.status
    })
    if (status === 'MATCHED') confirmed += 1
  }
  return confirmed
}

async function recordSync(
  db: AppDb,
  values: typeof bankSyncs.$inferInsert
): Promise<void> {
  await writeTx(db, async (tx) => {
    await tx.insert(bankSyncs).values(values)
  })
}

export async function ingestDeposits(
  db: AppDb,
  input: IngestInput,
  now: Date = new Date(),
  options: IngestOptions = {}
): Promise<IngestResult> {
  const startedAt = Date.now()
  const budgetMs = options.budgetMs ?? DEFAULT_BUDGET_MS
  // 운영자 PC의 시계가 앞서 있어도 "여기까지 봤다"가 지금을 넘지 않게 한다
  const fetchedAt = new Date(Math.min(input.fetchedAt.getTime(), now.getTime()))
  const sync = {
    id: createId(),
    corp: input.corp,
    source: input.source,
    fetchedAt,
    createdAt: now,
  }

  if (input.status === 'FAILED') {
    await recordSync(db, {
      ...sync,
      status: 'FAILED',
      reason: input.reason?.trim().slice(0, 200) || null,
    })
    return {
      received: 0,
      new: 0,
      matched: 0,
      unmatched: 0,
      rematched: 0,
      done: true,
    }
  }

  const { seasonYear } = await readSeason(db, now)
  const fresh = await unseenRows(db, input.rows)

  let created = 0
  let matched = 0
  let done = true
  for (const [index, row] of fresh.entries()) {
    // 적어도 한 건은 처리한다. 다시 보내면 반드시 앞으로 나아간다
    if (index > 0 && Date.now() - startedAt >= budgetMs) {
      done = false
      break
    }
    const outcome = await ingestRow(db, input, row, seasonYear, now)
    if (outcome === 'DUPLICATE') continue
    created += 1
    if (outcome === 'MATCHED') matched += 1
  }

  const result: IngestResult = {
    received: input.rows.length,
    new: created,
    matched,
    unmatched: created - matched,
    rematched: 0,
    done,
  }
  if (!done) return result

  result.rematched = await rematchOpen(db, seasonYear, now)
  await recordSync(db, {
    ...sync,
    status: 'OK',
    received: result.received,
    newCount: result.new,
    matched: result.matched,
    unmatched: result.unmatched,
  })
  return result
}
