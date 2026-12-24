/**
 * 쓰기 트랜잭션. DB를 바꾸는 함수는 이것 하나로 감싼다.
 *
 * libSQL 클라이언트의 transaction()은 기본이 쓰기 모드라 BEGIN IMMEDIATE 로 열린다.
 * 쓰기 잠금을 먼저 잡으므로, 읽고 나서 쓰려다 서로 막히는 일이 없다.
 *
 * 잠금이 겹칠 때:
 * - 같은 프로세스 안의 쓰기는 한 줄로 세워 차례로 연다 (잠금 다툼이 생기지 않는다)
 * - 다른 서버나 프로세스가 잠금을 쥐고 있으면 SQLITE_BUSY 가 난다. 잠깐 쉬고 다시 연다.
 *   정해진 시간(기본 5초) 안에 열지 못하면 BUSY 오류(503)를 낸다
 *
 * fn 은 여러 번 불릴 수 있다. DB 밖의 일(메일, 외부 호출)을 안에서 하지 않는다.
 *
 * 참고: docs/02-design/features/site-renewal-2027.design.md 3.2
 */
import type { AppDb, AppTx } from '@/db/types'
import { DomainError } from '@/lib/errors'

/** 잠금을 기다리는 시간. SQLite 의 busy_timeout 과 같은 뜻이다 */
const BUSY_TIMEOUT_MS = 5_000

/** db 마다 앞선 쓰기가 끝나기를 기다리는 줄 */
const queues = new WeakMap<AppDb, Promise<void>>()

function isBusy(error: unknown): boolean {
  let current: unknown = error
  for (let depth = 0; current && depth < 4; depth++) {
    const code = (current as { code?: unknown }).code
    if (typeof code === 'string' && code.startsWith('SQLITE_BUSY')) return true
    current = (current as { cause?: unknown }).cause
  }
  return false
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms))
}

/**
 * 로컬 SQLite 파일(개발, 테스트)에서만 하는 일.
 * 로컬 드라이버는 BEGIN 에 실패한 연결이 읽기 잠금을 쥔 채 남는다. 그러면 잠금을 쥔
 * 쪽의 COMMIT 까지 막혀 양쪽이 다 멈춘다. 실패한 연결을 새로 열어 잠금을 놓는다.
 * (Turso 서버에 붙을 때는 해당하지 않는다.)
 */
async function dropStaleLock(db: AppDb): Promise<void> {
  const client = (
    db as { $client?: { protocol?: string; reconnect?: () => unknown } }
  ).$client
  if (client?.protocol === 'file' && typeof client.reconnect === 'function') {
    await client.reconnect()
  }
}

async function withBusyRetry<T>(
  db: AppDb,
  fn: (tx: AppTx) => Promise<T>,
  busyTimeoutMs: number
): Promise<T> {
  const giveUpAt = Date.now() + busyTimeoutMs
  for (;;) {
    try {
      return await db.transaction(fn)
    } catch (error) {
      if (!isBusy(error)) throw error
      await dropStaleLock(db)
      if (Date.now() >= giveUpAt) throw new DomainError('BUSY')
      // 기다리는 쪽들이 같은 순간에 다시 몰리지 않게 엇갈려 쉰다
      await sleep(5 + Math.random() * 25)
    }
  }
}

export function writeTx<T>(
  db: AppDb,
  fn: (tx: AppTx) => Promise<T>,
  busyTimeoutMs: number = BUSY_TIMEOUT_MS
): Promise<T> {
  const previous = queues.get(db) ?? Promise.resolve()
  const result = previous.then(() => withBusyRetry(db, fn, busyTimeoutMs))
  // 앞의 쓰기가 실패해도 줄은 이어진다
  queues.set(
    db,
    result.then(
      () => undefined,
      () => undefined
    )
  )
  return result
}
