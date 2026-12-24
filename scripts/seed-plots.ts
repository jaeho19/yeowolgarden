/**
 * 구획 시드 스크립트
 *
 * 사용법: pnpm db:seed
 *
 * data/site/site-2027.json 의 구획(125개, 3평·5평)을 plots 에 넣고 설정 기본값을 넣는다.
 * 다시 돌려도 이미 있는 구획과 설정은 건드리지 않는다.
 */
import { config } from 'dotenv'
config({ path: '.env.local' })

import { createClient } from '@libsql/client'
import { drizzle } from 'drizzle-orm/libsql'

import * as schema from '../db/schema'
import { seedPlots, seedSettings } from '../lib/plot-seed'

async function main() {
  const url = process.env.TURSO_DATABASE_URL
  const authToken = process.env.TURSO_AUTH_TOKEN
  if (!url) throw new Error('TURSO_DATABASE_URL is not set')

  const db = drizzle(createClient({ url, authToken }), { schema })
  const result = await seedPlots(db)
  await seedSettings(db)
  console.log(`구획 ${result.total}개 (새로 넣은 것 ${result.inserted}개), 설정 기본값 확인`)
}

main()
  .then(() => process.exit(0))
  .catch((err) => {
    console.error('시드 실패:', err)
    process.exit(1)
  })
