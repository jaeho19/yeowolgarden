import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { and, eq } from 'drizzle-orm'

import { auditLogs, plots } from '@/db/schema'
import { listAdminPlots, updatePlot } from '@/lib/admin-plots'
import { listPlotStatus } from '@/lib/plot-status'
import {
  DUE_AT,
  NIGHT_1,
  applyAs,
  codeOf,
  depositRow,
  ingestAt,
  seedScenario,
  type Scenario,
} from '@/tests/helpers/bank-scenario'
import { createTestDb } from '@/tests/helpers/test-db'

type Ctx = Awaited<ReturnType<typeof createTestDb>>

describe('어드민 구획 (잠그기·풀기·메모)', () => {
  let ctx: Ctx
  let site: Scenario

  beforeEach(async () => {
    ctx = await createTestDb()
    site = await seedScenario(ctx.db)
  })

  afterEach(() => ctx.close())

  const plotRow = async (plotNumber: number) => {
    const row = await ctx.db.select().from(plots).where(eq(plots.plotNumber, plotNumber)).get()
    if (!row) throw new Error(`구획 ${plotNumber} 없음`)
    return row
  }
  const publicCode = async (plotNumber: number) =>
    (await listPlotStatus(ctx.db, 2027)).find((p) => p.n === plotNumber)?.s

  it('선택 가능 구획을 잠그면 준비 중이 되고 아무도 신청할 수 없다', async () => {
    const plot = await plotRow(site.hojeong[0])

    expect(await updatePlot(ctx.db, plot.id, { blocked: true })).toEqual({
      plotNumber: plot.plotNumber,
      status: 'BLOCKED',
      notes: null,
    })
    expect(await publicCode(plot.plotNumber)).toBe('B')
    expect(await codeOf(applyAs(ctx.db, 1, plot.plotNumber))).toBe('PLOT_TAKEN')
  })

  it('잠금을 풀면 다시 신청된다', async () => {
    const plot = await plotRow(site.hojeong[0])
    await updatePlot(ctx.db, plot.id, { blocked: true })

    expect((await updatePlot(ctx.db, plot.id, { blocked: false })).status).toBe('AVAILABLE')
    expect(await publicCode(plot.plotNumber)).toBe('A')
    await applyAs(ctx.db, 1, plot.plotNumber)
  })

  it('입금 대기·확정 구획은 잠글 수 없다', async () => {
    const held = await plotRow(site.hojeong[0])
    const confirmed = await plotRow(site.hojeong[1])
    await applyAs(ctx.db, 1, held.plotNumber)
    await applyAs(ctx.db, 2, confirmed.plotNumber)
    await ingestAt(ctx.db, 'HOJEONG', [depositRow(`홍길동${confirmed.plotNumber}`)], NIGHT_1)

    expect(await codeOf(updatePlot(ctx.db, held.id, { blocked: true }))).toBe('PLOT_IN_USE')
    expect(await codeOf(updatePlot(ctx.db, confirmed.id, { blocked: true }))).toBe(
      'PLOT_IN_USE'
    )
    expect((await plotRow(held.plotNumber)).status).toBe('HELD')
    expect((await plotRow(confirmed.plotNumber)).status).toBe('CONFIRMED')
  })

  it('잠긴 구획을 다시 잠그거나 풀린 구획을 풀면 바뀌는 것 없이 성공한다', async () => {
    const plot = await plotRow(site.hojeong[0])
    await updatePlot(ctx.db, plot.id, { blocked: true })
    expect((await updatePlot(ctx.db, plot.id, { blocked: true })).status).toBe('BLOCKED')

    const other = await plotRow(site.hojeong[1])
    expect((await updatePlot(ctx.db, other.id, { blocked: false })).status).toBe('AVAILABLE')

    // 신청이 있는 구획의 잠금을 풀어도 상태는 그대로다
    await applyAs(ctx.db, 1, site.hojeong[2])
    const held = await plotRow(site.hojeong[2])
    expect((await updatePlot(ctx.db, held.id, { blocked: false })).status).toBe('HELD')
  })

  it('메모는 어느 상태에서나 적고 지운다. 잠그기와 함께도 된다', async () => {
    await applyAs(ctx.db, 1, site.hojeong[0])
    const held = await plotRow(site.hojeong[0])
    expect(await updatePlot(ctx.db, held.id, { notes: '물 빠짐 나쁨' })).toMatchObject({
      status: 'HELD',
      notes: '물 빠짐 나쁨',
    })
    expect((await updatePlot(ctx.db, held.id, { notes: null })).notes).toBeNull()

    const free = await plotRow(site.hojeong[1])
    expect(
      await updatePlot(ctx.db, free.id, { blocked: true, notes: '지분 위치 정해질 때까지' })
    ).toEqual({
      plotNumber: free.plotNumber,
      status: 'BLOCKED',
      notes: '지분 위치 정해질 때까지',
    })
  })

  it('없는 구획은 NOT_FOUND', async () => {
    expect(await codeOf(updatePlot(ctx.db, 'no-such-id', { blocked: true }))).toBe(
      'NOT_FOUND'
    )
  })

  it('변경 기록에 메모 글을 넣지 않는다', async () => {
    const plot = await plotRow(site.hojeong[0])
    await updatePlot(ctx.db, plot.id, { blocked: true, notes: '홍길동 님 문의' })

    const [log] = await ctx.db
      .select()
      .from(auditLogs)
      .where(and(eq(auditLogs.targetId, plot.id), eq(auditLogs.action, 'UPDATE_PLOT')))
      .all()
    expect(log.actor).toBe('admin')
    expect(log.targetType).toBe('Plot')
    expect(JSON.parse(log.payload ?? '{}')).toEqual({
      plotNumber: plot.plotNumber,
      blocked: true,
      notesChanged: true,
    })
  })

  it('어드민 구획 목록: 번호순, 잡고 있는 신청과 함께', async () => {
    const { applicationId } = await applyAs(ctx.db, 1, site.kjfarm[0])

    const list = await listAdminPlots(ctx.db, 2027)

    expect(list).toHaveLength(125)
    expect(list.map((p) => p.plotNumber)).toEqual([...list.map((p) => p.plotNumber)].sort((a, b) => a - b))
    expect(list.find((p) => p.plotNumber === site.kjfarm[0])).toMatchObject({
      corp: 'KJFARM',
      status: 'HELD',
      application: {
        id: applicationId,
        applicantName: '홍길동',
        applicantPhone: '01010000001',
        status: 'PENDING_PAYMENT',
        paymentDueAt: DUE_AT.getTime(),
      },
    })
    expect(list.find((p) => p.plotNumber === site.hojeong[0])).toMatchObject({
      status: 'AVAILABLE',
      notes: null,
      application: null,
    })
  })
})
