/**
 * 화면 테스트 도우미. 개발용 DB(local.db)를 직접 만진다.
 *
 * - 실제 DB에서는 돌지 않는다 (TURSO_DATABASE_URL 이 file: 로 시작해야 한다)
 * - 시험 회원(e2e-user-1)과 그 회원의 신청만 만들고 지운다
 * - 접수 설정은 기억해 두었다가 끝나면 되돌린다
 */
import path from 'node:path'

import { createClient, type Client } from '@libsql/client'
import type { APIRequestContext } from '@playwright/test'
import { config } from 'dotenv'
import { encode } from 'next-auth/jwt'

import { formatKrw, priceOf } from '@/lib/pricing'
import { plotPyeongOf } from '@/lib/site-data'

config({ path: path.resolve(process.cwd(), '.env.local'), quiet: true })

/** 구획의 비용 (3평 100,000, 5평 150,000) */
export function plotPrice(plotNumber: number): number {
  const pyeong = plotPyeongOf(plotNumber)
  if (pyeong === null) throw new Error(`없는 구획: ${plotNumber}`)
  return priceOf(pyeong)
}

/** 화면에 나오는 비용 ('100,000원') */
export function plotPriceText(plotNumber: number): string {
  return formatKrw(plotPrice(plotNumber))
}

/** 목록 보기의 구획 버튼 이름 ('1번 구획, 3평, 선택 가능') */
export function plotButtonName(plotNumber: number, statusLabel: string): string {
  return `${plotNumber}번 구획, ${plotPyeongOf(plotNumber)}평, ${statusLabel}`
}

export const E2E_USER_ID = 'e2e-user-1'
/** 두 사람이 같은 구획을 고르는 시험의 두 번째 회원 (season-flow.spec.ts) */
export const E2E_USER_2 = 'e2e-user-2'
/**
 * 법인 계좌 안내 시험(corp-account.spec.ts)의 두 회원. 신청 요청 제한(회원마다 1분에 10번)을
 * 다른 시험과 나눠 쓰지 않게 따로 둔다
 */
export const E2E_USER_3 = 'e2e-user-3'
export const E2E_USER_4 = 'e2e-user-4'
const E2E_USERS = [E2E_USER_ID, E2E_USER_2, E2E_USER_3, E2E_USER_4]
const E2E_USER_LIKE = 'e2e-user-%'
/** 회원 세션 쿠키 이름 (http). lib/member-auth.ts 와 같아야 한다 */
export const MEMBER_COOKIE = 'yeowol.member-session'

const SAVED_KEY = 'E2E_SAVED_RECRUITMENT'
const RECRUITMENT_KEYS = ['RECRUITMENT_OPEN', 'RECRUITMENT_OPENS_AT']

/** DB 잠금을 기다리는 시간. lib/write-tx.ts 의 BUSY_TIMEOUT_MS 와 같다 */
const DB_WAIT_MS = 5_000

export function openDevDb(): Client {
  const url = process.env.TURSO_DATABASE_URL ?? ''
  if (!url.startsWith('file:')) {
    throw new Error(
      '화면 테스트는 로컬 SQLite 파일에서만 돌린다 (TURSO_DATABASE_URL 이 file: 로 시작해야 한다)'
    )
  }
  const client = createClient({ url })
  // 개발 서버가 같은 파일을 읽는 중이면 바로 실패하지 않고 기다린다 (기본은 0초).
  // 로컬 파일에서는 execute 가 그 자리에서 실행되므로 다음 문장보다 먼저 적용된다
  void client.execute(`PRAGMA busy_timeout = ${DB_WAIT_MS}`)
  return client
}

async function setSetting(client: Client, key: string, value: string) {
  await client.execute({
    sql: 'INSERT INTO settings (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value',
    args: [key, value],
  })
}

