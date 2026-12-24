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

import { POST as markCalledRoute } from '@/app/api/admin/callback-requests/mark-called/route'
import { PATCH as patchRoute } from '@/app/api/admin/callback-requests/[id]/route'
import { POST as registerRoute } from '@/app/api/admin/callback-requests/route'
import { POST as submitRoute } from '@/app/api/callback-requests/route'
import { auditLogs, callbackRequests } from '@/db/schema'
import {
  ADMIN_SESSION_COOKIE,
  MEMBER_SESSION_COOKIE,
  sessionCookie,
} from '@/tests/helpers/session-cookie'
import { createTestDb } from '@/tests/helpers/test-db'

type Ctx = Awaited<ReturnType<typeof createTestDb>>

const BASE = 'http://localhost:3000'

let ipSeq = 0
/** 테스트마다 다른 접속 주소. 요청 제한이 테스트끼리 섞이지 않게 한다 */
const nextIp = () => `198.51.100.${++ipSeq}`

function send(method: string, path: string, body: unknown, ip = '192.0.2.1'): Request {
  return new Request(`${BASE}${path}`, {
    method,
    headers: { 'content-type': 'application/json', 'x-forwarded-for': ip },
    body: body === undefined ? undefined : JSON.stringify(body),
  })
}

const FORM = {
  name: '홍길동',
  phone: '010-1234-5678',
  preferredTime: 'MORNING',
  category: 'APPLY',
  question: '신청은 어떻게 하나요?',
  consent: true,
}

const idOf = (id: string) => ({ params: Promise.resolve({ id }) })

