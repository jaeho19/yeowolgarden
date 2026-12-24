/**
 * 배포 때 DB 준비 (설계서 3.5). 실제 DB 대신 임시 SQLite 파일로
 * 빈 DB, 1차 구축 상태의 DB, 멈춰야 하는 DB를 만들어 본다.
 */
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'

import { createClient, type Client } from '@libsql/client'
import { drizzle } from 'drizzle-orm/libsql'
import { migrate } from 'drizzle-orm/libsql/migrator'
import { afterEach, describe, expect, it } from 'vitest'

import { DeployDbError, prepareDeployDb } from '@/lib/deploy-db'

const MIGRATIONS = path.resolve(process.cwd(), 'db/migrations')
const FIRST_TAG = '0000_workable_christian_walker'

const opened: { client: Client; dir: string }[] = []

function emptyDb(): Client {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'yeowol-test-deploy-'))
  const client = createClient({ url: `file:${path.join(dir, 'db.db').replace(/\\/g, '/')}` })
  opened.push({ client, dir })
  return client
}

/** 1차 구축처럼 0000 하나만 적용한 DB */
async function firstBuildDb(): Promise<Client> {
  const client = emptyDb()
  const folder = fs.mkdtempSync(path.join(os.tmpdir(), 'yeowol-test-mig0-'))
  fs.mkdirSync(path.join(folder, 'meta'))
  fs.copyFileSync(path.join(MIGRATIONS, `${FIRST_TAG}.sql`), path.join(folder, `${FIRST_TAG}.sql`))
  const journal = JSON.parse(fs.readFileSync(path.join(MIGRATIONS, 'meta/_journal.json'), 'utf8'))
  journal.entries = journal.entries.slice(0, 1)
  fs.writeFileSync(path.join(folder, 'meta/_journal.json'), JSON.stringify(journal))
  await migrate(drizzle(client), { migrationsFolder: folder })
  fs.rmSync(folder, { recursive: true, force: true })

  // 옛 시드: 300구획, 설정 셋. 운영자가 접수를 껐다 (2026-12-07)
  const stmts = [
    "INSERT INTO settings (key, value) VALUES ('CURRENT_SEASON_YEAR', '2027'), ('PRICE_PER_UNIT_KRW', '100000'), ('RECRUITMENT_OPEN', 'false')",
    "INSERT INTO announcements (id, title, content) VALUES ('ann-1', '공지', '내용')",
  ]
  for (let n = 1; n <= 300; n++) {
    stmts.push(`INSERT INTO plots (id, plot_number, season_year) VALUES ('old-${n}', ${n}, 2027)`)
  }
  await client.batch(stmts, 'write')
  return client
}

async function oldApplication(client: Client): Promise<void> {
  await client.execute(
    "INSERT INTO applications (id, application_number, season_year, name, phone, email, desired_count, total_price_krw, privacy_agreed) VALUES ('a1', 1, 2027, '홍길동', '01000000000', 'a@example.com', 1, 100000, 1)"
  )
}

async function tableNames(client: Client): Promise<string[]> {
  const rs = await client.execute(
    "SELECT name FROM sqlite_master WHERE type = 'table' ORDER BY name"
  )
  return rs.rows.map((r) => String(r.name))
}

async function setting(client: Client, key: string): Promise<string | null> {
  const rs = await client.execute({ sql: 'SELECT value FROM settings WHERE key = ?', args: [key] })
  return rs.rows.length ? String(rs.rows[0].value) : null
}

afterEach(() => {
  for (const { client, dir } of opened.splice(0)) {
    client.close()
    try {
      fs.rmSync(dir, { recursive: true, force: true })
    } catch {
      // Windows 파일 잠금. 다음 실행의 test-db 가 치운다
    }
  }
})

describe('배포 때 DB 준비', () => {
  it('빈 DB에 새 구조와 125구획을 넣고 접수는 꺼 둔다', async () => {
    const client = emptyDb()
    const report = await prepareDeployDb(client, { migrationsFolder: MIGRATIONS })

    expect(report.before).toEqual({ tables: [], appliedMigrations: 0, legacyApplications: null })
    expect(report.after.appliedMigrations).toBe(6)
    expect(report.after.plots).toEqual({ total: 125, inserted: 125 })
    expect(report.after.seasonYear).toBe(2027)
    expect(report.after.recruitmentOpen).toBe(false)
  })

  it('1차 구축 상태의 DB를 바꾸고, 접수 꺼짐과 공지는 그대로 둔다', async () => {
    const client = await firstBuildDb()
    const report = await prepareDeployDb(client, { migrationsFolder: MIGRATIONS })

    expect(report.before.appliedMigrations).toBe(1)
    expect(report.before.legacyApplications).toBe(0)
    expect(report.after.appliedMigrations).toBe(6)
    expect(report.after.plots).toEqual({ total: 125, inserted: 125 })
    expect(report.after.recruitmentOpen).toBe(false)
    expect(await tableNames(client)).toEqual(
      expect.arrayContaining(['users', 'bank_transactions', 'bank_syncs', 'callback_requests'])
    )
    const ann = await client.execute('SELECT count(*) AS n FROM announcements')
    expect(Number(ann.rows[0].n)).toBe(1)
    expect(await setting(client, 'REFUND_DEADLINE_DATE')).toBe('2027-03-31')
  })

  it('옛 신청이 남아 있으면 아무것도 바꾸지 않고 멈춘다', async () => {
    const client = await firstBuildDb()
    await oldApplication(client)
    const before = await tableNames(client)

    const error = await prepareDeployDb(client, { migrationsFolder: MIGRATIONS }).catch((e) => e)
    expect(error).toBeInstanceOf(DeployDbError)
    expect(error.message).toContain('옛 신청 1건')
    expect(error.message).not.toContain('홍길동')

    expect(await tableNames(client)).toEqual(before)
    const apps = await client.execute('SELECT count(*) AS n FROM applications')
    expect(Number(apps.rows[0].n)).toBe(1)
  })

  it('마이그레이션 기록 없이 테이블만 있으면 멈춘다', async () => {
    const client = await firstBuildDb()
    await client.execute('DROP TABLE __drizzle_migrations')

    const error = await prepareDeployDb(client, { migrationsFolder: MIGRATIONS }).catch((e) => e)
    expect(error).toBeInstanceOf(DeployDbError)
    expect(error.message).toContain('마이그레이션 기록')
    expect(await tableNames(client)).not.toContain('__drizzle_migrations')
  })

  it('다시 돌려도 바뀌는 것이 없다', async () => {
    const client = emptyDb()
    await prepareDeployDb(client, { migrationsFolder: MIGRATIONS })
    await client.execute("UPDATE settings SET value = 'true' WHERE key = 'RECRUITMENT_OPEN'")

    const again = await prepareDeployDb(client, { migrationsFolder: MIGRATIONS })
    expect(again.before.appliedMigrations).toBe(6)
    expect(again.after.appliedMigrations).toBe(6)
    expect(again.after.plots).toEqual({ total: 125, inserted: 0 })
    expect(again.after.recruitmentOpen).toBe(true)
  })

  it('시즌 연도 설정이 도형 파일과 다르면 바꾸기 전에 멈춘다', async () => {
    const client = await firstBuildDb()
    await client.execute("UPDATE settings SET value = '2026' WHERE key = 'CURRENT_SEASON_YEAR'")

    const error = await prepareDeployDb(client, { migrationsFolder: MIGRATIONS }).catch((e) => e)
    expect(error).toBeInstanceOf(DeployDbError)
    expect(error.message).toContain('2026')
    expect(await tableNames(client)).not.toContain('users')
  })
})
