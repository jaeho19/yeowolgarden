import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { createClient, type Client } from '@libsql/client'
import { eq } from 'drizzle-orm'
import { drizzle } from 'drizzle-orm/libsql'

import * as schema from '@/db/schema'
import { settings } from '@/db/schema'
import type { AppDb, AppTx } from '@/db/types'
import { DomainError } from '@/lib/errors'
import { writeTx } from '@/lib/write-tx'
import { createTestDb } from '@/tests/helpers/test-db'

type Ctx = Awaited<ReturnType<typeof createTestDb>>

const COUNTER = eq(settings.key, 'COUNTER')

/** 읽고, 잠깐 틈을 준 뒤, 1을 더해 쓴다. 끼어들 수 있으면 값을 잃는다 */
async function increment(tx: AppTx): Promise<void> {
  const row = await tx.select().from(settings).where(COUNTER).get()
  await new Promise((resolve) => setTimeout(resolve, 2))
  await tx
    .update(settings)
    .set({ value: String(Number(row?.value) + 1) })
    .where(COUNTER)
}

describe('writeTx', () => {
  let ctx: Ctx
  let extra: Client[]

  beforeEach(async () => {
    ctx = await createTestDb()
    extra = []
    await ctx.db.insert(settings).values({ key: 'COUNTER', value: '0' })
  })

  afterEach(() => {
    for (const client of extra) client.close()
    ctx.close()
  })

  const counter = async () =>
    (await ctx.db.select().from(settings).where(COUNTER).get())?.value

  /** 같은 파일에 붙은 또 하나의 연결. 서버가 한 대 더 있는 상황이다 */
  function anotherServer(): AppDb {
    const client = createClient({ url: ctx.url })
    extra.push(client)
    return drizzle(client, { schema })
  }

  it('동시에 들어온 쓰기 10개를 하나도 잃지 않고 차례로 처리한다', async () => {
    await Promise.all(
      Array.from({ length: 10 }, () => writeTx(ctx.db, increment))
    )

    expect(await counter()).toBe('10')
  })

  it('서버 세 대에서 동시에 써도 하나도 잃지 않는다', async () => {
    const servers = [ctx.db, anotherServer(), anotherServer()]

    await Promise.all(
      Array.from({ length: 12 }, (_, i) => writeTx(servers[i % 3], increment))
    )

    expect(await counter()).toBe('12')
  })

  it('안에서 오류가 나면 되돌리고 그 오류를 그대로 올린다', async () => {
    const boom = new DomainError('PLOT_TAKEN')
    let calls = 0

    await expect(
      writeTx(ctx.db, async (tx) => {
        calls += 1
        await tx.update(settings).set({ value: '99' }).where(COUNTER)
        throw boom
      })
    ).rejects.toBe(boom)

    expect(await counter()).toBe('0')
    // 잠금과 무관한 오류는 다시 시도하지 않는다
    expect(calls).toBe(1)
  })

  it('앞의 쓰기가 실패해도 뒤의 쓰기는 처리한다', async () => {
    const results = await Promise.allSettled([
      writeTx(ctx.db, async () => {
        throw new Error('앞에서 실패')
      }),
      writeTx(ctx.db, increment),
    ])

    expect(results.map((r) => r.status)).toEqual(['rejected', 'fulfilled'])
    expect(await counter()).toBe('1')
  })

  it('결과를 돌려준다', async () => {
    expect(await writeTx(ctx.db, async () => 'done')).toBe('done')
  })

  it('다른 연결이 쓰는 동안 기다리되, 그쪽의 커밋을 막지 않는다', async () => {
    // 다른 연결이 쓰기 잠금을 쥐고 있다
    const holder = await ctx.client.transaction('write')
    const waiting = writeTx(ctx.db, increment)

    await new Promise((resolve) => setTimeout(resolve, 150))
    await holder.execute("UPDATE settings SET value = '5' WHERE key = 'COUNTER'")
    await holder.commit()

    await waiting
    expect(await counter()).toBe('6')
  })

  it('기다리는 시간 안에 잠금이 풀리지 않으면 BUSY 오류를 낸다', async () => {
    const holder = await ctx.client.transaction('write')
    try {
      const started = Date.now()
      const error = await writeTx(ctx.db, increment, 300).catch((e) => e)

      expect(error).toBeInstanceOf(DomainError)
      expect((error as DomainError).code).toBe('BUSY')
      expect(Date.now() - started).toBeGreaterThanOrEqual(300)
    } finally {
      await holder.rollback()
    }
    expect(await counter()).toBe('0')
  })
})
