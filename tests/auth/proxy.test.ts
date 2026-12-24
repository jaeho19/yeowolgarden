import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { NextRequest } from 'next/server'
import { unstable_doesMiddlewareMatch } from 'next/experimental/testing/server'

import proxy, { config } from '@/proxy'
import {
  ADMIN_SESSION_COOKIE,
  MEMBER_SESSION_COOKIE,
  sessionCookie,
} from '@/tests/helpers/session-cookie'

const run = proxy as unknown as (
  req: NextRequest,
  event: unknown
) => Promise<Response>

function call(path: string, cookie?: string): Promise<Response> {
  const req = new NextRequest(`http://localhost:3000${path}`, {
    headers: cookie ? { cookie } : {},
  })
  return run(req, {})
}

/** proxy가 요청을 그대로 통과시켰는가 */
function passed(res: Response): boolean {
  return res.headers.has('x-middleware-next')
}

describe('proxy matcher', () => {
  it('어드민 화면과 어드민 API에서 돈다', () => {
    for (const url of [
      '/admin',
      '/admin/login',
      '/admin/plots',
      '/api/admin',
      '/api/admin/announcements',
      '/api/admin/settings/recruitment',
    ]) {
      expect(unstable_doesMiddlewareMatch({ config, url }), url).toBe(true)
    }
  })

  it('두 Auth.js 경로와 공개 화면에서는 돌지 않는다', () => {
    for (const url of [
      '/api/admin/auth/csrf',
      '/api/admin/auth/callback/credentials',
      '/api/auth/session',
      '/api/auth/callback/kakao',
      '/login',
      '/my',
      '/',
    ]) {
      expect(unstable_doesMiddlewareMatch({ config, url }), url).toBe(false)
    }
  })
})

describe('proxy', () => {
  beforeEach(() => {
    vi.spyOn(console, 'error').mockImplementation(() => {})
  })

  afterEach(() => {
    vi.restoreAllMocks()
  })

  it('세션이 없으면 API는 401, 화면은 로그인으로 보낸다', async () => {
    const api = await call('/api/admin/announcements')
    expect(api.status).toBe(401)
    expect((await api.json()).error.code).toBe('UNAUTHORIZED')

    const page = await call('/admin/plots?tab=1')
    expect(page.status).toBe(307)
    expect(page.headers.get('location')).toBe(
      'http://localhost:3000/admin/login?callbackUrl=%2Fadmin%2Fplots%3Ftab%3D1'
    )
  })

  it('로그인 화면은 세션 없이 열린다', async () => {
    expect(passed(await call('/admin/login'))).toBe(true)
  })

  it('어드민 세션이면 통과한다', async () => {
    const cookie = await sessionCookie(ADMIN_SESSION_COOKIE, { role: 'admin' })
    expect(passed(await call('/api/admin/announcements', cookie))).toBe(true)
    expect(passed(await call('/admin/plots', cookie))).toBe(true)
  })

  it('회원 쿠키로는 어드민 API가 401, 어드민 화면은 로그인으로 간다', async () => {
    const cookie = await sessionCookie(MEMBER_SESSION_COOKIE, {
      role: 'member',
      userId: 'user-1',
    })
    expect((await call('/api/admin/announcements', cookie)).status).toBe(401)
    expect((await call('/admin', cookie)).status).toBe(307)
  })

  it('회원 토큰을 어드민 쿠키 이름에 넣어도 401', async () => {
    const cookie = await sessionCookie(
      ADMIN_SESSION_COOKIE,
      { role: 'member', userId: 'user-1' },
      MEMBER_SESSION_COOKIE
    )
    expect((await call('/api/admin/announcements', cookie)).status).toBe(401)
  })

  it('어드민 쿠키로 풀리는 토큰이어도 역할이 admin이 아니면 401', async () => {
    const cookie = await sessionCookie(ADMIN_SESSION_COOKIE, {
      role: 'member',
      userId: 'user-1',
    })
    expect((await call('/api/admin/announcements', cookie)).status).toBe(401)
    expect((await call('/admin', cookie)).status).toBe(307)
  })
})
