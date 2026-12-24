import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { eq } from 'drizzle-orm'

import { applications, bankSyncs, plots, users } from '@/db/schema'
import { createTestDb } from '@/tests/helpers/test-db'

type Ctx = Awaited<ReturnType<typeof createTestDb>>

const DUE = new Date('2027-02-03T14:59:59.999Z')

function app(over: Partial<typeof applications.$inferInsert> = {}) {
  return {
    id: 'app-1',
    seasonYear: 2027,
    userId: 'user-1',
    plotId: 'plot-1',
    plotNumber: 1,
    applicantName: '홍길동',
    applicantPhone: '01012345678',
    amountKrw: 100_000,
    depositorName: '홍길동1',
    paymentDueAt: DUE,
    ...over,
  } satisfies typeof applications.$inferInsert
}

describe('새 스키마', () => {
  let ctx: Ctx

  beforeEach(async () => {
    ctx = await createTestDb()
    await ctx.db.insert(users).values([
      { id: 'user-1', provider: 'kakao', providerAccountId: 'k-1' },
      { id: 'user-2', provider: 'google', providerAccountId: 'g-1' },
    ])
    await ctx.db.insert(plots).values([
      { id: 'plot-1', seasonYear: 2027, plotNumber: 1, zone: 1, parcel: '112-1', corp: 'HOJEONG' },
      { id: 'plot-2', seasonYear: 2027, plotNumber: 2, zone: 1, parcel: '112-1', corp: 'HOJEONG' },
    ])
  })

  afterEach(() => ctx.close())

  it('테이블이 모두 있다', async () => {
    const res = await ctx.client.execute(
      "SELECT name FROM sqlite_master WHERE type='table' AND name NOT LIKE 'sqlite_%' AND name NOT LIKE '__drizzle%' ORDER BY name"
    )
    expect(res.rows.map((r) => r.name)).toEqual([
      'announcements',
      'applications',
      'audit_logs',
      'bank_syncs',
      'bank_transactions',
      'callback_requests',
      'plots',
      'settings',
      'users',
    ])
  })

  it('구획과 신청의 기본 상태는 선택 가능, 입금 대기다', async () => {
    await ctx.db.insert(applications).values(app())
    const p = await ctx.db.select().from(plots).where(eq(plots.id, 'plot-1')).get()
    const a = await ctx.db.select().from(applications).where(eq(applications.id, 'app-1')).get()
    expect(p?.status).toBe('AVAILABLE')
    expect(a?.status).toBe('PENDING_PAYMENT')
    expect(a?.refundStatus).toBe('NONE')
    expect(a?.createdVia).toBe('WEB')
  })

  it('같은 시즌에 같은 구획 번호를 두 번 넣을 수 없다', async () => {
    await expect(
      ctx.db.insert(plots).values({
        id: 'plot-x', seasonYear: 2027, plotNumber: 1, zone: 1, parcel: '112-1', corp: 'HOJEONG',
      })
    ).rejects.toThrow()
  })

  it('같은 로그인 계정을 두 번 넣을 수 없다', async () => {
    await expect(
      ctx.db.insert(users).values({ id: 'user-x', provider: 'kakao', providerAccountId: 'k-1' })
    ).rejects.toThrow()
  })

  it('한 구획에 살아 있는 신청은 1건뿐이다', async () => {
    await ctx.db.insert(applications).values(app())
    await expect(
      ctx.db.insert(applications).values(
        app({ id: 'app-2', userId: 'user-2', applicantPhone: '01099998888' })
      )
    ).rejects.toThrow()
  })

  it('한 회원에 살아 있는 신청은 1건뿐이다', async () => {
    await ctx.db.insert(applications).values(app())
    await expect(
      ctx.db.insert(applications).values(
        app({ id: 'app-2', plotId: 'plot-2', plotNumber: 2, applicantPhone: '01099998888' })
      )
    ).rejects.toThrow()
  })

  it('한 휴대폰 번호에 살아 있는 신청은 1건뿐이다', async () => {
    await ctx.db.insert(applications).values(app())
    await expect(
      ctx.db.insert(applications).values(
        app({ id: 'app-2', userId: 'user-2', plotId: 'plot-2', plotNumber: 2 })
      )
    ).rejects.toThrow()
  })

  it('해제되거나 취소된 신청은 제약에 걸리지 않는다', async () => {
    await ctx.db.insert(applications).values(app({ status: 'RELEASED' }))
    await ctx.db.insert(applications).values(app({ id: 'app-2', status: 'CANCELLED' }))
    await ctx.db.insert(applications).values(app({ id: 'app-3' }))
    const rows = await ctx.db.select().from(applications).all()
    expect(rows).toHaveLength(3)
  })

  it('대리 신청(회원 없음)은 여러 건이 함께 있을 수 있다', async () => {
    await ctx.db.insert(applications).values(
      app({ userId: null, createdVia: 'ADMIN' })
    )
    await ctx.db.insert(applications).values(
      app({
        id: 'app-2', userId: null, createdVia: 'ADMIN',
        plotId: 'plot-2', plotNumber: 2, applicantPhone: '01099998888',
      })
    )
    const rows = await ctx.db.select().from(applications).all()
    expect(rows).toHaveLength(2)
  })

  it('반영 기록의 건수는 기본이 0이다', async () => {
    await ctx.db.insert(bankSyncs).values({
      id: 'sync-1',
      corp: 'HOJEONG',
      status: 'FAILED',
      source: 'AUTO_FETCH',
      fetchedAt: new Date('2027-02-01T21:00:00+09:00'),
      reason: '조회 결과 표를 찾지 못함',
    })
    const row = await ctx.db
      .select()
      .from(bankSyncs)
      .where(eq(bankSyncs.id, 'sync-1'))
      .get()
    expect(row?.received).toBe(0)
    expect(row?.newCount).toBe(0)
    expect(row?.matched).toBe(0)
    expect(row?.unmatched).toBe(0)
    expect(row?.fetchedAt.toISOString()).toBe('2027-02-01T12:00:00.000Z')
  })
})
