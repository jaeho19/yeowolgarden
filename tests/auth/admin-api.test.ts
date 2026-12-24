import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const h = vi.hoisted(() => ({ cookie: '', db: undefined as unknown }))

vi.mock('next/headers', () => ({
  headers: async () =>
    new Headers({
      cookie: h.cookie,
      host: 'localhost:3000',
      'x-forwarded-proto': 'http',
    }),
  cookies: async () => {
    throw new Error('이 테스트에서는 쓰지 않는다')
  },
}))

// 앱의 DB 대신 테스트마다 새로 만든 임시 DB를 쓴다
vi.mock('@/lib/db', () => ({
  get db() {
    return h.db
  },
}))

import { eq } from 'drizzle-orm'

import { POST as allowReapplyRoute } from '@/app/api/admin/applications/[id]/allow-reapply/route'
import { POST as cancelRoute } from '@/app/api/admin/applications/[id]/cancel/route'
import { POST as refundDoneRoute } from '@/app/api/admin/applications/[id]/refund-done/route'
import { PATCH as plotRoute } from '@/app/api/admin/plots/[id]/route'
import { POST as recruitmentRoute } from '@/app/api/admin/settings/recruitment/route'
import { POST as seasonRoute } from '@/app/api/admin/settings/season/route'
import { plots, settings } from '@/db/schema'
import { cancelOwnApplication, countMissedClaims } from '@/lib/claims'
import { readSeason } from '@/lib/season'
import {
  applyAs,
  depositRow,
  ingestAt,
  seedScenario,
  type Scenario,
} from '@/tests/helpers/bank-scenario'
import {
  ADMIN_SESSION_COOKIE,
  MEMBER_SESSION_COOKIE,
  sessionCookie,
} from '@/tests/helpers/session-cookie'
import { createTestDb } from '@/tests/helpers/test-db'

type Ctx = Awaited<ReturnType<typeof createTestDb>>

const BASE = 'http://localhost:3000'

function send(method: string, path: string, body?: unknown): Request {
  return new Request(`${BASE}${path}`, {
    method,
    headers: { 'content-type': 'application/json' },
    body: body === undefined ? undefined : JSON.stringify(body),
  })
}

const idOf = (id: string) => ({ params: Promise.resolve({ id }) })

