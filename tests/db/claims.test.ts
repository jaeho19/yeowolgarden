import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { createClient, type Client } from '@libsql/client'
import { eq } from 'drizzle-orm'
import { drizzle } from 'drizzle-orm/libsql'

import * as schema from '@/db/schema'
import { applications, auditLogs, plots, settings, users } from '@/db/schema'
import type { AppDb } from '@/db/types'
import {
  MAX_MISSED_CLAIMS,
  cancelOwnApplication,
  claimConflictOf,
  claimPlot,
  countMissedClaims,
  getMyApplication,
  isMissedClaim,
  setAltDepositorName,
} from '@/lib/claims'
import { DomainError } from '@/lib/errors'
import { seedPlots, seedSettings } from '@/lib/plot-seed'
import { createTestDb } from '@/tests/helpers/test-db'

type Ctx = Awaited<ReturnType<typeof createTestDb>>

/** 접수 시작(2/1 오전 10시) 5분 뒤 */
const NOW = new Date('2027-02-01T10:05:00+09:00')
const LATER = new Date('2027-02-01T11:00:00+09:00')
const DUE = '2027-02-03T14:59:59.999Z'

/** n번 회원의 신청 입력. 회원마다 휴대폰 번호가 다르다 */
function claim(n: number, plotNumber = 1, over: { phone?: string; name?: string } = {}) {
  return {
    userId: `user-${n}`,
    plotNumber,
    name: '홍길동',
    phone: `0101000${String(n).padStart(4, '0')}`,
    ...over,
  }
}

async function codeOf(promise: Promise<unknown>): Promise<string> {
  try {
    await promise
  } catch (error) {
    return error instanceof DomainError ? error.code : `다른 오류: ${String(error)}`
  }
  return '성공'
}

