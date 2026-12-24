import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { eq, sql } from 'drizzle-orm'

import { plots, settings } from '@/db/schema'
import { seedPlots, seedSettings } from '@/lib/plot-seed'
import { createTestDb } from '@/tests/helpers/test-db'

type Ctx = Awaited<ReturnType<typeof createTestDb>>

describe('구획 시드', () => {
  let ctx: Ctx

  beforeEach(async () => {
    ctx = await createTestDb()
  })

  afterEach(() => ctx.close())

  it('125구획을 법인별로 넣는다', async () => {
    const result = await seedPlots(ctx.db)
    expect(result).toEqual({ total: 125, inserted: 125 })

    const rows = await ctx.db
      .select({ corp: plots.corp, cnt: sql<number>`count(*)` })
      .from(plots)
      .where(eq(plots.seasonYear, 2027))
      .groupBy(plots.corp)
      .all()
    const byCorp = Object.fromEntries(rows.map((r) => [r.corp, Number(r.cnt)]))
    expect(byCorp).toEqual({ HOJEONG: 87, KJFARM: 38 })
  })

  it('모든 구획이 선택 가능 상태로 들어간다', async () => {
    await seedPlots(ctx.db)
    const rows = await ctx.db.select().from(plots).all()
    expect(rows.every((r) => r.status === 'AVAILABLE')).toBe(true)
    expect(rows.every((r) => r.zone >= 1 && r.zone <= 8)).toBe(true)
  })

  it('다시 돌려도 늘지 않고, 이미 바뀐 상태를 건드리지 않는다', async () => {
    await seedPlots(ctx.db)
    await ctx.db
      .update(plots)
      .set({ status: 'HELD', applicationId: 'app-1' })
      .where(eq(plots.plotNumber, 27))

    const again = await seedPlots(ctx.db)
    expect(again).toEqual({ total: 125, inserted: 0 })

    const all = await ctx.db.select().from(plots).all()
    expect(all).toHaveLength(125)
    const p27 = all.find((r) => r.plotNumber === 27)
    expect(p27?.status).toBe('HELD')
    expect(p27?.applicationId).toBe('app-1')
  })

  it('설정 기본값을 넣되 이미 있는 값은 그대로 둔다', async () => {
    await ctx.db.insert(settings).values([
      { key: 'RECRUITMENT_OPEN', value: 'true' },
      { key: 'SEASON_OPEN_DATE', value: '2027-04-03' },
    ])
    await seedSettings(ctx.db)

    const rows = await ctx.db.select().from(settings).all()
    const map = Object.fromEntries(rows.map((r) => [r.key, r.value]))
    expect(map).toEqual({
      RECRUITMENT_OPEN: 'true',
      CURRENT_SEASON_YEAR: '2027',
      RECRUITMENT_OPENS_AT: '2027-02-01T10:00:00+09:00',
      // 운영자 2026-12-08: 3월 31일까지 환불, 4월 2일 개장
      REFUND_DEADLINE_DATE: '2027-03-31',
      SEASON_OPEN_DATE: '2027-04-03',
    })
  })
})
