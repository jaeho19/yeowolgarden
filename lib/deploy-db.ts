/**
 * 배포 때 DB 준비 (설계서 3.5). 실제 DB의 접속값은 Netlify에만 있으므로,
 * 실제 배포의 빌드 단계에서 scripts/deploy-db.ts 가 이 함수를 부른다.
 *
 * 순서: 먼저 본다(바꾸지 않는다) → 마이그레이션 → 구획·설정 시드 → 다시 본다.
 * 모르는 상태이거나 지우면 안 되는 것이 있으면 바꾸기 전에 DeployDbError 로 멈춘다.
 * 그러면 빌드가 실패하고 지금 사이트가 그대로 남는다.
 *
 * 오류 문장과 보고에는 숫자와 테이블 이름만 넣는다(이름·번호를 빌드 로그에 남기지 않는다).
 */
import type { Client } from '@libsql/client'
import { drizzle } from 'drizzle-orm/libsql'
import { migrate } from 'drizzle-orm/libsql/migrator'
import { readMigrationFiles } from 'drizzle-orm/migrator'

import * as schema from '@/db/schema'
import { seedPlots, seedSettings } from '@/lib/plot-seed'
import { SITE_PLOTS, SITE_SEASON_YEAR } from '@/lib/site-data'

const MIGRATIONS_TABLE = '__drizzle_migrations'
/** 옛 applications·plots 를 지우는 마이그레이션의 순번 (0001_drop_legacy) */
const DROP_LEGACY_INDEX = 1

export class DeployDbError extends Error {
  constructor(message: string) {
    super(message)
    this.name = 'DeployDbError'
  }
}

export interface DeployDbReport {
  before: {
    tables: string[]
    appliedMigrations: number
    /** 옛 구조의 신청 수. 옛 구조가 아니면 null */
    legacyApplications: number | null
  }
  after: {
    appliedMigrations: number
    plots: { total: number; inserted: number }
    seasonYear: number
    recruitmentOpen: boolean
  }
}

async function listTables(client: Client): Promise<string[]> {
  const rs = await client.execute(
    "SELECT name FROM sqlite_master WHERE type = 'table' AND name NOT LIKE 'sqlite_%' ORDER BY name"
  )
  return rs.rows.map((row) => String(row.name))
}

async function countRows(client: Client, sqlText: string): Promise<number> {
  const rs = await client.execute(sqlText)
  return Number(rs.rows[0]?.[0] ?? 0)
}

async function readSetting(client: Client, key: string): Promise<string | null> {
  const rs = await client.execute({ sql: 'SELECT value FROM settings WHERE key = ?', args: [key] })
  return rs.rows.length > 0 ? String(rs.rows[0].value) : null
}

async function appliedCount(client: Client, tables: string[]): Promise<number> {
  if (!tables.includes(MIGRATIONS_TABLE)) return 0
  return countRows(client, `SELECT count(*) FROM ${MIGRATIONS_TABLE}`)
}

/** 바꾸기 전에 보는 것. 멈출 이유가 있으면 DeployDbError */
async function inspect(client: Client, migrationCount: number): Promise<DeployDbReport['before']> {
  const tables = await listTables(client)
  const appTables = tables.filter((name) => name !== MIGRATIONS_TABLE)

  const applied = await appliedCount(client, tables)
  if (appTables.length > 0 && applied === 0) {
    throw new DeployDbError(
      `마이그레이션 기록(${MIGRATIONS_TABLE}) 없이 테이블 ${appTables.length}개가 있습니다. ` +
        '어떤 구조인지 알 수 없어 바꾸지 않았습니다. 실제 DB 상태를 손으로 확인해야 합니다.'
    )
  }
  if (applied > migrationCount) {
    throw new DeployDbError(
      `DB에 적용된 마이그레이션(${applied}개)이 코드에 있는 것(${migrationCount}개)보다 많습니다. ` +
        '더 새로운 코드로 이미 배포된 DB일 수 있어 바꾸지 않았습니다.'
    )
  }

  // 0001 이 옛 신청 표를 지운다. 아직 적용 전인데 옛 신청이 있으면 멈춘다
  let legacyApplications: number | null = null
  if (applied > 0 && applied <= DROP_LEGACY_INDEX && tables.includes('applications')) {
    legacyApplications = await countRows(client, 'SELECT count(*) FROM applications')
    if (legacyApplications > 0) {
      throw new DeployDbError(
        `옛 신청 ${legacyApplications}건이 있습니다. 이번 배포는 옛 신청 표를 지우고 새로 만듭니다. ` +
          '어드민에서 목록을 내려받아 보관하고 신청을 지운 뒤 다시 배포하세요.'
      )
    }
  }

  if (tables.includes('settings')) {
    const seasonYear = await readSetting(client, 'CURRENT_SEASON_YEAR')
    if (seasonYear !== null && Number(seasonYear) !== SITE_SEASON_YEAR) {
      throw new DeployDbError(
        `설정의 시즌 연도(CURRENT_SEASON_YEAR=${seasonYear})가 구획 도형 파일의 ${SITE_SEASON_YEAR}년과 다릅니다. ` +
          '이대로 배포하면 지도에 구획이 나오지 않아 바꾸지 않았습니다.'
      )
    }
  }

  return { tables: appTables, appliedMigrations: applied, legacyApplications }
}

export async function prepareDeployDb(
  client: Client,
  opts: { migrationsFolder: string }
): Promise<DeployDbReport> {
  const migrationCount = readMigrationFiles({ migrationsFolder: opts.migrationsFolder }).length
  const before = await inspect(client, migrationCount)

  const db = drizzle(client, { schema })
  await migrate(db, { migrationsFolder: opts.migrationsFolder })
  const plots = await seedPlots(db)
  await seedSettings(db)

  const tables = await listTables(client)
  const applied = await appliedCount(client, tables)
  const seasonYear = Number(await readSetting(client, 'CURRENT_SEASON_YEAR'))
  if (applied !== migrationCount) {
    throw new DeployDbError(
      `마이그레이션이 ${applied}개만 적용됐습니다(코드에는 ${migrationCount}개). 사이트를 열기 전에 확인해야 합니다.`
    )
  }
  if (plots.total !== SITE_PLOTS.length || seasonYear !== SITE_SEASON_YEAR) {
    throw new DeployDbError(
      `구획 ${plots.total}개, 시즌 ${seasonYear}년입니다(기대: ${SITE_PLOTS.length}개, ${SITE_SEASON_YEAR}년). ` +
        '사이트를 열기 전에 확인해야 합니다.'
    )
  }

  return {
    before,
    after: {
      appliedMigrations: applied,
      plots,
      seasonYear,
      recruitmentOpen: (await readSetting(client, 'RECRUITMENT_OPEN')) === 'true',
    },
  }
}