describe('전화 상담 요청 API', () => {
  let ctx: Ctx

  beforeEach(async () => {
    ctx = await createTestDb()
    h.db = ctx.db
    h.cookie = ''
    vi.spyOn(console, 'error').mockImplementation(() => {})
  })

  afterEach(() => {
    vi.restoreAllMocks()
    ctx.close()
  })

  const rows = () => ctx.db.select().from(callbackRequests).all()
  const submit = (body: unknown, ip = nextIp()) =>
    submitRoute(send('POST', '/api/callback-requests', body, ip))

  describe('POST /api/callback-requests (공개)', () => {
    it('요청을 저장하고 201 { ok: true }', async () => {
      const res = await submit(FORM)

      expect(res.status).toBe(201)
      expect(await res.json()).toEqual({ ok: true })
      const [row] = await rows()
      expect(row).toMatchObject({
        name: '홍길동',
        phone: '01012345678',
        status: 'NEW',
        source: 'WEB',
      })
    })

    it('같은 번호로 다시 보내면 덧붙이고, 응답은 처음과 같다', async () => {
      await submit(FORM)
      const res = await submit({ ...FORM, question: '주차되나요?' })

      expect(res.status).toBe(201)
      expect(await res.json()).toEqual({ ok: true })
      const all = await rows()
      expect(all).toHaveLength(1)
      expect(all[0].question).toContain('주차되나요?')
    })

    it('숨긴 칸이 채워져 있으면 저장하지 않고 같은 응답을 준다', async () => {
      const res = await submit({ ...FORM, website: 'http://spam.example' })

      expect(res.status).toBe(201)
      expect(await res.json()).toEqual({ ok: true })
      expect(await rows()).toHaveLength(0)
      expect(await ctx.db.select().from(auditLogs).all()).toHaveLength(0)
    })

    it('입력이 틀리면 400과 입력란별 문장', async () => {
      const res = await submit({ ...FORM, phone: '1234', consent: false })

      expect(res.status).toBe(400)
      const body = await res.json()
      expect(body.error.code).toBe('VALIDATION_FAILED')
      expect(Object.keys(body.error.fields).sort()).toEqual(['consent', 'phone'])
      expect(await rows()).toHaveLength(0)
    })

    it('같은 접속 주소에서 한 시간에 다섯 번까지 받는다', async () => {
      const ip = nextIp()
      for (let i = 0; i < 5; i++) {
        const res = await submit({ ...FORM, phone: `0101234000${i}` }, ip)
        expect(res.status).toBe(201)
      }

      const sixth = await submit({ ...FORM, phone: '01012340009' }, ip)
      expect(sixth.status).toBe(429)
      expect((await sixth.json()).error.code).toBe('RATE_LIMITED')

      // 다른 주소는 그대로 받는다
      expect((await submit({ ...FORM, phone: '01012340009' })).status).toBe(201)
    })

    it('형식이 틀린 요청은 횟수에 세지 않는다', async () => {
      const ip = nextIp()
      for (let i = 0; i < 6; i++) {
        expect((await submit({ ...FORM, phone: 'x' }, ip)).status).toBe(400)
      }

      expect((await submit(FORM, ip)).status).toBe(201)
    })
  })

  describe('어드민 API', () => {
    async function loginAsAdmin() {
      h.cookie = await sessionCookie(ADMIN_SESSION_COOKIE, { role: 'admin' })
    }

    const calls: [string, () => Promise<Response>][] = [
      [
        '요청 직접 등록',
        () =>
          registerRoute(
            send('POST', '/api/admin/callback-requests', {
              phone: '02-123-4567',
              category: 'OTHER',
              consent: true,
            })
          ),
      ],
      [
        '답·결과',
        () =>
          patchRoute(
            send('PATCH', '/api/admin/callback-requests/c1', { status: 'DONE' }),
            idOf('c1')
          ),
      ],
      [
        '발신함으로 표시',
        () =>
          markCalledRoute(
            send('POST', '/api/admin/callback-requests/mark-called', { ids: ['c1'] })
          ),
      ],
    ]

    it.each(calls)('%s: 쿠키가 없으면 401', async (_name, call) => {
      const res = await call()
      expect(res.status).toBe(401)
      expect((await res.json()).error.code).toBe('UNAUTHORIZED')
    })

    it.each(calls)('%s: 회원 쿠키로는 401', async (_name, call) => {
      h.cookie = await sessionCookie(MEMBER_SESSION_COOKIE, {
        role: 'member',
        userId: 'user-1',
      })
      expect((await call()).status).toBe(401)
      expect(await rows()).toHaveLength(0)
    })

    it('번호만 받아 직접 등록한다', async () => {
      await loginAsAdmin()

      const res = await registerRoute(
        send('POST', '/api/admin/callback-requests', {
          phone: '02-123-4567',
          category: 'OTHER',
          consent: true,
        })
      )

      expect(res.status).toBe(201)
      const body = await res.json()
      expect(body).toEqual({ id: expect.any(String), appended: false })
      const [row] = await rows()
      expect(row).toMatchObject({
        id: body.id,
        name: '',
        phone: '021234567',
        source: 'ADMIN',
        status: 'NEW',
      })
    })

    it('직접 등록도 알렸다는 확인이 없으면 400', async () => {
      await loginAsAdmin()

      const res = await registerRoute(
        send('POST', '/api/admin/callback-requests', { phone: '010-1234-5678', category: 'APPLY' })
      )

      expect(res.status).toBe(400)
      expect((await res.json()).error.fields.consent).toBeDefined()
    })

    it('답과 다음에도 쓰기, 결과를 저장한다', async () => {
      await submit(FORM)
      const [row] = await rows()
      await loginAsAdmin()

      const answered = await patchRoute(
        send('PATCH', `/api/admin/callback-requests/${row.id}`, {
          adminAnswer: '네, 됩니다.',
          reuseAnswer: true,
        }),
        idOf(row.id)
      )
      const done = await patchRoute(
        send('PATCH', `/api/admin/callback-requests/${row.id}`, { status: 'DONE' }),
        idOf(row.id)
      )

      expect(answered.status).toBe(200)
      expect(await answered.json()).toEqual({
        id: row.id,
        status: 'NEW',
        adminAnswer: '네, 됩니다.',
        reuseAnswer: true,
      })
      expect((await done.json()).status).toBe('DONE')
      const [after] = await ctx.db
        .select()
        .from(callbackRequests)
        .where(eq(callbackRequests.id, row.id))
        .all()
      expect(after).toMatchObject({ status: 'DONE', adminAnswer: '네, 됩니다.', reuseAnswer: true })
    })

    it('없는 요청이면 404, 바꿀 내용이 없으면 400, 답 없이 다음에도 쓰기면 400', async () => {
      await submit(FORM)
      const [row] = await rows()
      await loginAsAdmin()

      const missing = await patchRoute(
        send('PATCH', '/api/admin/callback-requests/none', { status: 'DONE' }),
        idOf('none')
      )
      expect(missing.status).toBe(404)

      const empty = await patchRoute(
        send('PATCH', `/api/admin/callback-requests/${row.id}`, {}),
        idOf(row.id)
      )
      expect(empty.status).toBe(400)

      const reuse = await patchRoute(
        send('PATCH', `/api/admin/callback-requests/${row.id}`, { reuseAnswer: true }),
        idOf(row.id)
      )
      expect(reuse.status).toBe(400)
      expect((await reuse.json()).error.message).toBe('답을 적어야 다음에도 쓸 수 있습니다.')
    })

    it('복사한 요청을 발신함으로 표시한다', async () => {
      await submit(FORM)
      const [row] = await rows()
      await loginAsAdmin()

      const res = await markCalledRoute(
        send('POST', '/api/admin/callback-requests/mark-called', { ids: [row.id, 'none'] })
      )

      expect(res.status).toBe(200)
      expect(await res.json()).toEqual({ marked: 1, skipped: 1 })
      expect((await rows())[0].attemptCount).toBe(1)

      const bad = await markCalledRoute(
        send('POST', '/api/admin/callback-requests/mark-called', { ids: [] })
      )
      expect(bad.status).toBe(400)
    })
  })
})