/** 시험 회원들의 신청과 변경 기록을 지우고 잡고 있던 구획을 푼다 */
export async function clearE2eApplications(client: Client): Promise<void> {
  // 입금 대조가 남긴 기록은 actor 가 system:bank, admin 이다. 신청 ID로 찾아 지운다
  await client.execute({
    sql: 'DELETE FROM audit_logs WHERE target_id IN (SELECT id FROM applications WHERE user_id LIKE ?)',
    args: [E2E_USER_LIKE],
  })
  await client.execute({
    sql: "UPDATE plots SET status = 'AVAILABLE', application_id = NULL WHERE application_id IN (SELECT id FROM applications WHERE user_id LIKE ?)",
    args: [E2E_USER_LIKE],
  })
  await client.execute({
    sql: 'DELETE FROM audit_logs WHERE actor LIKE ?',
    args: [`user:${E2E_USER_LIKE}`],
  })
  await client.execute({
    sql: 'DELETE FROM applications WHERE user_id LIKE ?',
    args: [E2E_USER_LIKE],
  })
}

/** 신청의 입금 기한을 바꾼다 (기한 지난 미입금 시험) */
export async function setPaymentDue(
  client: Client,
  userId: string,
  dueAt: Date
): Promise<void> {
  await client.execute({
    sql: "UPDATE applications SET payment_due_at = ? WHERE user_id = ? AND status = 'PENDING_PAYMENT'",
    args: [dueAt.getTime(), userId],
  })
}

/** 접수를 열고 시험 회원을 만든다 */
export async function prepareE2e(client: Client): Promise<void> {
  const rows = await client.execute(
    `SELECT key, value FROM settings WHERE key IN ('${RECRUITMENT_KEYS.join("','")}')`
  )
  const saved: Record<string, string> = {}
  for (const row of rows.rows) saved[String(row.key)] = String(row.value)
  // 앞선 실행이 중간에 끊겼으면 그때 적어 둔 값을 그대로 둔다
  await client.execute({
    sql: 'INSERT OR IGNORE INTO settings (key, value) VALUES (?, ?)',
    args: [SAVED_KEY, JSON.stringify(saved)],
  })

  await setSetting(client, 'RECRUITMENT_OPEN', 'true')
  await setSetting(client, 'RECRUITMENT_OPENS_AT', '2020-01-01T00:00:00+09:00')
  for (const [i, id] of E2E_USERS.entries()) {
    await client.execute({
      sql: "INSERT OR IGNORE INTO users (id, provider, provider_account_id) VALUES (?, 'kakao', ?)",
      args: [id, `e2e-${i + 1}`],
    })
  }
  await clearE2eApplications(client)
  await clearE2eBank(client)
}

/** 시험 자료를 지우고 접수 설정을 되돌린다 */
export async function restoreE2e(client: Client): Promise<void> {
  await clearE2eApplications(client)
  await clearE2eBank(client)
  await client.execute({ sql: 'DELETE FROM users WHERE id LIKE ?', args: [E2E_USER_LIKE] })

  const row = await client.execute({
    sql: 'SELECT value FROM settings WHERE key = ?',
    args: [SAVED_KEY],
  })
  if (row.rows.length === 0) return
  const saved = JSON.parse(String(row.rows[0].value)) as Record<string, string>
  for (const key of RECRUITMENT_KEYS) {
    if (key in saved) {
      await setSetting(client, key, saved[key])
    } else {
      await client.execute({ sql: 'DELETE FROM settings WHERE key = ?', args: [key] })
    }
  }
  await client.execute({ sql: 'DELETE FROM settings WHERE key = ?', args: [SAVED_KEY] })
}

export async function firstAvailablePlot(client: Client): Promise<number> {
  const result = await client.execute(
    "SELECT plot_number FROM plots WHERE status = 'AVAILABLE' AND season_year = (SELECT CAST(value AS INTEGER) FROM settings WHERE key = 'CURRENT_SEASON_YEAR') ORDER BY plot_number LIMIT 1"
  )
  if (result.rows.length === 0) throw new Error('선택 가능한 구획이 없다')
  return Number(result.rows[0].plot_number)
}

