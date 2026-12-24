import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { NextResponse } from 'next/server'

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

import { users } from '@/db/schema'
import { requireAdmin } from '@/lib/admin-guard'
import {
  MEMBER_SESSION_COOKIE as LIB_MEMBER_COOKIE,
  auth as memberAuth,
} from '@/lib/member-auth'
import { getMember } from '@/lib/member-guard'
import {
  ADMIN_SESSION_COOKIE,
  MEMBER_SESSION_COOKIE,
  sessionCookie,
} from '@/tests/helpers/session-cookie'
import { createTestDb } from '@/tests/helpers/test-db'

type Ctx = Awaited<ReturnType<typeof createTestDb>>

describe('회원 세션', () => {
  let ctx: Ctx

  beforeEach(async () => {
    ctx = await createTestDb()
    h.db = ctx.db
    h.cookie = ''
    await ctx.db
      .insert(users)
      .values({ id: 'user-1', provider: 'kakao', providerAccountId: 'k-1' })
    vi.spyOn(console, 'error').mockImplementation(() => {})
  })

  afterEach(() => {
    vi.restoreAllMocks()
    ctx.close()
  })

  it('쿠키 이름은 yeowol.member-session 이고 어드민 쿠키와 다르다', () => {
    expect(LIB_MEMBER_COOKIE).toBe('yeowol.member-session')
    expect(LIB_MEMBER_COOKIE).toBe(MEMBER_SESSION_COOKIE)
    expect(LIB_MEMBER_COOKIE).not.toBe(ADMIN_SESSION_COOKIE)
  })

  it('세션에는 역할과 회원 ID만 나온다', async () => {
    h.cookie = await sessionCookie(MEMBER_SESSION_COOKIE, {
      role: 'member',
      userId: 'user-1',
      name: '홍길동',
      email: 'hong@example.com',
      picture: 'https://example.com/p.png',
    })

    const session = await memberAuth()

    expect(Object.keys(session ?? {}).sort()).toEqual(['expires', 'user'])
    expect(session?.user).toStrictEqual({ role: 'member', userId: 'user-1' })
  })

  it('DB에 있는 회원이면 회원 ID를 돌려준다', async () => {
    h.cookie = await sessionCookie(MEMBER_SESSION_COOKIE, {
      role: 'member',
      userId: 'user-1',
    })
    expect(await getMember()).toEqual({ userId: 'user-1' })
  })

  it('쿠키가 없으면 회원이 아니다', async () => {
    expect(await getMember()).toBeNull()
  })

  it('계정이 지워진 회원의 토큰은 통하지 않는다', async () => {
    h.cookie = await sessionCookie(MEMBER_SESSION_COOKIE, {
      role: 'member',
      userId: 'user-gone',
    })
    expect(await getMember()).toBeNull()
  })

  it('어드민 쿠키만 있으면 회원이 아니다', async () => {
    h.cookie = await sessionCookie(ADMIN_SESSION_COOKIE, { role: 'admin' })
    expect(await getMember()).toBeNull()
  })

  it('어드민 토큰을 회원 쿠키 이름에 넣어도 회원이 아니다', async () => {
    h.cookie = await sessionCookie(
      MEMBER_SESSION_COOKIE,
      { role: 'admin', userId: 'user-1' },
      ADMIN_SESSION_COOKIE
    )
    expect(await getMember()).toBeNull()
  })

  it('회원 쿠키로 풀리는 토큰이어도 역할이 member가 아니면 회원이 아니다', async () => {
    h.cookie = await sessionCookie(MEMBER_SESSION_COOKIE, {
      role: 'admin',
      userId: 'user-1',
    })
    expect(await getMember()).toBeNull()
  })

  it('두 쿠키가 함께 있으면 각자 자기 쿠키만 읽는다', async () => {
    const admin = await sessionCookie(ADMIN_SESSION_COOKIE, { role: 'admin' })
    const member = await sessionCookie(MEMBER_SESSION_COOKIE, {
      role: 'member',
      userId: 'user-1',
    })

    h.cookie = `${admin}; ${member}`
    expect(await requireAdmin()).not.toBeInstanceOf(NextResponse)
    expect(await getMember()).toEqual({ userId: 'user-1' })

    h.cookie = member
    expect(await requireAdmin()).toBeInstanceOf(NextResponse)

    h.cookie = admin
    expect(await getMember()).toBeNull()
  })
})
