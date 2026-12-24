/**
 * DB 상태 확인
 * 사용: pnpm tsx scripts/check-db.ts
 */
import { config } from 'dotenv'
config({ path: '.env.local' })

import { createClient } from '@libsql/client'

async function main() {
  const c = createClient({
    url: process.env.TURSO_DATABASE_URL!,
    authToken: process.env.TURSO_AUTH_TOKEN,
  })

  const tables = await c.execute(
    "SELECT name FROM sqlite_master WHERE type='table' AND name NOT LIKE 'sqlite_%' AND name NOT LIKE '__drizzle%' ORDER BY name"
  )
  console.log('테이블:', tables.rows.map((r) => r.name).join(', '))

  const byCorp = await c.execute(
    'SELECT season_year, corp, status, COUNT(*) AS cnt FROM plots GROUP BY season_year, corp, status ORDER BY season_year, corp, status'
  )
  console.log('구획 (시즌·법인·상태별):', byCorp.rows)

  const apps = await c.execute(
    'SELECT season_year, status, COUNT(*) AS cnt FROM applications GROUP BY season_year, status'
  )
  console.log('신청 (시즌·상태별):', apps.rows)

  const members = await c.execute(
    'SELECT provider, COUNT(*) AS cnt FROM users GROUP BY provider ORDER BY provider'
  )
  console.log('회원 (로그인 수단별):', members.rows)

  const bank = await c.execute(
    'SELECT corp, match_status, COUNT(*) AS cnt FROM bank_transactions GROUP BY corp, match_status ORDER BY corp, match_status'
  )
  console.log('입금 (계좌·대조 상태별):', bank.rows)

  const syncs = await c.execute(
    'SELECT corp, status, COUNT(*) AS cnt, MAX(fetched_at) AS last_ms FROM bank_syncs GROUP BY corp, status ORDER BY corp, status'
  )
  console.log('거래내역 반영 (계좌·결과별):', syncs.rows)

  const settings = await c.execute('SELECT key, value FROM settings ORDER BY key')
  console.log('설정:', settings.rows)
}

main()
  .then(() => process.exit(0))
  .catch((e) => {
    console.error(e)
    process.exit(1)
  })
