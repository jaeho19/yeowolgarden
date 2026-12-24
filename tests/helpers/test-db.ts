import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'

import { createClient } from '@libsql/client'
import { drizzle } from 'drizzle-orm/libsql'
import { migrate } from 'drizzle-orm/libsql/migrator'

import * as schema from '@/db/schema'
import type { AppDb } from '@/db/types'

const PREFIX = 'yeowol-test-'
const STALE_MS = 60_000

let swept = false

/**
 * 이전 실행이 남긴 임시 폴더를 치운다.
 * Windows에서는 DB 파일 잠금이 프로세스가 끝날 때까지 풀리지 않아,
 * 테스트가 끝난 직후에는 지워지지 않을 때가 있다.
 */
function sweepStale(): void {
  if (swept) return
  swept = true
  const now = Date.now()
  for (const name of fs.readdirSync(os.tmpdir())) {
    if (!name.startsWith(PREFIX)) continue
    const dir = path.join(os.tmpdir(), name)
    try {
      if (now - fs.statSync(dir).mtimeMs > STALE_MS) {
        fs.rmSync(dir, { recursive: true, force: true })
      }
    } catch {
      // 다른 실행이 쓰는 중이면 그대로 둔다
    }
  }
}

/** 마이그레이션을 모두 적용한 임시 SQLite 파일 DB. 테스트가 끝나면 close()를 부른다. */
export async function createTestDb() {
  sweepStale()
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), PREFIX))
  const file = path.join(dir, 'test.db').replace(/\\/g, '/')
  const url = `file:${file}`
  const client = createClient({ url })
  const db: AppDb = drizzle(client, { schema })
  await migrate(db, {
    migrationsFolder: path.resolve(process.cwd(), 'db/migrations'),
  })
  return {
    db,
    client,
    /** 같은 파일에 연결을 하나 더 열 때 쓴다 (서버가 여러 대인 상황) */
    url,
    close() {
      client.close()
      try {
        fs.rmSync(dir, { recursive: true, force: true })
      } catch {
        // 잠금이 아직 안 풀렸으면 다음 실행의 sweepStale()이 치운다
      }
    },
  }
}
