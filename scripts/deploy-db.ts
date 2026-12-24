/**
 * 배포 때 DB 준비 (설계서 3.5, lib/deploy-db.ts)
 *
 * Netlify 실제 배포(netlify.toml 의 [context.production])에서 next build 앞에 돈다.
 *   pnpm db:deploy
 * CONTEXT 가 production 이 아니면 아무것도 하지 않는다(미리보기·브랜치 배포).
 *
 * 이 PC에서 시험할 때: 로컬 SQLite 파일에만
 *   TURSO_DATABASE_URL=file:/tmp/x.db pnpm db:deploy --local
 */
import path from 'node:path'

import { config } from 'dotenv'

import { createClient } from '@libsql/client'

import { DeployDbError, prepareDeployDb } from '../lib/deploy-db'

async function main(): Promise<number> {
  const local = process.argv.includes('--local')
  if (local) config({ path: '.env.local', quiet: true })

  const context = process.env.CONTEXT
  if (!local && context !== 'production') {
    console.log(`[db:deploy] 실제 배포가 아니라 건너뜁니다 (CONTEXT=${context ?? '없음'})`)
    return 0
  }

  const url = process.env.TURSO_DATABASE_URL
  if (!url) {
    console.error('[db:deploy] TURSO_DATABASE_URL 이 없습니다')
    return 1
  }
  if (local && !url.startsWith('file:')) {
    console.error('[db:deploy] --local 은 로컬 SQLite 파일(file:)에서만 돕니다')
    return 1
  }

  const client = createClient({ url, authToken: process.env.TURSO_AUTH_TOKEN })
  try {
    const report = await prepareDeployDb(client, {
      migrationsFolder: path.resolve(process.cwd(), 'db/migrations'),
    })
    const { before, after } = report
    console.log(
      `[db:deploy] 전: 테이블 ${before.tables.length}개, 마이그레이션 ${before.appliedMigrations}개` +
        (before.legacyApplications === null ? '' : `, 옛 신청 ${before.legacyApplications}건`)
    )
    console.log(
      `[db:deploy] 후: 마이그레이션 ${after.appliedMigrations}개, 구획 ${after.plots.total}개` +
        ` (새로 넣은 것 ${after.plots.inserted}개), 시즌 ${after.seasonYear}년,` +
        ` 접수 ${after.recruitmentOpen ? '켜짐' : '꺼짐'}`
    )
    return 0
  } catch (error) {
    if (error instanceof DeployDbError) {
      console.error(`[db:deploy] 멈춤: ${error.message}`)
    } else {
      // 예상하지 못한 오류. 마이그레이션·시드의 SQL에는 신청자 정보가 없다
      const message = error instanceof Error ? error.message : String(error)
      console.error(`[db:deploy] 실패: ${message.slice(0, 500)}`)
    }
    return 1
  } finally {
    client.close()
  }
}

main().then((code) => process.exit(code))
