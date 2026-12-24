/**
 * 접수 첫날 시험 (8단계 작업 2). 떠 있는 서버에 가상 회원을 HTTP로 보낸다.
 *
 *   pnpm tsx scripts/rehearsal/first-day.ts --base http://localhost:3000
 *     [--users 300] [--minutes 3] [--rush 30] [--spread 50]
 *
 * 1) 몰림: --rush 명이 같은 구획에 같은 순간 신청 → 1명만 성공해야 한다
 * 2) 동시 신청: --spread 명이 서로 다른 구획에 같은 순간 신청 → 모두 성공해야 한다
 * 3) 조회: --users 명이 20초마다 구획 상태를 --minutes 분 동안 받는다
 *
 * - .env.local 의 TURSO_DATABASE_URL 이 file: 일 때만 돈다(실제 DB 금지).
 *   운영자가 Turso 시험 DB를 허락하면 --allow-remote 를 준다(서버도 같은 DB를 써야 한다)
 * - 가상 회원은 load-0001… 이고, 끝나면(중간에 끊겨도 다음 실행 처음에) 회원·신청·기록을 지우고
 *   구획과 접수 설정을 되돌린다
 * - 출력에는 숫자만 찍는다
 */
import { config } from 'dotenv'
config({ path: '.env.local', quiet: true })

import { createClient, type Client } from '@libsql/client'
import { encode } from 'next-auth/jwt'

const PREFIX = 'load-'
const SAVED_KEY = 'LOAD_SAVED_RECRUITMENT'
const RECRUITMENT_KEYS = ['RECRUITMENT_OPEN', 'RECRUITMENT_OPENS_AT']
const REFRESH_MS = 20_000

interface Options {
  base: string
  users: number
  minutes: number
  rush: number
  spread: number
  allowRemote: boolean
}

function parseArgs(argv: string[]): Options {
  const get = (name: string, fallback: string) => {
    const i = argv.indexOf(`--${name}`)
    return i >= 0 && argv[i + 1] ? argv[i + 1] : fallback
  }
  return {
    base: get('base', 'http://localhost:3000').replace(/\/$/, ''),
    users: Number(get('users', '300')),
    minutes: Number(get('minutes', '3')),
    rush: Number(get('rush', '30')),
    spread: Number(get('spread', '50')),
    allowRemote: argv.includes('--allow-remote'),
  }
}

const memberId = (i: number) => `${PREFIX}${String(i).padStart(4, '0')}`
/** 010-9xxx-xxxx. 화면 테스트(0100000…)와 겹치지 않는다 */
const memberPhone = (i: number) => `0109${String(i).padStart(7, '0')}`

function cookieName(): string {
  const url = process.env.AUTH_URL ?? process.env.NEXTAUTH_URL ?? ''
  return `${url.startsWith('https://') ? '__Secure-' : ''}yeowol.member-session`
}

async function sessionCookie(userId: string): Promise<string> {
  const secret = process.env.NEXTAUTH_SECRET
  if (!secret) throw new Error('NEXTAUTH_SECRET 이 없다 (.env.local)')
  const name = cookieName()
  const value = await encode({
    token: { role: 'member', userId },
    secret,
    salt: name,
    maxAge: 60 * 60,
  })
  return `${name}=${value}`
}

async function setSetting(client: Client, key: string, value: string) {
  await client.execute({
    sql: 'INSERT INTO settings (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value',
    args: [key, value],
  })
}

/** 가상 회원이 남긴 것을 지우고 접수 설정을 되돌린다 */
async function cleanup(client: Client): Promise<void> {
  const like = `${PREFIX}%`
  await client.batch(
    [
      {
        sql: 'DELETE FROM audit_logs WHERE target_id IN (SELECT id FROM applications WHERE user_id LIKE ?)',
        args: [like],
      },
      {
        sql: "UPDATE plots SET status = 'AVAILABLE', application_id = NULL WHERE application_id IN (SELECT id FROM applications WHERE user_id LIKE ?)",
        args: [like],
      },
      { sql: 'DELETE FROM audit_logs WHERE actor LIKE ?', args: [`user:${like}`] },
      { sql: 'DELETE FROM applications WHERE user_id LIKE ?', args: [like] },
      { sql: 'DELETE FROM users WHERE id LIKE ?', args: [like] },
    ],
    'write'
  )
  const saved = await client.execute({
    sql: 'SELECT value FROM settings WHERE key = ?',
    args: [SAVED_KEY],
  })
  if (saved.rows.length === 0) return
  const values = JSON.parse(String(saved.rows[0].value)) as Record<string, string>
  for (const key of RECRUITMENT_KEYS) {
    if (key in values) await setSetting(client, key, values[key])
    else await client.execute({ sql: 'DELETE FROM settings WHERE key = ?', args: [key] })
  }
  await client.execute({ sql: 'DELETE FROM settings WHERE key = ?', args: [SAVED_KEY] })
}