describe('임시 확보와 본인 취소', () => {
  let ctx: Ctx
  let extra: Client[]

  beforeEach(async () => {
    ctx = await createTestDb()
    extra = []
    await seedPlots(ctx.db)
    await seedSettings(ctx.db)
    await ctx.db
      .update(settings)
      .set({ value: 'true' })
      .where(eq(settings.key, 'RECRUITMENT_OPEN'))
    await ctx.db.insert(users).values(
      Array.from({ length: 12 }, (_, i) => ({
        id: `user-${i + 1}`,
        provider: 'kakao' as const,
        providerAccountId: `k-${i + 1}`,
      }))
    )
  })

  afterEach(() => {
    for (const client of extra) client.close()
    ctx.close()
  })

  /** 같은 파일에 붙은 또 하나의 연결. 서버가 한 대 더 있는 상황이다 */
  function anotherServer(): AppDb {
    const client = createClient({ url: ctx.url })
    extra.push(client)
    return drizzle(client, { schema })
  }

  const plotOf = async (plotNumber: number) => {
    const row = await ctx.db
      .select()
      .from(plots)
      .where(eq(plots.plotNumber, plotNumber))
      .get()
    if (!row) throw new Error(`구획 ${plotNumber} 없음`)
    return row
  }
  const appsOf = (userId: string) =>
    ctx.db.select().from(applications).where(eq(applications.userId, userId)).all()
  const allApps = () => ctx.db.select().from(applications).all()

  /** 4단계의 일괄 해제가 하는 일을 흉내 낸다 */
  async function release(userId: string) {
    const app = (await appsOf(userId)).find((a) => a.status === 'PENDING_PAYMENT')
    if (!app) throw new Error('입금 대기 신청 없음')
    await ctx.db
      .update(applications)
      .set({ status: 'RELEASED', releasedAt: LATER })
      .where(eq(applications.id, app.id))
    await ctx.db
      .update(plots)
      .set({ status: 'AVAILABLE', applicationId: null })
      .where(eq(plots.id, app.plotId))
  }

  describe('claimPlot', () => {
    it('구획이 입금 대기로 바뀌고 신청이 생긴다', async () => {
      const result = await claimPlot(ctx.db, claim(1, 27), NOW)

      expect(result.plotNumber).toBe(27)
      expect(result.paymentDueAt.toISOString()).toBe(DUE)

      const plot = await plotOf(27)
      expect(plot.status).toBe('HELD')
      expect(plot.applicationId).toBe(result.applicationId)

      const [app] = await appsOf('user-1')
      expect(app).toMatchObject({
        id: result.applicationId,
        seasonYear: 2027,
        plotId: plot.id,
        plotNumber: 27,
        applicantName: '홍길동',
        applicantPhone: '01010000001',
        // 27번은 5평
        amountKrw: 150_000,
        depositorName: '홍길동27',
        altDepositorName: null,
        seedlings: null,
        seedlingOther: null,
        status: 'PENDING_PAYMENT',
        refundStatus: 'NONE',
        createdVia: 'WEB',
      })
      expect(app.paymentDueAt.toISOString()).toBe(DUE)
      expect(app.termsAgreedAt).toEqual(NOW)
      expect(app.privacyAgreedAt).toEqual(NOW)
      expect(app.createdAt).toEqual(NOW)
    })

    it('체험비는 구획 크기로 정한다: 3평 10만 원, 5평 15만 원', async () => {
      // 1번은 밭 1(3평), 108번은 밭 8(5평)
      await claimPlot(ctx.db, claim(1, 1), NOW)
      await claimPlot(ctx.db, claim(2, 108), NOW)
      expect((await appsOf('user-1'))[0].amountKrw).toBe(100_000)
      expect((await appsOf('user-2'))[0].amountKrw).toBe(150_000)
    })

    it('변경 기록을 남기되 이름과 번호는 적지 않는다', async () => {
      const result = await claimPlot(ctx.db, claim(1, 27), NOW)

      const logs = await ctx.db.select().from(auditLogs).all()
      expect(logs).toHaveLength(1)
      expect(logs[0]).toMatchObject({
        action: 'CLAIM_PLOT',
        targetType: 'Application',
        targetId: result.applicationId,
        actor: 'user:user-1',
      })
      expect(JSON.parse(logs[0].payload ?? '{}')).toEqual({ plotNumber: 27 })
    })

    it('같은 구획에 10명이 동시에 신청하면 1명만 성공한다', async () => {
      const codes = await Promise.all(
        Array.from({ length: 10 }, (_, i) =>
          codeOf(claimPlot(ctx.db, claim(i + 1, 1), NOW))
        )
      )

      expect(codes.filter((c) => c === '성공')).toHaveLength(1)
      expect(codes.filter((c) => c === 'PLOT_TAKEN')).toHaveLength(9)

      const apps = await allApps()
      expect(apps).toHaveLength(1)
      const plot = await plotOf(1)
      expect(plot.status).toBe('HELD')
      expect(plot.applicationId).toBe(apps[0].id)
    })

    it('서버 세 대로 나뉘어 들어와도 같은 구획은 1명만 잡는다', async () => {
      const servers = [ctx.db, anotherServer(), anotherServer()]

      const codes = await Promise.all(
        Array.from({ length: 10 }, (_, i) =>
          codeOf(claimPlot(servers[i % 3], claim(i + 1, 1), NOW))
        )
      )

      expect(codes.filter((c) => c === '성공')).toHaveLength(1)
      expect(codes.filter((c) => c === 'PLOT_TAKEN')).toHaveLength(9)
      expect(await allApps()).toHaveLength(1)
      expect((await plotOf(1)).status).toBe('HELD')
    })

    it('한 회원이 두 구획을 동시에 신청해도 하나만 잡힌다', async () => {
      const codes = await Promise.all([
        codeOf(claimPlot(ctx.db, claim(1, 1), NOW)),
        codeOf(claimPlot(ctx.db, claim(1, 2), NOW)),
      ])

      expect([...codes].sort()).toEqual(['ALREADY_APPLIED', '성공'])
      expect(await allApps()).toHaveLength(1)
      const held = [await plotOf(1), await plotOf(2)].filter((p) => p.status === 'HELD')
      expect(held).toHaveLength(1)
    })

    it('이미 신청한 회원은 다른 구획을 신청할 수 없고 그 구획은 그대로다', async () => {
      await claimPlot(ctx.db, claim(1, 1), NOW)

      // 같은 번호로 다시 신청해도, 번호를 바꿔도 "이미 신청"이다
      expect(await codeOf(claimPlot(ctx.db, claim(1, 2), LATER))).toBe('ALREADY_APPLIED')
      expect(
        await codeOf(claimPlot(ctx.db, claim(1, 2, { phone: '01099990000' }), LATER))
      ).toBe('ALREADY_APPLIED')

      expect((await plotOf(2)).status).toBe('AVAILABLE')
      expect(await allApps()).toHaveLength(1)
    })

    it('다른 회원이 같은 휴대폰 번호로 신청하면 막고, 잡았던 구획을 되돌린다', async () => {
      await claimPlot(ctx.db, claim(1, 1), NOW)

      const code = await codeOf(
        claimPlot(ctx.db, claim(2, 2, { phone: claim(1).phone }), LATER)
      )

      expect(code).toBe('PHONE_ALREADY_USED')
      const plot = await plotOf(2)
      expect(plot.status).toBe('AVAILABLE')
      expect(plot.applicationId).toBeNull()
      expect(await appsOf('user-2')).toHaveLength(0)
    })

    it('접수 시작 전에는 신청할 수 없다', async () => {
      const before = new Date('2027-02-01T09:59:59+09:00')
      expect(await codeOf(claimPlot(ctx.db, claim(1, 1), before))).toBe(
        'RECRUITMENT_CLOSED'
      )
      expect((await plotOf(1)).status).toBe('AVAILABLE')
    })

    it('접수가 꺼져 있으면 신청할 수 없다', async () => {
      await ctx.db
        .update(settings)
        .set({ value: 'false' })
        .where(eq(settings.key, 'RECRUITMENT_OPEN'))
      expect(await codeOf(claimPlot(ctx.db, claim(1, 1), NOW))).toBe(
        'RECRUITMENT_CLOSED'
      )
    })

    it('없는 구획 번호는 NOT_FOUND', async () => {
      expect(await codeOf(claimPlot(ctx.db, claim(1, 999), NOW))).toBe('NOT_FOUND')
      expect(await allApps()).toHaveLength(0)
    })

    it('준비 중이거나 확정된 구획은 잡을 수 없다', async () => {
      await ctx.db
        .update(plots)
        .set({ status: 'BLOCKED' })
        .where(eq(plots.plotNumber, 3))
      await ctx.db
        .update(plots)
        .set({ status: 'CONFIRMED' })
        .where(eq(plots.plotNumber, 4))

      expect(await codeOf(claimPlot(ctx.db, claim(1, 3), NOW))).toBe('PLOT_TAKEN')
      expect(await codeOf(claimPlot(ctx.db, claim(1, 4), NOW))).toBe('PLOT_TAKEN')
      expect((await plotOf(3)).status).toBe('BLOCKED')
      expect((await plotOf(4)).status).toBe('CONFIRMED')
    })
  })

  describe('cancelOwnApplication', () => {
    it('취소하면 구획이 바로 풀려 다른 사람이 신청할 수 있다', async () => {
      const first = await claimPlot(ctx.db, claim(1, 5), NOW)

      const result = await cancelOwnApplication(ctx.db, 'user-1', LATER)

      expect(result).toEqual({ applicationId: first.applicationId, plotNumber: 5 })
      const plot = await plotOf(5)
      expect(plot.status).toBe('AVAILABLE')
      expect(plot.applicationId).toBeNull()
      const [app] = await appsOf('user-1')
      expect(app.status).toBe('CANCELLED')
      expect(app.cancelledBy).toBe('USER')
      expect(app.cancelledAt).toEqual(LATER)
      expect(app.refundStatus).toBe('NONE')

      expect(await codeOf(claimPlot(ctx.db, claim(2, 5), LATER))).toBe('성공')
    })

    it('취소도 변경 기록에 남는다', async () => {
      await claimPlot(ctx.db, claim(1, 5), NOW)
      await cancelOwnApplication(ctx.db, 'user-1', LATER)

      const logs = await ctx.db.select().from(auditLogs).all()
      expect(logs.map((l) => l.action)).toEqual(['CLAIM_PLOT', 'CANCEL_APPLICATION'])
      expect(logs[1].actor).toBe('user:user-1')
    })

    it('신청이 없는 회원이 부르면 NO_APPLICATION 이고 남의 신청은 그대로다', async () => {
      await claimPlot(ctx.db, claim(1, 5), NOW)

      expect(await codeOf(cancelOwnApplication(ctx.db, 'user-2', LATER))).toBe(
        'NO_APPLICATION'
      )

      expect((await appsOf('user-1'))[0].status).toBe('PENDING_PAYMENT')
      expect((await plotOf(5)).status).toBe('HELD')
    })

    it('확정된 신청은 본인이 취소할 수 없다', async () => {
      const { applicationId } = await claimPlot(ctx.db, claim(1, 5), NOW)
      await ctx.db
        .update(applications)
        .set({ status: 'CONFIRMED', confirmedAt: LATER })
        .where(eq(applications.id, applicationId))
      await ctx.db
        .update(plots)
        .set({ status: 'CONFIRMED' })
        .where(eq(plots.plotNumber, 5))

      expect(await codeOf(cancelOwnApplication(ctx.db, 'user-1', LATER))).toBe(
        'NOT_PENDING'
      )
      expect((await plotOf(5)).status).toBe('CONFIRMED')
    })

    it('취소한 뒤 같은 번호로 다시 신청할 수 있다', async () => {
      await claimPlot(ctx.db, claim(1, 5), NOW)
      await cancelOwnApplication(ctx.db, 'user-1', LATER)

      expect(await codeOf(claimPlot(ctx.db, claim(1, 6), LATER))).toBe('성공')
      expect(await appsOf('user-1')).toHaveLength(2)
    })
  })

  describe('두 번 놓치면 온라인 재신청을 막는다', () => {
    it('본인 취소 한 번, 해제 한 번이면 세 번째 신청은 TOO_MANY_RELEASES', async () => {
      expect(MAX_MISSED_CLAIMS).toBe(2)

      await claimPlot(ctx.db, claim(1, 1), NOW)
      await cancelOwnApplication(ctx.db, 'user-1', LATER)
      expect(await countMissedClaims(ctx.db, 'user-1', 2027)).toBe(1)

      await claimPlot(ctx.db, claim(1, 2), LATER)
      await release('user-1')
      expect(await countMissedClaims(ctx.db, 'user-1', 2027)).toBe(2)

      expect(await codeOf(claimPlot(ctx.db, claim(1, 3), LATER))).toBe(
        'TOO_MANY_RELEASES'
      )
      expect((await plotOf(3)).status).toBe('AVAILABLE')
    })

    it('운영자가 한 취소는 세지 않는다', async () => {
      for (const plotNumber of [1, 2]) {
        const { applicationId } = await claimPlot(ctx.db, claim(1, plotNumber), NOW)
        await ctx.db
          .update(applications)
          .set({ status: 'CANCELLED', cancelledBy: 'ADMIN', cancelledAt: LATER })
          .where(eq(applications.id, applicationId))
        await ctx.db
          .update(plots)
          .set({ status: 'AVAILABLE', applicationId: null })
          .where(eq(plots.plotNumber, plotNumber))
      }

      expect(await countMissedClaims(ctx.db, 'user-1', 2027)).toBe(0)
      expect(await codeOf(claimPlot(ctx.db, claim(1, 3), LATER))).toBe('성공')
    })

    it('다른 회원의 횟수와는 상관없다', async () => {
      await claimPlot(ctx.db, claim(1, 1), NOW)
      await cancelOwnApplication(ctx.db, 'user-1', LATER)
      await claimPlot(ctx.db, claim(1, 1), LATER)
      await cancelOwnApplication(ctx.db, 'user-1', LATER)

      expect(await codeOf(claimPlot(ctx.db, claim(2, 1), LATER))).toBe('성공')
    })

    it('운영자가 재신청을 허용한 신청은 세지 않는다', async () => {
      await claimPlot(ctx.db, claim(1, 1), NOW)
      await cancelOwnApplication(ctx.db, 'user-1', LATER)
      await claimPlot(ctx.db, claim(1, 2), LATER)
      await cancelOwnApplication(ctx.db, 'user-1', LATER)
      expect(await codeOf(claimPlot(ctx.db, claim(1, 3), LATER))).toBe('TOO_MANY_RELEASES')

      await ctx.db
        .update(applications)
        .set({ missedWaivedAt: LATER })
        .where(eq(applications.userId, 'user-1'))
      expect(await countMissedClaims(ctx.db, 'user-1', 2027)).toBe(0)
      expect(await codeOf(claimPlot(ctx.db, claim(1, 3), LATER))).toBe('성공')
    })
  })

  describe('isMissedClaim', () => {
    const row = (
      status: 'PENDING_PAYMENT' | 'CONFIRMED' | 'RELEASED' | 'CANCELLED',
      cancelledBy: 'USER' | 'ADMIN' | null = null,
      missedWaivedAt: Date | null = null
    ) => ({ status, cancelledBy, missedWaivedAt })

    it('해제와 본인 취소만 센다', () => {
      expect(isMissedClaim(row('RELEASED'))).toBe(true)
      expect(isMissedClaim(row('CANCELLED', 'USER'))).toBe(true)
      expect(isMissedClaim(row('CANCELLED', 'ADMIN'))).toBe(false)
      expect(isMissedClaim(row('PENDING_PAYMENT'))).toBe(false)
      expect(isMissedClaim(row('CONFIRMED'))).toBe(false)
    })

    it('허용 시각이 있으면 세지 않는다', () => {
      expect(isMissedClaim(row('RELEASED', null, LATER))).toBe(false)
      expect(isMissedClaim(row('CANCELLED', 'USER', LATER))).toBe(false)
    })
  })

  describe('setAltDepositorName', () => {
    it('실제 입금자명을 적고 지울 수 있다', async () => {
      await claimPlot(ctx.db, claim(1, 5), NOW)

      await setAltDepositorName(ctx.db, 'user-1', '김영희', LATER)
      expect((await appsOf('user-1'))[0].altDepositorName).toBe('김영희')

      await setAltDepositorName(ctx.db, 'user-1', null, LATER)
      expect((await appsOf('user-1'))[0].altDepositorName).toBeNull()
    })

    it('변경 기록에 이름은 남기지 않는다', async () => {
      await claimPlot(ctx.db, claim(1, 5), NOW)
      await setAltDepositorName(ctx.db, 'user-1', '김영희', LATER)

      const logs = await ctx.db.select().from(auditLogs).all()
      expect(logs[1].action).toBe('SET_ALT_DEPOSITOR')
      expect(logs[1].payload).not.toContain('김영희')
    })

    it('신청이 없으면 NO_APPLICATION, 확정 뒤에는 NOT_PENDING', async () => {
      expect(await codeOf(setAltDepositorName(ctx.db, 'user-1', '김영희', LATER))).toBe(
        'NO_APPLICATION'
      )

      const { applicationId } = await claimPlot(ctx.db, claim(1, 5), NOW)
      await ctx.db
        .update(applications)
        .set({ status: 'CONFIRMED' })
        .where(eq(applications.id, applicationId))

      expect(await codeOf(setAltDepositorName(ctx.db, 'user-1', '김영희', LATER))).toBe(
        'NOT_PENDING'
      )
    })
  })

  describe('getMyApplication', () => {
    it('신청이 없으면 null', async () => {
      expect(await getMyApplication(ctx.db, 'user-1', 2027)).toBeNull()
    })

    it('구획의 밭 번호와 법인을 함께 돌려준다', async () => {
      await claimPlot(ctx.db, claim(1, 108), NOW)

      const mine = await getMyApplication(ctx.db, 'user-1', 2027)
      expect(mine?.application.plotNumber).toBe(108)
      expect(mine?.zone).toBe(8)
      expect(mine?.corp).toBe('KJFARM')
    })

    it('취소한 신청과 새 신청이 있으면 살아 있는 신청을 돌려준다', async () => {
      await claimPlot(ctx.db, claim(1, 1), NOW)
      await cancelOwnApplication(ctx.db, 'user-1', NOW)
      // 같은 시각에 만들어도 살아 있는 쪽이 먼저다
      await claimPlot(ctx.db, claim(1, 2), NOW)

      const mine = await getMyApplication(ctx.db, 'user-1', 2027)
      expect(mine?.application.plotNumber).toBe(2)
      expect(mine?.application.status).toBe('PENDING_PAYMENT')
    })

    it('살아 있는 신청이 없으면 가장 최근 것을 돌려준다', async () => {
      await claimPlot(ctx.db, claim(1, 1), NOW)
      await cancelOwnApplication(ctx.db, 'user-1', NOW)
      await claimPlot(ctx.db, claim(1, 2), NOW)
      await cancelOwnApplication(ctx.db, 'user-1', NOW)

      const mine = await getMyApplication(ctx.db, 'user-1', 2027)
      expect(mine?.application.plotNumber).toBe(2)
      expect(mine?.application.status).toBe('CANCELLED')
    })

    it('남의 신청은 보이지 않는다', async () => {
      await claimPlot(ctx.db, claim(1, 1), NOW)
      expect(await getMyApplication(ctx.db, 'user-2', 2027)).toBeNull()
    })
  })

  describe('claimConflictOf', () => {
    const base = {
      seasonYear: 2027,
      plotNumber: 1,
      applicantName: '홍길동',
      amountKrw: 100_000,
      depositorName: '홍길동1',
      paymentDueAt: new Date(DUE),
    }

    async function violation(
      first: { userId: string; plotId: string; applicantPhone: string },
      second: { userId: string; plotId: string; applicantPhone: string }
    ): Promise<unknown> {
      await ctx.db.insert(applications).values({ id: 'app-1', ...base, ...first })
      return ctx.db
        .insert(applications)
        .values({ id: 'app-2', ...base, ...second })
        .then(
          () => null,
          (error: unknown) => error
        )
    }

    it('회원 인덱스에 걸리면 ALREADY_APPLIED', async () => {
      const error = await violation(
        { userId: 'user-1', plotId: 'p1', applicantPhone: '01010000001' },
        { userId: 'user-1', plotId: 'p2', applicantPhone: '01010000002' }
      )
      expect(claimConflictOf(error)?.code).toBe('ALREADY_APPLIED')
    })

    it('휴대폰 번호 인덱스에 걸리면 PHONE_ALREADY_USED', async () => {
      const error = await violation(
        { userId: 'user-1', plotId: 'p1', applicantPhone: '01010000001' },
        { userId: 'user-2', plotId: 'p2', applicantPhone: '01010000001' }
      )
      expect(claimConflictOf(error)?.code).toBe('PHONE_ALREADY_USED')
    })

    it('구획 인덱스에 걸리면 PLOT_TAKEN', async () => {
      const error = await violation(
        { userId: 'user-1', plotId: 'p1', applicantPhone: '01010000001' },
        { userId: 'user-2', plotId: 'p1', applicantPhone: '01010000002' }
      )
      expect(claimConflictOf(error)?.code).toBe('PLOT_TAKEN')
    })

    it('다른 오류는 null', () => {
      expect(claimConflictOf(new Error('연결이 끊겼습니다'))).toBeNull()
      expect(claimConflictOf(null)).toBeNull()
    })
  })
})