describe('어드민 신청·구획·설정 API', () => {
  let ctx: Ctx
  let site: Scenario

  async function loginAsAdmin() {
    h.cookie = await sessionCookie(ADMIN_SESSION_COOKIE, { role: 'admin' })
  }

  beforeEach(async () => {
    ctx = await createTestDb()
    h.db = ctx.db
    h.cookie = ''
    site = await seedScenario(ctx.db)
    // 라우트는 지금 시각으로 판정한다. 접수 시작을 지난 때로 둔다
    await ctx.db
      .update(settings)
      .set({ value: '2020-01-01T00:00:00+09:00' })
      .where(eq(settings.key, 'RECRUITMENT_OPENS_AT'))
    vi.spyOn(console, 'error').mockImplementation(() => {})
  })

  afterEach(() => {
    vi.restoreAllMocks()
    ctx.close()
  })

  const plotId = async (plotNumber: number) => {
    const row = await ctx.db.select().from(plots).where(eq(plots.plotNumber, plotNumber)).get()
    if (!row) throw new Error(`구획 ${plotNumber} 없음`)
    return row.id
  }

  describe('어드민이 아니면 401', () => {
    const calls: [string, () => Promise<Response>][] = [
      [
        '어드민 취소',
        () => cancelRoute(send('POST', '/api/admin/applications/a/cancel', {}), idOf('a')),
      ],
      [
        '환불 완료',
        () => refundDoneRoute(send('POST', '/api/admin/applications/a/refund-done'), idOf('a')),
      ],
      [
        '재신청 허용',
        () =>
          allowReapplyRoute(send('POST', '/api/admin/applications/a/allow-reapply'), idOf('a')),
      ],
      [
        '구획 고치기',
        () => plotRoute(send('PATCH', '/api/admin/plots/p', { blocked: true }), idOf('p')),
      ],
      [
        '접수 켜기·끄기',
        () => recruitmentRoute(send('POST', '/api/admin/settings/recruitment', { open: true })),
      ],
      [
        '시즌 일정',
        () =>
          seasonRoute(
            send('POST', '/api/admin/settings/season', {
              opensAt: '2027-02-01T10:00',
              refundDeadline: '',
              seasonOpenDate: '',
            })
          ),
      ],
    ]

    for (const [name, call] of calls) {
      it(`${name}: 쿠키 없이`, async () => {
        expect((await call()).status).toBe(401)
      })

      it(`${name}: 회원 쿠키로`, async () => {
        h.cookie = await sessionCookie(MEMBER_SESSION_COOKIE, {
          role: 'member',
          userId: 'user-1',
        })
        expect((await call()).status).toBe(401)
      })
    }

    it('회원 쿠키로는 설정이 바뀌지 않는다', async () => {
      h.cookie = await sessionCookie(MEMBER_SESSION_COOKIE, { role: 'member', userId: 'user-1' })
      await recruitmentRoute(send('POST', '/api/admin/settings/recruitment', { open: true }))
      expect((await readSeason(ctx.db)).recruitmentSwitch).toBe(true) // seedScenario 가 켠 그대로
      await recruitmentRoute(send('POST', '/api/admin/settings/recruitment', { open: false }))
      expect((await readSeason(ctx.db)).recruitmentSwitch).toBe(true)
    })
  })

  describe('취소와 환불 완료', () => {
    it('확정 신청을 취소하면 환불할 것, 환불 완료를 두 번 누르면 409', async () => {
      await loginAsAdmin()
      // 라우트는 지금 시각으로 판정한다. 환불 마감일이 없으면 환불할 것으로 본다
      await ctx.db.delete(settings).where(eq(settings.key, 'REFUND_DEADLINE_DATE'))
      const plot = site.hojeong[0]
      const { applicationId } = await applyAs(ctx.db, 1, plot, '홍길동', new Date())
      await ingestAt(ctx.db, 'HOJEONG', [depositRow(`홍길동${plot}`)], new Date())

      const res = await cancelRoute(
        send('POST', `/api/admin/applications/${applicationId}/cancel`, { reason: '본인 요청' }),
        idOf(applicationId)
      )
      expect(res.status).toBe(200)
      expect(await res.json()).toEqual({ plotNumber: plot, refundStatus: 'DUE' })

      const again = await cancelRoute(
        send('POST', `/api/admin/applications/${applicationId}/cancel`, {}),
        idOf(applicationId)
      )
      expect(again.status).toBe(409)
      expect((await again.json()).error.code).toBe('NOT_ACTIVE')

      const done = await refundDoneRoute(
        send('POST', `/api/admin/applications/${applicationId}/refund-done`),
        idOf(applicationId)
      )
      expect(done.status).toBe(200)
      expect(await done.json()).toEqual({ plotNumber: plot })

      const twice = await refundDoneRoute(
        send('POST', `/api/admin/applications/${applicationId}/refund-done`),
        idOf(applicationId)
      )
      expect(twice.status).toBe(409)
      expect((await twice.json()).error.code).toBe('NOT_REFUND_DUE')
    })

    it('사유가 너무 길면 400, 없는 신청은 404', async () => {
      await loginAsAdmin()
      const long = await cancelRoute(
        send('POST', '/api/admin/applications/x/cancel', { reason: '가'.repeat(201) }),
        idOf('x')
      )
      expect(long.status).toBe(400)

      const missing = await cancelRoute(
        send('POST', '/api/admin/applications/x/cancel', {}),
        idOf('x')
      )
      expect(missing.status).toBe(404)
    })
  })

  describe('재신청 허용', () => {
    it('두 번 놓친 회원을 풀어 준다. 다시 누르면 409, 없는 신청은 404', async () => {
      const now = new Date()
      let last = ''
      for (const plot of [site.hojeong[0], site.hojeong[1]]) {
        last = (await applyAs(ctx.db, 1, plot, '홍길동', now)).applicationId
        await cancelOwnApplication(ctx.db, 'user-1', now)
      }

      // 회원 쿠키로는 풀 수 없다
      h.cookie = await sessionCookie(MEMBER_SESSION_COOKIE, { role: 'member', userId: 'user-1' })
      const asMember = await allowReapplyRoute(
        send('POST', `/api/admin/applications/${last}/allow-reapply`),
        idOf(last)
      )
      expect(asMember.status).toBe(401)
      expect(await countMissedClaims(ctx.db, 'user-1', 2027)).toBe(2)

      await loginAsAdmin()
      const res = await allowReapplyRoute(
        send('POST', `/api/admin/applications/${last}/allow-reapply`),
        idOf(last)
      )
      expect(res.status).toBe(200)
      expect(await res.json()).toEqual({ plotNumber: site.hojeong[1], waived: 2 })
      expect(await countMissedClaims(ctx.db, 'user-1', 2027)).toBe(0)

      const again = await allowReapplyRoute(
        send('POST', `/api/admin/applications/${last}/allow-reapply`),
        idOf(last)
      )
      expect(again.status).toBe(409)
      expect((await again.json()).error.code).toBe('NOT_BLOCKED')

      const missing = await allowReapplyRoute(
        send('POST', '/api/admin/applications/x/allow-reapply'),
        idOf('x')
      )
      expect(missing.status).toBe(404)
    })
  })

  describe('PATCH /api/admin/plots/[id]', () => {
    it('잠그고 메모를 적는다. 빈 본문은 400, 신청 있는 구획은 409', async () => {
      await loginAsAdmin()
      const free = await plotId(site.hojeong[0])

      const res = await plotRoute(
        send('PATCH', `/api/admin/plots/${free}`, { blocked: true, notes: '배수 공사' }),
        idOf(free)
      )
      expect(res.status).toBe(200)
      expect(await res.json()).toEqual({
        plotNumber: site.hojeong[0],
        status: 'BLOCKED',
        notes: '배수 공사',
      })

      const empty = await plotRoute(send('PATCH', `/api/admin/plots/${free}`, {}), idOf(free))
      expect(empty.status).toBe(400)

      await applyAs(ctx.db, 1, site.hojeong[1], '홍길동', new Date())
      const held = await plotId(site.hojeong[1])
      const inUse = await plotRoute(
        send('PATCH', `/api/admin/plots/${held}`, { blocked: true }),
        idOf(held)
      )
      expect(inUse.status).toBe(409)
      expect((await inUse.json()).error.code).toBe('PLOT_IN_USE')
    })
  })

  describe('설정', () => {
    it('접수 켜기·끄기', async () => {
      await loginAsAdmin()
      const off = await recruitmentRoute(
        send('POST', '/api/admin/settings/recruitment', { open: false })
      )
      expect(off.status).toBe(200)
      expect(await off.json()).toEqual({ open: false })
      expect((await readSeason(ctx.db)).recruitmentSwitch).toBe(false)

      const bad = await recruitmentRoute(
        send('POST', '/api/admin/settings/recruitment', { open: 'yes' })
      )
      expect(bad.status).toBe(400)
    })

    it('접수 시작 시각, 환불 마감일, 개장일 (한국 시각)', async () => {
      await loginAsAdmin()
      const res = await seasonRoute(
        send('POST', '/api/admin/settings/season', {
          opensAt: '2027-02-01T10:00',
          refundDeadline: '2027-03-30',
          seasonOpenDate: '2027-04-03',
        })
      )
      expect(res.status).toBe(200)
      expect(await res.json()).toEqual({
        opensAt: '2027-02-01T10:00:00+09:00',
        seasonOpenDate: '2027-04-03',
        refundDeadline: '2027-03-30',
      })
      const season = await readSeason(ctx.db, new Date('2027-01-01T00:00:00+09:00'))
      expect(season.recruitment.opensAt).toBe('2027-02-01T01:00:00.000Z')
      expect(season.seasonOpenDate).toBe('2027-04-03')
      expect(season.refundDeadline).toBe('2027-03-30')

      const empty = await seasonRoute(
        send('POST', '/api/admin/settings/season', {
          opensAt: '2027-02-01T10:00',
          refundDeadline: '',
          seasonOpenDate: '',
        })
      )
      expect(await empty.json()).toMatchObject({ refundDeadline: null, seasonOpenDate: null })
      expect((await readSeason(ctx.db)).refundDeadline).toBeNull()

      for (const body of [
        { opensAt: '2월 1일', refundDeadline: '', seasonOpenDate: '' },
        { opensAt: '2027-02-01T10:00', refundDeadline: '3/31', seasonOpenDate: '' },
        { opensAt: '2027-02-01T10:00', seasonOpenDate: '' },
      ]) {
        const bad = await seasonRoute(send('POST', '/api/admin/settings/season', body))
        expect(bad.status).toBe(400)
      }
    })
  })
})