async function prepare(client: Client, memberCount: number): Promise<void> {
  const rows = await client.execute(
    `SELECT key, value FROM settings WHERE key IN ('${RECRUITMENT_KEYS.join("','")}')`
  )
  const saved: Record<string, string> = {}
  for (const row of rows.rows) saved[String(row.key)] = String(row.value)
  await client.execute({
    sql: 'INSERT OR IGNORE INTO settings (key, value) VALUES (?, ?)',
    args: [SAVED_KEY, JSON.stringify(saved)],
  })
  await setSetting(client, 'RECRUITMENT_OPEN', 'true')
  await setSetting(client, 'RECRUITMENT_OPENS_AT', '2020-01-01T00:00:00+09:00')

  const inserts = []
  for (let i = 1; i <= memberCount; i++) {
    inserts.push({
      sql: "INSERT OR IGNORE INTO users (id, provider, provider_account_id) VALUES (?, 'kakao', ?)",
      args: [memberId(i), memberId(i)],
    })
  }
  await client.batch(inserts, 'write')
}

async function availablePlots(client: Client): Promise<number[]> {
  const rs = await client.execute(
    "SELECT plot_number FROM plots WHERE status = 'AVAILABLE' AND season_year = (SELECT CAST(value AS INTEGER) FROM settings WHERE key = 'CURRENT_SEASON_YEAR') ORDER BY plot_number"
  )
  return rs.rows.map((r) => Number(r.plot_number))
}

interface Hit {
  status: number
  code: string | null
  ms: number
}

async function apply(base: string, cookie: string, plotNumber: number, i: number): Promise<Hit> {
  const started = performance.now()
  try {
    const res = await fetch(`${base}/api/applications`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', cookie },
      body: JSON.stringify({
        plotNumber,
        name: '시험회원',
        phone: memberPhone(i),
        termsAgreed: true,
        privacyAgreed: true,
      }),
    })
    const body = (await res.json().catch(() => null)) as { error?: { code?: string } } | null
    return { status: res.status, code: body?.error?.code ?? null, ms: performance.now() - started }
  } catch {
    return { status: 0, code: 'NETWORK', ms: performance.now() - started }
  }
}

function percentile(sorted: number[], p: number): number {
  if (sorted.length === 0) return 0
  return sorted[Math.min(sorted.length - 1, Math.floor((p / 100) * sorted.length))]
}

function summarize(label: string, hits: Hit[]): void {
  const ms = hits.map((h) => h.ms).sort((a, b) => a - b)
  const byOutcome = new Map<string, number>()
  for (const h of hits) {
    const key = h.code ? `${h.status} ${h.code}` : String(h.status)
    byOutcome.set(key, (byOutcome.get(key) ?? 0) + 1)
  }
  console.log(
    `${label}: ${hits.length}건 | ${[...byOutcome].map(([k, v]) => `${k}×${v}`).join(', ')} | ` +
      `p50 ${percentile(ms, 50).toFixed(0)}ms, p95 ${percentile(ms, 95).toFixed(0)}ms, 최대 ${(ms.at(-1) ?? 0).toFixed(0)}ms`
  )
}

async function pollStatus(base: string, users: number, minutes: number): Promise<Hit[]> {
  const hits: Hit[] = []
  const endAt = Date.now() + minutes * 60_000
  const one = async () => {
    const started = performance.now()
    try {
      const res = await fetch(`${base}/api/plots/status`, { cache: 'no-store' })
      await res.arrayBuffer()
      hits.push({ status: res.status, code: null, ms: performance.now() - started })
    } catch {
      hits.push({ status: 0, code: 'NETWORK', ms: performance.now() - started })
    }
  }
  const client = async () => {
    // 시작을 20초 안에 흩는다
    await new Promise((r) => setTimeout(r, Math.random() * REFRESH_MS))
    while (Date.now() < endAt) {
      await one()
      await new Promise((r) => setTimeout(r, REFRESH_MS))
    }
  }
  await Promise.all(Array.from({ length: users }, client))
  return hits
}

