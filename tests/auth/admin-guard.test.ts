import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { NextResponse } from 'next/server'

const h = vi.hoisted(() => ({ cookie: '' }))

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

import { requireAdmin } from '@/lib/admin-guard'
import { isAdminSession } from '@/lib/session-role'
import {
  ADMIN_SESSION_COOKIE,
  MEMBER_SESSION_COOKIE,
  sessionCookie,
} from '@/tests/helpers/session-cookie'

async function statusOf(): Promise<number> {
  const result = await requireAdmin()
  return result instanceof NextResponse ? result.status : 200
}

describe('requireAdmin', () => {
  beforeEach(() => {
    h.cookie = ''
    // Auth.js는 풀리지 않는 토큰을 만나면 오류를 찍는다. 테스트 출력에서는 가린다
    vi.spyOn(console, 'error').mockImplementation(() => {})
  })

  afterEach(() => {
    vi.restoreAllMocks()
  })

  it('쿠키가 없으면 401', async () => {
    expect(await statusOf()).toBe(401)
  })

  it('어드민 세션이면 통과하고 세션을 돌려준다', async () => {
    h.cookie = await sessionCookie(ADMIN_SESSION_COOKIE, {
      role: 'admin',
      name: '운영자',
    })
    const result = await requireAdmin()
    expect(result).not.toBeInstanceOf(NextResponse)
    expect(isAdminSession(result)).toBe(true)
  })

  it('회원 쿠키만 있으면 401 (쿠키 이름이 달라 읽지 않는다)', async () => {
    h.cookie = await sessionCookie(MEMBER_SESSION_COOKIE, {
      role: 'member',
      userId: 'user-1',
    })
    expect(await statusOf()).toBe(401)
  })

  it('회원 토큰을 어드민 쿠키 이름에 넣어도 401 (소금이 달라 풀리지 않는다)', async () => {
    h.cookie = await sessionCookie(
      ADMIN_SESSION_COOKIE,
      { role: 'member', userId: 'user-1' },
      MEMBER_SESSION_COOKIE
    )
    expect(await statusOf()).toBe(401)
  })

  it('어드민 쿠키로 풀리는 토큰이어도 역할이 admin이 아니면 401', async () => {
    h.cookie = await sessionCookie(ADMIN_SESSION_COOKIE, {
      role: 'member',
      userId: 'user-1',
    })
    expect(await statusOf()).toBe(401)

    h.cookie = await sessionCookie(ADMIN_SESSION_COOKIE, { name: '역할 없음' })
    expect(await statusOf()).toBe(401)
  })

  it('401 응답은 UNAUTHORIZED 코드를 담는다', async () => {
    const result = await requireAdmin()
    expect(result).toBeInstanceOf(NextResponse)
    const body = await (result as NextResponse).json()
    expect(body.error.code).toBe('UNAUTHORIZED')
  })
})
