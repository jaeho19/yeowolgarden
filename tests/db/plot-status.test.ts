import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { eq } from 'drizzle-orm'

import { plots, settings, users } from '@/db/schema'
import { claimPlot } from '@/lib/claims'
import { seedPlots, seedSettings } from '@/lib/plot-seed'
import {
  findPlot,
  getPlotStatus,
  listPlotStatus,
  nearbyAvailablePlots,
} from '@/lib/plot-status'
import { createTestDb } from '@/tests/helpers/test-db'

type Ctx = Awaited<ReturnType<typeof createTestDb>>

const NOW = new Date('2027-02-01T10:05:00+09:00')

describe('구획 상태 조회', () => {
  let ctx: Ctx

  beforeEach(async () => {
    ctx = await createTestDb()
    await seedPlots(ctx.db)
    await seedSettings(ctx.db)
    await ctx.db
      .update(settings)
      .set({ value: 'true' })
      .where(eq(settings.key, 'RECRUITMENT_OPEN'))
    await ctx.db
      .insert(users)
      .values({ id: 'user-1', provider: 'kakao', providerAccountId: 'k-1' })
  })

  afterEach(() => ctx.close())

  const setStatus = (plotNumber: number, status: 'CONFIRMED' | 'BLOCKED') =>
    ctx.db.update(plots).set({ status }).where(eq(plots.plotNumber, plotNumber))

  it('125개를 번호 순으로, 번호와 상태 글자만 준다', async () => {
    await claimPlot(
      ctx.db,
      { userId: 'user-1', plotNumber: 2, name: '홍길동', phone: '01012345678' },
      NOW
    )
    await setStatus(3, 'CONFIRMED')
    await setStatus(4, 'BLOCKED')

    const list = await listPlotStatus(ctx.db, 2027)

    expect(list).toHaveLength(125)
    expect(list.map((p) => p.n)).toEqual(Array.from({ length: 125 }, (_, i) => i + 1))
    expect(list.slice(0, 5)).toEqual([
      { n: 1, s: 'A' },
      { n: 2, s: 'H' },
      { n: 3, s: 'C' },
      { n: 4, s: 'B' },
      { n: 5, s: 'A' },
    ])
    for (const item of list) expect(Object.keys(item).sort()).toEqual(['n', 's'])
  })

  it('접수 중인지와 시작 시각을 함께 준다', async () => {
    const before = await getPlotStatus(ctx.db, new Date('2027-01-20T09:00:00+09:00'))
    expect(before.open).toBe(false)
    expect(before.opensAt).toBe('2027-02-01T01:00:00.000Z')
    expect(before.plots).toHaveLength(125)

    const after = await getPlotStatus(ctx.db, NOW)
    expect(after.open).toBe(true)
    expect(Object.keys(after).sort()).toEqual(['open', 'opensAt', 'plots'])
  })

  it('번호로 구획을 찾는다', async () => {
    expect((await findPlot(ctx.db, 2027, 100))?.corp).toBe('KJFARM')
    expect(await findPlot(ctx.db, 2027, 999)).toBeNull()
    expect(await findPlot(ctx.db, 2026, 1)).toBeNull()
  })

  it('가까운 빈 구획은 선택 가능한 것에서만 고른다', async () => {
    const all = await nearbyAvailablePlots(ctx.db, 27, 3)
    expect(all).toHaveLength(3)
    expect(all).not.toContain(27)

    // 가장 가까운 구획이 확정되면 후보에서 빠진다
    await setStatus(all[0], 'CONFIRMED')
    const next = await nearbyAvailablePlots(ctx.db, 27, 3)
    expect(next).not.toContain(all[0])
    expect(next).toHaveLength(3)
  })
})