async function main(): Promise<number> {
  const opts = parseArgs(process.argv.slice(2))
  const url = process.env.TURSO_DATABASE_URL ?? ''
  if (!url.startsWith('file:') && !opts.allowRemote) {
    console.error('로컬 SQLite 파일(file:)에서만 돈다. 시험 DB는 운영자 허락 뒤 --allow-remote')
    return 1
  }
  const client = createClient({ url, authToken: process.env.TURSO_AUTH_TOKEN })
  const memberCount = opts.rush + opts.spread
  let failed = false
  const check = (ok: boolean, message: string) => {
    console.log(`${ok ? '  통과' : '  실패'}: ${message}`)
    if (!ok) failed = true
  }

  try {
    await cleanup(client)
    await prepare(client, memberCount)
    const plots = await availablePlots(client)
    if (plots.length < 1 + opts.spread) throw new Error(`빈 구획이 모자란다 (${plots.length})`)
    const cookies = await Promise.all(
      Array.from({ length: memberCount }, (_, k) => sessionCookie(memberId(k + 1)))
    )
    console.log(`서버 ${opts.base}, 빈 구획 ${plots.length}개, 가상 회원 ${memberCount}명`)

    // 1) 몰림
    const target = plots[0]
    const rush = await Promise.all(
      Array.from({ length: opts.rush }, (_, k) => apply(opts.base, cookies[k], target, k + 1))
    )
    summarize(`1) 같은 구획에 ${opts.rush}명`, rush)
    const won = rush.filter((h) => h.status === 201).length
    check(won === 1, `성공 ${won}명 (1명이어야 한다)`)
    check(
      rush.every((h) => h.status === 201 || h.code === 'PLOT_TAKEN'),
      '나머지는 모두 PLOT_TAKEN (500·BUSY 없음)'
    )
    const heldRows = await client.execute({
      sql: "SELECT count(*) AS n FROM applications WHERE user_id LIKE ? AND plot_number = ? AND status = 'PENDING_PAYMENT'",
      args: [`${PREFIX}%`, target],
    })
    check(Number(heldRows.rows[0].n) === 1, 'DB에도 그 구획의 신청이 1건')

    // 2) 서로 다른 구획 동시 신청
    const spreadPlots = plots.slice(1, 1 + opts.spread)
    const spread = await Promise.all(
      spreadPlots.map((plot, k) =>
        apply(opts.base, cookies[opts.rush + k], plot, opts.rush + k + 1)
      )
    )
    summarize(`2) 서로 다른 구획 ${opts.spread}곳에 동시에`, spread)
    check(spread.every((h) => h.status === 201), '모두 성공')
    const consistent = await client.execute({
      sql: "SELECT count(*) AS n FROM plots p JOIN applications a ON a.id = p.application_id WHERE a.user_id LIKE ? AND p.status = 'HELD' AND a.plot_number = p.plot_number",
      args: [`${PREFIX}%`],
    })
    check(
      Number(consistent.rows[0].n) === 1 + opts.spread,
      `구획 표와 신청 표가 맞는다 (${consistent.rows[0].n}/${1 + opts.spread})`
    )

    // 3) 상태 조회
    if (opts.users > 0 && opts.minutes > 0) {
      console.log(`3) ${opts.users}명이 20초마다 구획 상태 조회, ${opts.minutes}분…`)
      const started = Date.now()
      const polls = await pollStatus(opts.base, opts.users, opts.minutes)
      const seconds = (Date.now() - started) / 1000
      summarize('3) 구획 상태 조회', polls)
      check(
        polls.every((h) => h.status === 200),
        '조회가 모두 200'
      )
      const rps = polls.length / seconds
      const plotRows = await client.execute(
        "SELECT count(*) AS n FROM plots WHERE season_year = (SELECT CAST(value AS INTEGER) FROM settings WHERE key = 'CURRENT_SEASON_YEAR')"
      )
      const settingRows = await client.execute('SELECT count(*) AS n FROM settings')
      const rowsPerRequest = Number(plotRows.rows[0].n) + Number(settingRows.rows[0].n)
      console.log(
        `   초당 ${rps.toFixed(1)}요청. 요청마다 읽는 줄 약 ${rowsPerRequest}(구획+설정, 많게 잡음) → ` +
          `시간당 약 ${Math.round((rps * 3600 * rowsPerRequest) / 10_000) / 100}백만 줄`
      )
    }
  } finally {
    await cleanup(client)
    client.close()
  }
  console.log(failed ? '결과: 실패가 있다' : '결과: 모두 통과')
  return failed ? 1 : 0
}

main()
  .then((code) => process.exit(code))
  .catch((error) => {
    console.error('시험 중단:', error instanceof Error ? error.message : error)
    process.exit(1)
  })
