import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { eq } from 'drizzle-orm'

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

import { POST as applyRoute } from '@/app/api/applications/route'
import { POST as cancelRoute } from '@/app/api/my/application/cancel/route'
import { POST as depositorRoute } from '@/app/api/my/application/depositor/route'
import { GET as statusRoute } from '@/app/api/plots/status/route'
import { applications, plots, settings, users } from '@/db/schema'
import type { AppDb } from '@/db/types'
import { seedPlots, seedSettings } from '@/lib/plot-seed'
import {
  ADMIN_SESSION_COOKIE,
  MEMBER_SESSION_COOKIE,
  sessionCookie,
} from '@/tests/helpers/session-cookie'
import { createTestDb } from '@/tests/helpers/test-db'

type Ctx = Awaited<ReturnType<typeof createTestDb>>

// 요청 제한(회원당 1분에 10번)이 테스트끼리 섞이지 않게 테스트마다 다른 회원을 쓴다
let seq = 0

function post(path: string, body?: unknown): Request {
  return new Request(`http://localhost:3000${path}`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: body === undefined ? undefined : JSON.stringify(body),
  })
}

const APPLY = {
  plotNumber: 27,
  name: '홍길동',
  phone: '010-1234-5678',
  termsAgreed: true,
  privacyAgreed: true,
}

