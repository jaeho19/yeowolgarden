import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { and, eq } from 'drizzle-orm'

import { applications, auditLogs, plots, settings } from '@/db/schema'
import {
  allowReapply,
  cancelByAdmin,
  listAdminApplications,
  markRefundDone,
} from '@/lib/admin-applications'
import { cancelOwnApplication, claimPlot, countMissedClaims } from '@/lib/claims'
import {
  APPLIED_AT,
  DUE_AT,
  NIGHT_1,
  applyAs,
  codeOf,
  depositRow,
  ingestAt,
  seedScenario,
  type Scenario,
  PLOT_PRICE,
} from '@/tests/helpers/bank-scenario'
import { createTestDb } from '@/tests/helpers/test-db'

type Ctx = Awaited<ReturnType<typeof createTestDb>>

describe('어드민 취소와 환불 완료', () => {
  let ctx: Ctx
  let site: Scenario

  beforeEach(async () => {
    ctx = await createTestDb()
    site = await seedScenario(ctx.db)
  })

  afterEach(() => ctx.close())

  const plotRow = (plotNumber: number) =>
    ctx.db.select().from(plots).where(eq(plots.plotNumber, plotNumber)).get()
  const appRow = (id: string) =>
    ctx.db.select().from(applications).where(eq(applications.id, id)).get()
  const setRefundDeadline = (value: string) =>
    ctx.db
      .insert(settings)
      .values({ key: 'REFUND_DEADLINE_DATE', value })
      .onConflictDoUpdate({ target: settings.key, set: { value } })
  const clearRefundDeadline = () =>
    ctx.db.delete(settings).where(eq(settings.key, 'REFUND_DEADLINE_DATE'))

  /** 호정 구획을 회원 n 이 신청하고 입금까지 마친다 */
  async function confirmedApp(n: number, plot: number) {
    const { applicationId } = await applyAs(ctx.db, n, plot)
    await ingestAt(ctx.db, 'HOJEONG', [depositRow(`홍길동${plot}`)], NIGHT_1)
    expect((await appRow(applicationId))?.status).toBe('CONFIRMED')
    return applicationId
  }

  describe('cancelByAdmin', () => {
    it('입금 대기 신청: 환불할 것 없이 취소하고 구획을 바로 푼다', async () => {
      const plot = site.hojeong[0]
      const { applicationId } = await applyAs(ctx.db, 1, plot)
      const at = new Date('2027-02-02T10:00:00+09:00')

      expect(await cancelByAdmin(ctx.db, applicationId, { reason: '' }, at)).toEqual({
        plotNumber: plot,
        refundStatus: 'NONE',
      })
      expect(await appRow(applicationId)).toMatchObject({
        status: 'CANCELLED',
        cancelledBy: 'ADMIN',
        cancelledAt: at,
        refundStatus: 'NONE',
        adminNote: null,
      })
      expect(await plotRow(plot)).toMatchObject({ status: 'AVAILABLE', applicationId: null })

      // 다른 회원이 바로 신청할 수 있다
      await applyAs(ctx.db, 2, plot, '김영희', at)
    })

    it('운영자 취소는 회원의 놓친 횟수에 들지 않는다', async () => {
      const { applicationId } = await applyAs(ctx.db, 1, site.hojeong[0])
      await cancelByAdmin(ctx.db, applicationId, { reason: '' }, APPLIED_AT)
      expect(await countMissedClaims(ctx.db, 'user-1', 2027)).toBe(0)
    })

    it('확정 신청, 환불 마감일이 정해지지 않았으면 환불할 것', async () => {
      await clearRefundDeadline()
      const plot = site.hojeong[0]
      const id = await confirmedApp(1, plot)
      const at = new Date('2027-02-10T10:00:00+09:00')

      expect(await cancelByAdmin(ctx.db, id, { reason: '' }, at)).toEqual({
        plotNumber: plot,
        refundStatus: 'DUE',
      })
      expect(await appRow(id)).toMatchObject({
        status: 'CANCELLED',
        cancelledBy: 'ADMIN',
        refundStatus: 'DUE',
        refundedAt: null,
      })
      expect(await plotRow(plot)).toMatchObject({ status: 'AVAILABLE', applicationId: null })
    })

    it('시드 기본값: 3월 31일 당일까지는 환불할 것, 4월 1일 0시부터는 개장 전이어도 환불 없음', async () => {
      const a = await confirmedApp(1, site.hojeong[0])
      const b = await confirmedApp(2, site.hojeong[1])

      const lastDay = new Date('2027-03-31T23:59:00+09:00')
      const dayAfter = new Date('2027-04-01T00:00:00+09:00')
      expect((await cancelByAdmin(ctx.db, a, { reason: '' }, lastDay)).refundStatus).toBe('DUE')
      expect((await cancelByAdmin(ctx.db, b, { reason: '' }, dayAfter)).refundStatus).toBe(
        'NONE'
      )
    })

    it('환불 마감일을 바꾸면 그 날로 판정한다. 개장일은 상관없다', async () => {
      await setRefundDeadline('2027-03-06')
      const a = await confirmedApp(1, site.hojeong[0])
      const b = await confirmedApp(2, site.hojeong[1])

      const onDeadline = new Date('2027-03-06T15:00:00+09:00')
      const dayAfter = new Date('2027-03-07T00:00:00+09:00')
      expect((await cancelByAdmin(ctx.db, a, { reason: '' }, onDeadline)).refundStatus).toBe(
        'DUE'
      )
      expect((await cancelByAdmin(ctx.db, b, { reason: '' }, dayAfter)).refundStatus).toBe(
        'NONE'
      )
    })

    it('사유는 신청 메모 뒤에 붙는다', async () => {
      const noted = await applyAs(ctx.db, 2, site.hojeong[0])
      await ctx.db
        .update(applications)
        .set({ adminNote: '전화 문의 있음' })
        .where(eq(applications.id, noted.applicationId))
      await cancelByAdmin(ctx.db, noted.applicationId, { reason: '본인 요청' }, APPLIED_AT)
      expect((await appRow(noted.applicationId))?.adminNote).toBe(
        '전화 문의 있음 / 취소 사유: 본인 요청'
      )

      const { applicationId } = await applyAs(ctx.db, 1, site.hojeong[1])
      await cancelByAdmin(ctx.db, applicationId, { reason: '이사' }, APPLIED_AT)
      expect((await appRow(applicationId))?.adminNote).toBe('취소 사유: 이사')
    })

    it('입금 대기·확정이 아니면 NOT_ACTIVE, 없으면 NOT_FOUND', async () => {
      const { applicationId } = await applyAs(ctx.db, 1, site.hojeong[0])
      await cancelOwnApplication(ctx.db, 'user-1', APPLIED_AT)

      expect(await codeOf(cancelByAdmin(ctx.db, applicationId, { reason: '' }))).toBe(
        'NOT_ACTIVE'
      )
      expect(await codeOf(cancelByAdmin(ctx.db, 'no-such-id', { reason: '' }))).toBe(
        'NOT_FOUND'
      )
    })

    it('처리하지 않은 입금의 후보인 입금 대기 신청은 취소하지 않는다', async () => {
      const plot = site.hojeong[0]
      const { applicationId } = await applyAs(ctx.db, 1, plot)
      // 금액이 달라 확정되지 않고 미매칭으로 남은 입금
      await ingestAt(
        ctx.db,
        'HOJEONG',
        [depositRow(`홍길동${plot}`, { amountKrw: 90_000 })],
        NIGHT_1
      )

      expect(await codeOf(cancelByAdmin(ctx.db, applicationId, { reason: '' }))).toBe(
        'OPEN_DEPOSIT_FIRST'
      )
      expect((await appRow(applicationId))?.status).toBe('PENDING_PAYMENT')
      expect((await plotRow(plot))?.status).toBe('HELD')
    })

    it('변경 기록에 사유와 이름을 넣지 않는다', async () => {
      const id = await confirmedApp(1, site.hojeong[0])
      await cancelByAdmin(ctx.db, id, { reason: '개인 사정 홍길동' }, APPLIED_AT)

      const [log] = await ctx.db
        .select()
        .from(auditLogs)
        .where(and(eq(auditLogs.targetId, id), eq(auditLogs.action, 'ADMIN_CANCEL')))
        .all()
      expect(log.actor).toBe('admin')
      expect(JSON.parse(log.payload ?? '{}')).toEqual({
        plotNumber: site.hojeong[0],
        from: 'CONFIRMED',
        refundStatus: 'DUE',
      })
    })
  })

  describe('markRefundDone', () => {
    it('환불할 것 → 환불 완료', async () => {
      const plot = site.hojeong[0]
      const id = await confirmedApp(1, plot)
      await cancelByAdmin(ctx.db, id, { reason: '' }, APPLIED_AT)
      const at = new Date('2027-02-11T10:00:00+09:00')

      expect(await markRefundDone(ctx.db, id, at)).toEqual({ plotNumber: plot })
      expect(await appRow(id)).toMatchObject({ refundStatus: 'DONE', refundedAt: at })

      const logs = await ctx.db
        .select()
        .from(auditLogs)
        .where(and(eq(auditLogs.targetId, id), eq(auditLogs.action, 'REFUND_DONE')))
        .all()
      expect(logs).toHaveLength(1)
    })

    it('다시 누르거나 환불할 것이 아니면 NOT_REFUND_DUE, 없으면 NOT_FOUND', async () => {
      const id = await confirmedApp(1, site.hojeong[0])
      expect(await codeOf(markRefundDone(ctx.db, id))).toBe('NOT_REFUND_DUE')

      await cancelByAdmin(ctx.db, id, { reason: '' }, APPLIED_AT)
      await markRefundDone(ctx.db, id)
      expect(await codeOf(markRefundDone(ctx.db, id))).toBe('NOT_REFUND_DUE')
      expect(await codeOf(markRefundDone(ctx.db, 'no-such-id'))).toBe('NOT_FOUND')
    })
  })

  describe('allowReapply', () => {
    const LATER = new Date('2027-02-01T11:00:00+09:00')
    const ALLOWED_AT = new Date('2027-02-02T15:00:00+09:00')

    /** 회원 n 이 두 구획을 차례로 신청했다가 본인이 취소한다. 마지막 신청 ID 를 돌려준다 */
    async function missTwice(n: number, plots: [number, number]) {
      let last = ''
      for (const plot of plots) {
        last = (await applyAs(ctx.db, n, plot, '홍길동', LATER)).applicationId
        await cancelOwnApplication(ctx.db, `user-${n}`, LATER)
      }
      return last
    }

    it('두 번 놓친 회원이 다시 신청할 수 있게 된다', async () => {
      const last = await missTwice(1, [site.hojeong[0], site.hojeong[1]])
      expect(await codeOf(applyAs(ctx.db, 1, site.hojeong[2], '홍길동', LATER))).toBe(
        'TOO_MANY_RELEASES'
      )

      expect(await allowReapply(ctx.db, last, ALLOWED_AT)).toEqual({
        plotNumber: site.hojeong[1],
        waived: 2,
      })
      expect(await countMissedClaims(ctx.db, 'user-1', 2027)).toBe(0)
      const rows = await ctx.db
        .select()
        .from(applications)
        .where(eq(applications.userId, 'user-1'))
        .all()
      expect(rows.map((row) => row.missedWaivedAt)).toEqual([ALLOWED_AT, ALLOWED_AT])

      expect(await codeOf(applyAs(ctx.db, 1, site.hojeong[2], '홍길동', ALLOWED_AT))).toBe(
        '성공'
      )
    })

    it('허용한 뒤 다시 두 번 놓치면 또 막힌다', async () => {
      const last = await missTwice(1, [site.hojeong[0], site.hojeong[1]])
      await allowReapply(ctx.db, last, ALLOWED_AT)
      await missTwice(1, [site.hojeong[2], site.hojeong[3]])

      expect(await countMissedClaims(ctx.db, 'user-1', 2027)).toBe(2)
      expect(await codeOf(applyAs(ctx.db, 1, site.hojeong[4], '홍길동', LATER))).toBe(
        'TOO_MANY_RELEASES'
      )
    })

    it('막혀 있지 않으면 NOT_BLOCKED, 없는 신청은 NOT_FOUND', async () => {
      // 한 번만 놓쳤다
      const once = await applyAs(ctx.db, 1, site.hojeong[0], '홍길동', LATER)
      await cancelOwnApplication(ctx.db, 'user-1', LATER)
      expect(await codeOf(allowReapply(ctx.db, once.applicationId))).toBe('NOT_BLOCKED')

      // 운영자 취소는 놓친 것이 아니다
      for (const plot of [site.hojeong[1], site.hojeong[2]]) {
        const { applicationId } = await applyAs(ctx.db, 2, plot, '김영희', LATER)
        await cancelByAdmin(ctx.db, applicationId, { reason: '' }, LATER)
      }
      const [byAdmin] = await ctx.db
        .select({ id: applications.id })
        .from(applications)
        .where(eq(applications.userId, 'user-2'))
        .all()
      expect(await codeOf(allowReapply(ctx.db, byAdmin.id))).toBe('NOT_BLOCKED')

      expect(await codeOf(allowReapply(ctx.db, 'no-such-id'))).toBe('NOT_FOUND')
    })

    it('변경 기록에 구획 번호와 센 수만 남긴다', async () => {
      const last = await missTwice(1, [site.hojeong[0], site.hojeong[1]])
      await allowReapply(ctx.db, last, ALLOWED_AT)

      const [log] = await ctx.db
        .select()
        .from(auditLogs)
        .where(eq(auditLogs.action, 'ALLOW_REAPPLY'))
        .all()
      expect(log).toMatchObject({ actor: 'admin', targetId: last, createdAt: ALLOWED_AT })
      expect(JSON.parse(log.payload ?? '{}')).toEqual({ plotNumber: site.hojeong[1], waived: 2 })
    })

    it('목록에는 막힌 회원의 가장 최근 놓친 신청 하나에만 표시한다', async () => {
      const first = (await applyAs(ctx.db, 1, site.hojeong[0], '홍길동', LATER)).applicationId
      await cancelOwnApplication(ctx.db, 'user-1', LATER)
      const last = (
        await applyAs(ctx.db, 1, site.hojeong[1], '홍길동', new Date('2027-02-01T12:00:00+09:00'))
      ).applicationId
      await cancelOwnApplication(ctx.db, 'user-1', LATER)
      // 한 번만 놓친 회원
      await applyAs(ctx.db, 2, site.hojeong[2], '김영희', LATER)
      await cancelOwnApplication(ctx.db, 'user-2', LATER)

      const flagged = (await listAdminApplications(ctx.db, 2027))
        .filter((row) => row.reapplyBlocked)
        .map((row) => row.id)
      expect(flagged).toEqual([last])
      expect(flagged).not.toContain(first)

      await allowReapply(ctx.db, last, ALLOWED_AT)
      expect(
        (await listAdminApplications(ctx.db, 2027)).some((row) => row.reapplyBlocked)
      ).toBe(false)
    })
  })

  describe('listAdminApplications', () => {
    it('이번 시즌 신청을 최근 것부터, 연결된 입금과 함께', async () => {
      const first = await confirmedApp(1, site.hojeong[0])
      const later = await claimPlot(
        ctx.db,
        { userId: 'user-2', plotNumber: site.hojeong[1], name: '김영희', phone: '01010000002' },
        new Date('2027-02-01T11:00:00+09:00')
      )
      // 다른 시즌의 신청은 빠진다
      await ctx.db.insert(applications).values({
        id: 'old-season',
        seasonYear: 2026,
        plotId: (await plotRow(site.hojeong[2]))!.id,
        plotNumber: site.hojeong[2],
        applicantName: '옛사람',
        applicantPhone: '01077777777',
        amountKrw: 100_000,
        depositorName: `옛사람${site.hojeong[2]}`,
        status: 'CONFIRMED',
        paymentDueAt: APPLIED_AT,
      })

      const list = await listAdminApplications(ctx.db, 2027)

      expect(list.map((row) => row.id)).toEqual([later.applicationId, first])
      expect(list[1]).toMatchObject({
        plotNumber: site.hojeong[0],
        corp: 'HOJEONG',
        applicantName: '홍길동',
        applicantPhone: '01010000001',
        status: 'CONFIRMED',
        refundStatus: 'NONE',
        paymentDueAt: DUE_AT.getTime(),
        deposits: [
          {
            txAt: new Date('2027-02-02T12:00:00+09:00').getTime(),
            amountKrw: PLOT_PRICE,
            depositor: `홍길동${site.hojeong[0]}`,
            corp: 'HOJEONG',
          },
        ],
      })
      expect(list[0].deposits).toEqual([])
    })
  })
})
