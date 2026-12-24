/**
 * 회원 로그인 — 카카오·구글. 어드민용 lib/auth.ts 와 서로 불러 쓰지 않는다.
 *
 * - 주소: /api/auth/*  (어드민은 /api/admin/auth/*)
 * - 쿠키: yeowol.member-*  (어드민은 Auth.js 기본 이름). 세션 쿠키 이름이 토큰
 *   암호화의 소금이라, 한쪽 토큰을 다른 쪽 쿠키에 넣어도 풀리지 않는다
 * - 토큰에는 role: 'member' 와 userId 만 넣는다. 이름·이메일·사진은 받지 않는다
 * - 세션: JWT 30일. 입금 다음 날 다시 들어와 확인하는 흐름이라 길게 둔다
 * - DB 어댑터는 쓰지 않는다. 계정은 lib/members.ts 가 users 에 넣는다
 *
 * 참고: docs/02-design/features/site-renewal-2027.design.md 3.1, 5장
 */
import NextAuth from 'next-auth'
import Google from 'next-auth/providers/google'
import Kakao from 'next-auth/providers/kakao'

import { db } from '@/lib/db'
import { memberTokenFor } from '@/lib/members'

const SECURE = (
  process.env.AUTH_URL ??
  process.env.NEXTAUTH_URL ??
  ''
).startsWith('https://')
const PREFIX = SECURE ? '__Secure-' : ''
const COOKIE = {
  httpOnly: true,
  sameSite: 'lax',
  path: '/',
  secure: SECURE,
} as const
const SHORT_LIVED = { ...COOKIE, maxAge: 15 * 60 }

export const MEMBER_SESSION_COOKIE = `${PREFIX}yeowol.member-session`

export const { handlers, auth, signIn, signOut } = NextAuth({
  basePath: '/api/auth',
  trustHost: true,
  useSecureCookies: SECURE,
  session: {
    strategy: 'jwt',
    maxAge: 30 * 24 * 60 * 60, // 30일
  },
  pages: {
    signIn: '/login',
    error: '/login',
  },
  cookies: {
    sessionToken: { name: MEMBER_SESSION_COOKIE, options: COOKIE },
    callbackUrl: {
      name: `${PREFIX}yeowol.member-callback-url`,
      options: COOKIE,
    },
    // __Host- 접두사는 Secure 쿠키에만 붙일 수 있다
    csrfToken: {
      name: `${SECURE ? '__Host-' : ''}yeowol.member-csrf-token`,
      options: COOKIE,
    },
    pkceCodeVerifier: {
      name: `${PREFIX}yeowol.member-pkce`,
      options: SHORT_LIVED,
    },
    state: { name: `${PREFIX}yeowol.member-state`, options: SHORT_LIVED },
    nonce: { name: `${PREFIX}yeowol.member-nonce`, options: COOKIE },
  },
  providers: [
    // 카카오: 동의 항목을 하나도 켜지 않았다. 회원번호만 넘어온다
    Kakao({
      clientId: process.env.AUTH_KAKAO_ID,
      clientSecret: process.env.AUTH_KAKAO_SECRET,
    }),
    // 구글: openid 범위만 요청한다. 이름·이메일을 받지 않는다
    Google({
      clientId: process.env.AUTH_GOOGLE_ID,
      clientSecret: process.env.AUTH_GOOGLE_SECRET,
      authorization: { params: { scope: 'openid' } },
    }),
  ],
  callbacks: {
    async jwt({ token, account }) {
      // account 는 로그인 직후 한 번만 온다. 그 뒤로는 토큰을 그대로 쓴다
      if (!account) return token
      return memberTokenFor(db, account)
    },
    session({ session, token }) {
      // 토큰의 역할이 member 일 때만 회원 세션을 내보낸다
      const userId =
        token.role === 'member' && typeof token.userId === 'string'
          ? token.userId
          : null
      return {
        expires: session.expires,
        user: userId ? { role: 'member' as const, userId } : {},
      }
    },
  },
})