describe('회원 API', () => {
  let ctx: Ctx
  let db: AppDb
  let me: string
  let other: string

  async function loginAs(userId: string) {
    h.cookie = await sessionCookie(MEMBER_SESSION_COOKIE, { role: 'member', userId })
  }

  beforeEach(async () => {
    ctx = await createTestDb()
    db = ctx.db
    h.db = ctx.db
    h.cookie = ''
    seq += 1
    me = `me-${seq}`
    other = `other-${seq}`
    await seedPlots(db)
    await seedSettings(db)
    await db
      .update(settings)
      .set({ value: 'true' })
      .where(eq(settings.key, 'RECRUITMENT_OPEN'))
    // 접수 시작 시각을 지난 때로 둔다
    await db
      .update(settings)
      .set({ value: '2020-01-01T00:00:00+09:00' })
      .where(eq(settings.key, 'RECRUITMENT_OPENS_AT'))
    await db.insert(users).values([
      { id: me, provider: 'kakao', providerAccountId: `k-${seq}` },
      { id: other, provider: 'google', providerAccountId: `g-${seq}` },
    ])
    vi.spyOn(console, 'error').mockImplementation(() => {})
  })

  afterEach(() => {
    vi.restoreAllMocks()
    ctx.close()
  })

  const statusOf = async (plotNumber: number) =>
    (
      await db.select().from(plots).where(eq(plots.plotNumber, plotNumber)).get()
    )?.status
  const appsOf = (userId: string) =>
    db.select().from(applications).where(eq(applications.userId, userId)).all()

  describe('로그인하지 않으면 401', () => {
    const calls: [string, () => Promise<Response>][] = [
      ['임시 확보', () => applyRoute(post('/api/applications', APPLY))],
      ['취소', () => cancelRoute()],
      [
        '실제 입금자명',
        () =>
          depositorRoute(
            post('/api/my/application/depositor', { altDepositorName: '김영희' })
          ),
      ],
    ]

    it.each(calls)('%s: 쿠키가 없으면 401', async (_name, call) => {
      const res = await call()
      expect(res.status).toBe(401)
      expect((await res.json()).error.code).toBe('UNAUTHORIZED')
    })

    it.each(calls)('%s: 어드민 쿠키로도 401', async (_name, call) => {
      h.cookie = await sessionCookie(ADMIN_SESSION_COOKIE, { role: 'admin' })
      expect((await call()).status).toBe(401)
    })

    it('계정이 지워진 회원의 토큰으로도 401', async () => {
      await loginAs('gone')
      const res = await applyRoute(post('/api/applications', APPLY))
      expect(res.status).toBe(401)
      expect(await statusOf(27)).toBe('AVAILABLE')
    })
  })

  describe('POST /api/applications', () => {
    it('신청하면 201과 구획 번호, 입금 기한을 준다', async () => {
      await loginAs(me)

      const res = await applyRoute(post('/api/applications', APPLY))

      expect(res.status).toBe(201)
      const body = await res.json()
      expect(body.plotNumber).toBe(27)
      expect(new Date(body.paymentDueAt).getTime()).toBeGreaterThan(Date.now())
      // 응답에는 이름과 번호를 되돌려 주지 않는다
      expect(Object.keys(body).sort()).toEqual(['paymentDueAt', 'plotNumber'])

      expect(await statusOf(27)).toBe('HELD')
      const [app] = await appsOf(me)
      expect(app.applicantPhone).toBe('01012345678')
      expect(app.depositorName).toBe('홍길동27')
    })

    it('입력이 틀리면 400과 입력란별 문장을 준다', async () => {
      await loginAs(me)

      const res = await applyRoute(
        post('/api/applications', { ...APPLY, name: '홍', termsAgreed: false })
      )

      expect(res.status).toBe(400)
      const body = await res.json()
      expect(body.error.code).toBe('VALIDATION_FAILED')
      expect(body.error.fields).toEqual({
        name: '이름을 두 글자 이상 적어 주세요.',
        termsAgreed: '이용약관에 동의해 주세요.',
      })
      expect(await statusOf(27)).toBe('AVAILABLE')
    })

    it('JSON이 아닌 본문은 400', async () => {
      await loginAs(me)
      const res = await applyRoute(
        new Request('http://localhost:3000/api/applications', {
          method: 'POST',
          body: '이름=홍길동',
        })
      )
      expect(res.status).toBe(400)
    })

    it('이미 잡힌 구획이면 409와 가까운 빈 구획 3개를 준다', async () => {
      await loginAs(other)
      await applyRoute(post('/api/applications', { ...APPLY, phone: '010-9999-0000' }))

      await loginAs(me)
      const res = await applyRoute(post('/api/applications', APPLY))

      expect(res.status).toBe(409)
      const body = await res.json()
      expect(body.error.code).toBe('PLOT_TAKEN')
      expect(body.error.message).toBe('방금 다른 분이 먼저 신청했습니다.')
      expect(body.error.nearby).toHaveLength(3)
      expect(body.error.nearby).not.toContain(27)
      for (const n of body.error.nearby) expect(await statusOf(n)).toBe('AVAILABLE')
    })

    it('이미 신청한 회원은 409 ALREADY_APPLIED', async () => {
      await loginAs(me)
      await applyRoute(post('/api/applications', APPLY))

      const res = await applyRoute(post('/api/applications', { ...APPLY, plotNumber: 28 }))

      expect(res.status).toBe(409)
      expect((await res.json()).error.code).toBe('ALREADY_APPLIED')
      expect(await statusOf(28)).toBe('AVAILABLE')
    })

    it('다른 회원이 쓴 번호면 409 PHONE_ALREADY_USED', async () => {
      await loginAs(other)
      await applyRoute(post('/api/applications', APPLY))

      await loginAs(me)
      const res = await applyRoute(post('/api/applications', { ...APPLY, plotNumber: 28 }))

      expect(res.status).toBe(409)
      expect((await res.json()).error.code).toBe('PHONE_ALREADY_USED')
    })

    it('접수가 꺼져 있으면 403', async () => {
      await db
        .update(settings)
        .set({ value: 'false' })
        .where(eq(settings.key, 'RECRUITMENT_OPEN'))
      await loginAs(me)

      const res = await applyRoute(post('/api/applications', APPLY))

      expect(res.status).toBe(403)
      expect((await res.json()).error.code).toBe('RECRUITMENT_CLOSED')
    })

    it('한 회원이 1분에 10번을 넘게 부르면 429', async () => {
      await loginAs(me)
      const bad = { ...APPLY, name: '홍' }

      for (let i = 0; i < 10; i++) {
        expect((await applyRoute(post('/api/applications', bad))).status).toBe(400)
      }
      const res = await applyRoute(post('/api/applications', bad))

      expect(res.status).toBe(429)
      expect((await res.json()).error.code).toBe('RATE_LIMITED')
    })
  })

  describe('POST /api/my/application/cancel', () => {
    it('내 신청을 취소하면 구획이 풀린다', async () => {
      await loginAs(me)
      await applyRoute(post('/api/applications', APPLY))

      const res = await cancelRoute()

      expect(res.status).toBe(200)
      expect(await res.json()).toEqual({ plotNumber: 27 })
      expect(await statusOf(27)).toBe('AVAILABLE')
      expect((await appsOf(me))[0].status).toBe('CANCELLED')
    })

    it('남의 신청은 취소할 수 없다', async () => {
      await loginAs(other)
      await applyRoute(post('/api/applications', APPLY))

      await loginAs(me)
      const res = await cancelRoute()

      expect(res.status).toBe(404)
      expect((await res.json()).error.code).toBe('NO_APPLICATION')
      expect(await statusOf(27)).toBe('HELD')
      expect((await appsOf(other))[0].status).toBe('PENDING_PAYMENT')
    })
  })

  describe('POST /api/my/application/depositor', () => {
    const call = (altDepositorName: unknown) =>
      depositorRoute(post('/api/my/application/depositor', { altDepositorName }))

    it('실제 입금자명을 적고 지운다', async () => {
      await loginAs(me)
      await applyRoute(post('/api/applications', APPLY))

      const saved = await call(' 김영희 ')
      expect(saved.status).toBe(200)
      expect(await saved.json()).toEqual({ altDepositorName: '김영희' })
      expect((await appsOf(me))[0].altDepositorName).toBe('김영희')

      const cleared = await call('')
      expect(await cleared.json()).toEqual({ altDepositorName: null })
      expect((await appsOf(me))[0].altDepositorName).toBeNull()
    })

    it('남의 신청에는 닿지 않는다', async () => {
      await loginAs(other)
      await applyRoute(post('/api/applications', APPLY))

      await loginAs(me)
      const res = await call('김영희')

      expect(res.status).toBe(404)
      expect((await appsOf(other))[0].altDepositorName).toBeNull()
    })

    it('입력이 틀리면 400', async () => {
      await loginAs(me)
      await applyRoute(post('/api/applications', APPLY))

      expect((await call('<script>')).status).toBe(400)
      expect((await call(123)).status).toBe(400)
    })
  })

  describe('GET /api/plots/status', () => {
    it('로그인 없이 번호와 상태 글자만 준다', async () => {
      await loginAs(me)
      await applyRoute(post('/api/applications', APPLY))
      h.cookie = ''

      const res = await statusRoute()

      expect(res.status).toBe(200)
      expect(res.headers.get('cache-control')).toBe('no-store')
      const text = await res.text()
      const body = JSON.parse(text)
      expect(Object.keys(body).sort()).toEqual(['open', 'opensAt', 'plots'])
      expect(body.open).toBe(true)
      expect(body.plots).toHaveLength(125)
      expect(body.plots[26]).toEqual({ n: 27, s: 'H' })
      // 이름·전화·회원 ID가 새지 않는다
      expect(text).not.toContain('홍길동')
      expect(text).not.toContain('01012345678')
      expect(text).not.toContain(me)
    })
  })
})
