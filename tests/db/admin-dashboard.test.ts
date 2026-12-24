import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { eq } from 'drizzle-orm'

import { settings } from '@/db/schema'
import { cancelByAdmin } from '@/lib/admin-applications'
import { getDashboard } from '@/lib/admin-dashboard'
import { saveCallbackRequest, updateCallbackRequest } from '@/lib/callbacks'
import {
  NIGHT_1,
  NIGHT_4,
  applyAs,
  depositRow,
  ingestAt,
  seedScenario,
  syncBoth,
  type Scenario,
} from '@/tests/helpers/bank-scenario'
import { createTestDb } from '@/tests/helpers/test-db'

type Ctx = Awaited<ReturnType<typeof createTestDb>>

const countOf = (dash: Awaited<ReturnType<typeof getDashboard>>, key: string) =>
  dash.todos.find((todo) => todo.key === key)?.count

describe('getDashboard', () => {
  let ctx: Ctx
  let site: Scenario

  beforeEach(async () => {
    ctx = await createTestDb()
    site = await seedScenario(ctx.db)
  })

  afterEach(() => ctx.close())

  it('처음에는 125구획 모두 선택 가능, 처리할 일은 모두 0', async () => {
    const dash = await getDashboard(ctx.db, NIGHT_1)

    expect(dash.totalPlots).toBe(125)
    expect(dash.plots).toEqual({ AVAILABLE: 125, HELD: 0, CONFIRMED: 0, BLOCKED: 0 })
    expect(dash.applications).toEqual({
      PENDING_PAYMENT: 0,
      CONFIRMED: 0,
      RELEASED: 0,
      CANCELLED: 0,
    })
    expect(dash.todos.map((todo) => todo.key)).toEqual([
      'unmatched',
      'wrongAccount',
      'releasable',
      'refundDue',
      'callbackOperator',
      'callbackTargets',
    ])
    expect(dash.todos.every((todo) => todo.count === 0)).toBe(true)
    expect(dash.todos.map((todo) => todo.href)).toEqual([
      '/admin/bank#unmatched',
      '/admin/bank#wrong-account',
      '/admin/bank#overdue',
      '/admin/applications?view=refund',
      '/admin/callbacks',
      '/admin/callbacks',
    ])
    expect(dash.season.seasonYear).toBe(2027)
    expect(dash.syncs).toHaveLength(2)
  })

  it('신청·입금·전화 요청을 센다', async () => {
    await applyAs(ctx.db, 1, site.hojeong[0])
    await applyAs(ctx.db, 2, site.hojeong[1])
    await applyAs(ctx.db, 3, site.hojeong[2])
    const refund = await applyAs(ctx.db, 4, site.hojeong[3])
    await ingestAt(
      ctx.db,
      'HOJEONG',
      [
        depositRow(`홍길동${site.hojeong[2]}`),
        depositRow(`홍길동${site.hojeong[3]}`),
        depositRow('모르는사람', { amountKrw: 30_000 }),
      ],
      NIGHT_1
    )
    await cancelByAdmin(ctx.db, refund.applicationId, { reason: '' }, NIGHT_1)

    const operator = await saveCallbackRequest(
      ctx.db,
      { name: '김철수', phone: '01055550001', preferredTime: 'ANY', category: 'APPLY', question: '' },
      'WEB',
      NIGHT_1
    )
    await updateCallbackRequest(ctx.db, operator.id, { status: 'NEEDS_OPERATOR' }, NIGHT_1)
    await saveCallbackRequest(
      ctx.db,
      { name: '', phone: '01055550002', preferredTime: 'ANY', category: 'RULES', question: '' },
      'WEB',
      NIGHT_1
    )

    const dash = await getDashboard(ctx.db, NIGHT_1)

    expect(dash.plots).toMatchObject({ AVAILABLE: 122, HELD: 2, CONFIRMED: 1 })
    expect(dash.applications).toEqual({
      PENDING_PAYMENT: 2,
      CONFIRMED: 1,
      RELEASED: 0,
      CANCELLED: 1,
    })
    expect(countOf(dash, 'unmatched')).toBe(1)
    expect(countOf(dash, 'wrongAccount')).toBe(0)
    expect(countOf(dash, 'releasable')).toBe(0)
    expect(countOf(dash, 'refundDue')).toBe(1)
    expect(countOf(dash, 'callbackOperator')).toBe(1)
    expect(countOf(dash, 'callbackTargets')).toBe(1)
  })

  it('기한 지난 신청은 두 계좌가 기한 뒤에 반영됐을 때만 해제할 수 있다고 센다', async () => {
    await applyAs(ctx.db, 1, site.hojeong[0])
    await applyAs(ctx.db, 2, site.kjfarm[0])

    await ingestAt(ctx.db, 'HOJEONG', [], NIGHT_4)
    expect(countOf(await getDashboard(ctx.db, NIGHT_4), 'releasable')).toBe(0)

    await syncBoth(ctx.db, NIGHT_4)
    expect(countOf(await getDashboard(ctx.db, NIGHT_4), 'releasable')).toBe(2)
  })

  it('다른 시즌의 구획과 신청은 세지 않는다', async () => {
    await applyAs(ctx.db, 1, site.hojeong[0])
    await ctx.db
      .update(settings)
      .set({ value: '2028' })
      .where(eq(settings.key, 'CURRENT_SEASON_YEAR'))

    const dash = await getDashboard(ctx.db, NIGHT_1)
    expect(dash.totalPlots).toBe(0)
    expect(dash.applications.PENDING_PAYMENT).toBe(0)
  })
})
