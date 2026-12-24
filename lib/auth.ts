/**
 * 어드민 로그인 — Credentials + bcrypt 단일 계정.
 * 회원 로그인(lib/member-auth.ts)과 서로 불러 쓰지 않는다.
 *
 * - ID: process.env.ADMIN_ID (기본 "adminyeowol")
 * - PW: bcrypt 해시(process.env.ADMIN_PASSWORD_HASH)와 비교
 * - 주소: /api/admin/auth/*, 쿠키: Auth.js 기본 이름
 * - 세션: JWT 12시간. 토큰에 role: 'admin' 을 넣는다
 * - 보호: proxy.ts, requireAdmin(), 어드민 레이아웃이 role === 'admin' 을 확인한다
 *
 * 참고: docs/02-design/features/site-renewal-2027.design.md 3.1
 */
import NextAuth from 'next-auth'
import Credentials from 'next-auth/providers/credentials'
import bcrypt from 'bcryptjs'

const ADMIN_ID = process.env.ADMIN_ID ?? 'adminyeowol'
const ADMIN_PASSWORD_HASH = process.env.ADMIN_PASSWORD_HASH ?? ''

export const { handlers, auth, signIn, signOut } = NextAuth({
  basePath: '/api/admin/auth',
  trustHost: true,
  session: {
    strategy: 'jwt',
    maxAge: 12 * 60 * 60, // 12시간
  },
  pages: {
    signIn: '/admin/login',
  },
  providers: [
    Credentials({
      name: 'admin',
      credentials: {
        id: { label: 'ID', type: 'text' },
        password: { label: 'Password', type: 'password' },
      },
      async authorize(credentials) {
        const id = String(credentials?.id ?? '').trim()
        const password = String(credentials?.password ?? '')

        if (!id || !password) return null
        if (id !== ADMIN_ID) {
          // ID 불일치도 bcrypt 호출하여 응답 시간 노출 방지
          await bcrypt.compare(
            password,
            '$2b$12$0000000000000000000000.0000000000000000000000000000'
          )
          return null
        }
        if (!ADMIN_PASSWORD_HASH) {
          console.warn('[auth] ADMIN_PASSWORD_HASH is not set')
          return null
        }
        const ok = await bcrypt.compare(password, ADMIN_PASSWORD_HASH)
        if (!ok) return null

        return {
          id: 'admin',
          name: '운영자',
          email: `${id}@yeowolfarm.local`,
        }
      },
    }),
  ],
  callbacks: {
    async jwt({ token, user }) {
      if (user) {
        token.role = 'admin'
      }
      return token
    },
    async session({ session, token }) {
      if (token.role === 'admin') {
        session.user.role = 'admin'
      }
      return session
    },
  },
})