/** 시험 회원의 세션 쿠키. 앱이 쓰는 것과 같은 방식으로 만든다 */
export async function memberCookie(userId: string = E2E_USER_ID) {
  const secret = process.env.NEXTAUTH_SECRET
  if (!secret) throw new Error('NEXTAUTH_SECRET 이 없다 (.env.local)')
  const value = await encode({
    token: { role: 'member', userId },
    secret,
    salt: MEMBER_COOKIE,
    maxAge: 60 * 60,
  })
  return {
    name: MEMBER_COOKIE,
    value,
    domain: 'localhost',
    path: '/',
    httpOnly: true,
    sameSite: 'Lax' as const,
  }
}

/** 어드민 세션 쿠키 이름 (http). lib/auth.ts 의 기본값이다 */
export const ADMIN_COOKIE = 'authjs.session-token'

/** 시험 입금의 지문 앞부분. 실제 지문(sha256)이 이렇게 시작할 일은 없다 */
const E2E_KEY_PREFIX = `e2e${'0'.repeat(45)}`
/** 시험 입금의 조회 시각. 이 값으로 시험이 남긴 반영 기록을 찾아 지운다 */
const E2E_FETCHED_AT = '2020-01-01T00:00:00+09:00'

let keySeq = 0

/** 어드민 세션 쿠키. 앱이 쓰는 것과 같은 방식으로 만든다 */
export async function adminCookie() {
  const secret = process.env.NEXTAUTH_SECRET
  if (!secret) throw new Error('NEXTAUTH_SECRET 이 없다 (.env.local)')
  const value = await encode({
    token: { role: 'admin', name: '운영자' },
    secret,
    salt: ADMIN_COOKIE,
    maxAge: 60 * 60,
  })
  return {
    name: ADMIN_COOKIE,
    value,
    domain: 'localhost',
    path: '/',
    httpOnly: true,
    sameSite: 'Lax' as const,
  }
}

export function hasIngestToken(): boolean {
  return Boolean(process.env.BANK_INGEST_TOKEN)
}

/** 입금 수신 주소에 시험 입금을 넣는다 (운영자 PC의 스크립트가 하는 일) */
export async function sendDeposits(
  request: APIRequestContext,
  corp: string,
  rows: { depositor: string; amountKrw: number }[]
): Promise<{ new: number; matched: number; unmatched: number; done: boolean }> {
  const res = await request.post('/api/bank/ingest', {
    headers: { authorization: `Bearer ${process.env.BANK_INGEST_TOKEN}` },
    data: {
      account: corp,
      status: 'OK',
      fetchedAt: E2E_FETCHED_AT,
      rows: rows.map((row) => {
        keySeq += 1
        const suffix = `${Date.now().toString(16)}${keySeq.toString(16)}`
        return {
          txAt: new Date().toISOString(),
          amountKrw: row.amountKrw,
          depositor: row.depositor,
          bankMemo: '시험',
          rowKey: `${E2E_KEY_PREFIX}${suffix.padStart(16, '0').slice(-16)}`,
        }
      }),
    },
  })
  if (!res.ok()) throw new Error(`입금 넣기 실패: ${res.status()}`)
  return res.json()
}

/** 시험이 넣은 입금과 반영 기록을 지운다 */
export async function clearE2eBank(client: Client): Promise<void> {
  const like = `${E2E_KEY_PREFIX}%`
  await client.execute({
    sql: "DELETE FROM audit_logs WHERE target_type = 'BankTransaction' AND target_id IN (SELECT id FROM bank_transactions WHERE row_key LIKE ?)",
    args: [like],
  })
  await client.execute({
    sql: 'DELETE FROM bank_transactions WHERE row_key LIKE ?',
    args: [like],
  })
  await client.execute({
    sql: 'DELETE FROM bank_syncs WHERE fetched_at = ?',
    args: [Date.parse(E2E_FETCHED_AT)],
  })
}

/** 구획이 속한 법인 */
export async function corpOfPlot(client: Client, plotNumber: number): Promise<string> {
  const result = await client.execute({
    sql: "SELECT corp FROM plots WHERE plot_number = ? AND season_year = (SELECT CAST(value AS INTEGER) FROM settings WHERE key = 'CURRENT_SEASON_YEAR')",
    args: [plotNumber],
  })
  if (result.rows.length === 0) throw new Error(`없는 구획: ${plotNumber}`)
  return String(result.rows[0].corp)
}

