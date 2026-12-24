import type { DefaultSession } from 'next-auth'

/**
 * 세션에 역할을 싣는다. 어드민 세션은 role: 'admin',
 * 회원 세션은 role: 'member' 와 userId 를 갖는다.
 */
declare module 'next-auth' {
  interface Session {
    user: {
      role?: 'admin' | 'member'
      userId?: string
    } & DefaultSession['user']
  }
}