/** 파일 올리기 시험이 남긴 입금('시험파일…')과 그때의 반영 기록을 지운다 */
export async function clearE2eUploads(client: Client, sinceMs: number): Promise<void> {
  await client.execute(
    "DELETE FROM bank_transactions WHERE source = 'FILE_UPLOAD' AND depositor_raw LIKE '시험파일%'"
  )
  await client.execute({
    sql: "DELETE FROM bank_syncs WHERE source = 'FILE_UPLOAD' AND created_at >= ?",
    args: [sinceMs],
  })
}

/** 시험 전화 요청의 번호 앞부분. 010-0000-으로 시작하는 번호는 실제로 쓰지 않는다 */
export const E2E_CALLBACK_PHONE_PREFIX = '0100000'

/** 시험이 남긴 전화 상담 요청과 그 기록을 지운다 */
export async function clearE2eCallbacks(client: Client): Promise<void> {
  const like = `${E2E_CALLBACK_PHONE_PREFIX}%`
  await client.execute({
    sql: "DELETE FROM audit_logs WHERE target_type = 'CallbackRequest' AND target_id IN (SELECT id FROM callback_requests WHERE phone LIKE ?)",
    args: [like],
  })
  await client.execute({
    sql: 'DELETE FROM callback_requests WHERE phone LIKE ?',
    args: [like],
  })
}

/** 시험 번호가 아닌 오늘 요청문 대상 수. 있으면 발신함 표시 시험이 그 요청까지 센다 */
export async function countOtherCallTargets(client: Client): Promise<number> {
  const result = await client.execute({
    sql: "SELECT COUNT(*) AS n FROM callback_requests WHERE phone NOT LIKE ? AND (status = 'NEW' OR (status = 'NO_ANSWER' AND attempt_count < 2))",
    args: [`${E2E_CALLBACK_PHONE_PREFIX}%`],
  })
  return Number(result.rows[0].n)
}

export interface PlotSnapshot {
  id: string
  plotNumber: number
  status: string
  notes: string | null
}

/** 구획의 상태·메모를 적어 둔다 (restorePlot 으로 되돌린다) */
export async function snapshotPlot(client: Client, plotNumber: number): Promise<PlotSnapshot> {
  const result = await client.execute({
    sql: "SELECT id, status, notes FROM plots WHERE plot_number = ? AND season_year = (SELECT CAST(value AS INTEGER) FROM settings WHERE key = 'CURRENT_SEASON_YEAR')",
    args: [plotNumber],
  })
  if (result.rows.length === 0) throw new Error(`없는 구획: ${plotNumber}`)
  const row = result.rows[0]
  return {
    id: String(row.id),
    plotNumber,
    status: String(row.status),
    notes: row.notes === null ? null : String(row.notes),
  }
}

/** 적어 둔 상태·메모로 되돌리고, 시험 중에 남은 구획 변경 기록을 지운다 */
export async function restorePlot(
  client: Client,
  snap: PlotSnapshot,
  sinceMs: number
): Promise<void> {
  await client.execute({
    sql: 'UPDATE plots SET status = ?, notes = ? WHERE id = ?',
    args: [snap.status, snap.notes, snap.id],
  })
  await client.execute({
    sql: "DELETE FROM audit_logs WHERE action = 'UPDATE_PLOT' AND target_id = ? AND created_at >= ?",
    args: [snap.id, sinceMs],
  })
}

/** 개발용 DB의 날짜 설정 ('YYYY-MM-DD'). 없으면 null */
async function dateSettingOf(client: Client, key: string): Promise<string | null> {
  const result = await client.execute({
    sql: 'SELECT value FROM settings WHERE key = ?',
    args: [key],
  })
  return result.rows.length === 0 ? null : String(result.rows[0].value)
}

/** 환불 마감일. 이 날 다음 날 0시부터 환불하지 않는다 */
export function refundDeadlineOf(client: Client): Promise<string | null> {
  return dateSettingOf(client, 'REFUND_DEADLINE_DATE')
}

/** 개장일 */
export function seasonOpenDateOf(client: Client): Promise<string | null> {
  return dateSettingOf(client, 'SEASON_OPEN_DATE')
}
