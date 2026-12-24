# 개편 2단계: 회원 로그인과 어드민 가드 보강 Implementation Plan

> **상태: 완료 (2026-12-07).** 테스트 66개 통과, 타입 검사·린트·빌드 통과. 카카오와 구글로 실제 로그인해 `/my`까지 가는 것을 확인했다. 커밋하지 않았다. 작업 브랜치는 로컬의 `feat/site-renewal-2027`.

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** 카카오·구글로 로그인하면 `users`에 계정이 생기고 회원 세션이 만들어진다. 회원 세션으로는 어드민 화면과 어드민 API에 들어가지 못한다.

**Architecture:** Auth.js 인스턴스를 둘로 둔다. 어드민은 지금의 `lib/auth.ts`(`/api/admin/auth`, Auth.js 기본 쿠키)를 그대로 쓰고, 회원용 `lib/member-auth.ts`를 `/api/auth`에 새로 둔다. 회원 쿠키는 이름을 `yeowol.member-*`로 따로 준다. Auth.js는 세션 쿠키 이름을 토큰 암호화의 소금으로 쓰므로, 한쪽 토큰을 다른 쪽 쿠키에 넣어도 풀리지 않는다. 그 위에 `role === 'admin'` 검사를 `proxy.ts`, `requireAdmin()`, 어드민 레이아웃 세 곳에 둔다. 로그인·로그아웃은 두 인스턴스 모두 서버 액션에서 자기 인스턴스의 `signIn`·`signOut`을 부른다. 브라우저용 `next-auth/react`는 쓰지 않는다.

**Tech Stack:** Next.js 16.2 (App Router, `proxy.ts`), next-auth 5.0.0-beta.31 (@auth/core 0.41.2), Drizzle ORM + libSQL, Vitest 4.

**설계서:** [site-renewal-2027.design.md](../../02-design/features/site-renewal-2027.design.md) 3.1(로그인을 어떻게 나누나), 5장(로그인), 12장(보안), 13장(권한 테스트)

## Global Constraints

- 커밋·푸시·PR·배포를 하지 않는다. 운영자가 "배포하자"고 할 때까지 작업 폴더에만 둔다. 각 작업의 마지막 단계는 커밋이 아니라 확인 명령이다.
- 이 저장소는 GitHub 공개 저장소다. 비밀번호·키 값을 코드, 문서, 테스트에 적지 않는다. 키는 `.env.local`에서 읽는다. 테스트의 세션 암호화 값은 실행할 때마다 새로 만든다.
- 페이지·라우트 코드를 고치기 전에 `node_modules/next/dist/docs/`의 해당 문서를 읽는다(AGENTS.md). 이번에 읽은 문서: `03-file-conventions/proxy.md`, `01-getting-started/07-mutating-data.md`, `03-file-conventions/page.md`, `04-functions/redirect.md`, `04-functions/headers.md`.
- 어드민 인스턴스(`lib/auth.ts`)와 회원 인스턴스(`lib/member-auth.ts`)는 서로 불러 쓰지 않는다.
- 회원 세션: JWT, 30일. 쿠키 이름 `yeowol.member-session`(https에서는 `__Secure-` 접두사). 토큰에는 `role: 'member'`와 `userId`만 넣는다.
- 어드민 세션: JWT, 12시간. 쿠키 이름은 Auth.js 기본값(`authjs.session-token`) 그대로. 토큰의 `role`은 `'admin'`.
- 카카오는 동의 항목을 켜지 않는다. 구글은 범위를 `openid`만 요청한다. Auth.js의 DB 어댑터는 쓰지 않는다. `users`에는 로그인 수단과 그쪽 회원 번호만 저장한다.
- 환경변수: `AUTH_KAKAO_ID`, `AUTH_KAKAO_SECRET`, `AUTH_GOOGLE_ID`, `AUTH_GOOGLE_SECRET`, `NEXTAUTH_SECRET`(두 인스턴스가 함께 쓴다), `NEXTAUTH_URL`.
- Redirect URI: `/api/auth/callback/kakao`, `/api/auth/callback/google` (`http://localhost:3000`, `https://yeowolfarm.netlify.app`에 등록되어 있다).
- DB를 바꾸는 코드는 `db: AppDb`를 인자로 받는 함수로 쓰고 `tests/helpers/test-db.ts`로 테스트한다.
- import 순서와 이름 규칙은 CLAUDE.md의 코딩 컨벤션을 따른다. 사용자에게 보이는 문구는 한국어다.

## 계획을 쓰기 전에 확인한 것 (2026-12-07)

| 확인한 것 | 결과 | 계획에 반영 |
|---|---|---|
| 어드민 로그인 폼이 부르는 주소 | 브라우저에서 `signIn('credentials')`가 `/api/auth/providers`를 부르고 404를 받아 `/api/auth/error`로 간다. 자격 증명을 보내기 전에 멈춘다. **로컬과 실제 사이트(yeowolfarm.netlify.app) 둘 다 그렇다.** `next-auth/react`는 브라우저에서 기본 주소를 `/api/auth`로 잡는데, 어드민 인스턴스는 `/api/admin/auth`에 있기 때문이다 | 작업 3. 회원 인스턴스를 `/api/auth`에 올리면 어드민 폼이 회원 로그인 화면으로 넘어가게 되므로, 어드민 로그인·로그아웃을 서버 액션으로 바꾼다 |
| `/api/admin/auth/csrf`의 쿠키 | `proxy.ts`가 이 주소까지 `auth()`로 감싸서 `authjs.csrf-token`이 두 번 실린다 | 작업 2. matcher에서 `/api/admin/auth/*`를 뺀다 |
| Vitest에서 Auth.js를 불러올 수 있나 | 그대로는 `next/server`를 찾지 못한다. `server.deps.inline: ['next-auth']`와 전역 `AsyncLocalStorage`를 주면 실제 인스턴스의 `auth()`와 `proxy.ts`가 테스트에서 돈다 | 작업 1 |
| 토큰이 다른 인스턴스에서 풀리나 | 풀리지 않는다. 암호화 키가 쿠키 이름(소금)에서 나온다. 회원 쿠키 이름으로 만든 토큰을 어드민 쿠키에 넣으면 `no matching decryption secret`이 난다 | 작업 2, 5의 테스트로 고정 |
| `proxy.ts` matcher 시험 도구 | Next.js 문서에는 `unstable_doesProxyMatch`로 나오지만 16.2.6이 내보내는 이름은 `unstable_doesMiddlewareMatch`다 | 작업 2 |
| 세션 타입 넓히기 | `declare module 'next-auth'`의 `Session` 확장은 먹는다. `next-auth/jwt`의 `JWT` 확장은 먹지 않는다(`token.userId`가 `unknown`으로 남는다) | 작업 2. `Session`만 넓히고 토큰 값은 코드에서 좁힌다 |
| 포트 3000의 개발 서버 | 오전에 띄운 서버가 로그인 주소에서 500을 냈다. 끄고 새로 띄웠다 | — |

## 파일 구조

| 파일 | 역할 | 작업 |
|---|---|---|
| `vitest.config.ts` | `setupFiles`, `next-auth` 묶기 추가 | 1 |
| `tests/helpers/setup-env.ts` | 테스트용 환경값 (세션 암호화 값, 메모리 DB, AsyncLocalStorage) | 1 |
| `tests/helpers/session-cookie.ts` | 테스트용 세션 쿠키 만들기 | 1 |
| `lib/session-role.ts` | 세션의 역할 판별 (`isAdminSession`, `memberUserIdOf`). 다른 모듈을 불러오지 않는다 | 1 |
| `tests/unit/session-role.test.ts` | | 1 |
| `types/next-auth.d.ts` | `Session.user`에 `role`, `userId` | 2 |
| `lib/auth.ts` | 어드민 인스턴스. `authorized` 콜백 삭제, 세션 콜백 정리 | 2 |
| `lib/admin-guard.ts` | `requireAdmin()`이 역할을 확인 | 2 |
| `proxy.ts` | 역할 확인, matcher에서 `/api/admin/auth/*` 제외 | 2 |
| `app/admin/(panel)/layout.tsx` | 레이아웃에서 한 번 더 확인 | 2 |
| `tests/auth/admin-guard.test.ts`, `tests/auth/proxy.test.ts` | 권한 테스트 | 2 |
| `lib/safe-next.ts` | 로그인 뒤 돌아갈 경로 고르기 | 3 |
| `tests/unit/safe-next.test.ts` | | 3 |
| `app/admin/actions.ts` | 어드민 로그인·로그아웃 서버 액션 | 3 |
| `components/admin/AdminLoginForm.tsx`, `app/admin/login/page.tsx`, `components/admin/AdminSidebar.tsx`, `components/admin/AdminMobileNav.tsx` | 서버 액션을 쓰도록 수정 | 3 |
| `lib/members.ts` | 회원 계정 넣기 (`upsertMemberUser`, `memberTokenFor`) | 4 |
| `tests/db/members.test.ts` | | 4 |
| `lib/member-auth.ts` | 회원 인스턴스 | 5 |
| `app/api/auth/[...nextauth]/route.ts` | 회원 로그인 경로 | 5 |
| `lib/member-guard.ts` | `getMember()` | 5 |
| `tests/auth/member-session.test.ts` | 회원 세션, 두 인스턴스 분리 테스트 | 5 |
| `lib/in-app-browser.ts` | 카카오톡 안 브라우저 판별 | 6 |
| `tests/unit/in-app-browser.test.ts` | | 6 |
| `app/(public)/login/actions.ts`, `app/(public)/login/page.tsx`, `components/public/SocialLoginButton.tsx` | 로그인 화면 | 6 |
| `app/(public)/my/page.tsx` | 내 텃밭 (임시: 로그인 확인과 로그아웃만) | 6 |

---

### Task 1: 테스트 환경과 역할 판별

**Files:**
- Modify: `vitest.config.ts`
- Create: `tests/helpers/setup-env.ts`, `tests/helpers/session-cookie.ts`, `lib/session-role.ts`, `tests/unit/session-role.test.ts`

**Interfaces:**
- Produces: `isAdminSession(session: unknown): boolean`, `memberUserIdOf(session: unknown): string | null` (`lib/session-role.ts`). `ADMIN_SESSION_COOKIE`, `MEMBER_SESSION_COOKIE`, `sessionCookie(cookieName: string, payload: Record<string, unknown>, salt?: string): Promise<string>` (`tests/helpers/session-cookie.ts`).

- [x] **Step 1: 테스트 설정**

`vitest.config.ts` (전체 교체):

```ts
import { fileURLToPath } from 'node:url'
import { defineConfig } from 'vitest/config'

export default defineConfig({
  resolve: {
    alias: { '@': fileURLToPath(new URL('.', import.meta.url)) },
  },
  test: {
    environment: 'node',
    include: ['tests/**/*.test.ts'],
    setupFiles: ['./tests/helpers/setup-env.ts'],
    testTimeout: 20_000,
    // next-auth가 'next/server'를 확장자 없이 불러온다. Vite가 풀어 주도록 묶는다
    server: { deps: { inline: ['next-auth'] } },
  },
})
```

`tests/helpers/setup-env.ts`:

```ts
/**
 * 모든 테스트 파일보다 먼저 실행된다.
 *
 * - 세션 암호화 값은 실행할 때마다 새로 만든다 (저장소에 값이 남지 않는다)
 * - lib/db 를 불러오는 모듈이 개발용 local.db 를 건드리지 않게 메모리 DB를 가리킨다
 * - Next.js 서버 모듈은 전역 AsyncLocalStorage 가 있어야 불러와진다
 */
import { AsyncLocalStorage } from 'node:async_hooks'
import { randomBytes } from 'node:crypto'

process.env.NEXTAUTH_SECRET = randomBytes(32).toString('base64')
process.env.NEXTAUTH_URL = 'http://localhost:3000'
process.env.TURSO_DATABASE_URL = 'file::memory:'
delete process.env.TURSO_AUTH_TOKEN
delete process.env.AUTH_SECRET
delete process.env.AUTH_URL

const g = globalThis as { AsyncLocalStorage?: typeof AsyncLocalStorage }
g.AsyncLocalStorage ??= AsyncLocalStorage
```

`tests/helpers/session-cookie.ts`:

```ts
import { encode } from 'next-auth/jwt'

/** 어드민 인스턴스의 세션 쿠키 이름 (Auth.js 기본값, http) */
export const ADMIN_SESSION_COOKIE = 'authjs.session-token'
/** 회원 인스턴스의 세션 쿠키 이름 (http) */
export const MEMBER_SESSION_COOKIE = 'yeowol.member-session'

/**
 * 세션 쿠키 한 개를 `이름=값` 문자열로 만든다.
 *
 * Auth.js는 쿠키 이름을 암호화의 소금으로 쓴다. salt를 따로 주면
 * "다른 인스턴스가 만든 토큰을 이 쿠키 이름에 넣은" 경우를 만들 수 있다.
 */
export async function sessionCookie(
  cookieName: string,
  payload: Record<string, unknown>,
  salt: string = cookieName
): Promise<string> {
  const value = await encode({
    token: payload,
    secret: process.env.NEXTAUTH_SECRET as string,
    salt,
    maxAge: 60 * 60,
  })
  return `${cookieName}=${value}`
}
```

- [x] **Step 2: 실패하는 테스트 작성**

`tests/unit/session-role.test.ts`:

```ts
import { describe, expect, it } from 'vitest'

import { isAdminSession, memberUserIdOf } from '@/lib/session-role'

describe('isAdminSession', () => {
  it('역할이 admin인 세션만 통과한다', () => {
    expect(isAdminSession({ user: { role: 'admin', name: '운영자' } })).toBe(true)
  })

  it('세션이 없거나 역할이 다르면 통과하지 못한다', () => {
    expect(isAdminSession(null)).toBe(false)
    expect(isAdminSession(undefined)).toBe(false)
    expect(isAdminSession('admin')).toBe(false)
    expect(isAdminSession({})).toBe(false)
    expect(isAdminSession({ user: null })).toBe(false)
    expect(isAdminSession({ user: {} })).toBe(false)
    expect(isAdminSession({ user: { name: '운영자' } })).toBe(false)
    expect(isAdminSession({ user: { role: 'ADMIN' } })).toBe(false)
    expect(isAdminSession({ user: { role: 'member', userId: 'u1' } })).toBe(false)
  })
})

describe('memberUserIdOf', () => {
  it('회원 세션이면 회원 ID를 돌려준다', () => {
    expect(memberUserIdOf({ user: { role: 'member', userId: 'u1' } })).toBe('u1')
  })

  it('어드민 세션, 빈 세션, ID가 없는 세션은 null이다', () => {
    expect(memberUserIdOf(null)).toBeNull()
    expect(memberUserIdOf({})).toBeNull()
    expect(memberUserIdOf({ user: { role: 'admin' } })).toBeNull()
    expect(memberUserIdOf({ user: { role: 'admin', userId: 'u1' } })).toBeNull()
    expect(memberUserIdOf({ user: { role: 'member' } })).toBeNull()
    expect(memberUserIdOf({ user: { role: 'member', userId: '' } })).toBeNull()
    expect(memberUserIdOf({ user: { role: 'member', userId: 7 } })).toBeNull()
  })
})
```

- [x] **Step 3: 실패 확인**

Run: `pnpm test tests/unit/session-role.test.ts`
Expected: FAIL — `@/lib/session-role`를 찾을 수 없다는 오류.

- [x] **Step 4: 구현**

`lib/session-role.ts`:

```ts
/**
 * 세션이 누구 것인지 판별한다.
 *
 * 어드민과 회원은 Auth.js 인스턴스도 쿠키도 다르다. 그 위에 세션 안의 역할을
 * 한 번 더 확인해 두 겹으로 막는다.
 *
 * 다른 모듈을 불러오지 않는다 (proxy.ts 에서도 쓴다).
 * 참고: docs/02-design/features/site-renewal-2027.design.md 3.1
 */
function userOf(session: unknown): Record<string, unknown> | null {
  if (typeof session !== 'object' || session === null) return null
  const user = (session as { user?: unknown }).user
  if (typeof user !== 'object' || user === null) return null
  return user as Record<string, unknown>
}

export function isAdminSession(session: unknown): boolean {
  return userOf(session)?.role === 'admin'
}

/** 회원 세션이면 회원 ID를, 아니면 null을 돌려준다. */
export function memberUserIdOf(session: unknown): string | null {
  const user = userOf(session)
  if (user?.role !== 'member') return null
  const userId = user.userId
  return typeof userId === 'string' && userId.length > 0 ? userId : null
}
```

- [x] **Step 5: 통과 확인**

Run: `pnpm test`
Expected: PASS. 새 테스트 4개와 1단계 테스트 23개가 모두 통과한다(설정 파일을 바꿨으므로 전체를 돌린다).

Run: `pnpm typecheck`
Expected: 오류 없음.

---

### Task 2: 어드민 가드 보강

지금 어드민 판별은 "세션이 있는가"뿐이다. `proxy.ts`, `requireAdmin()`, 어드민 레이아웃이 모두 `role === 'admin'`을 확인하게 한다. `proxy.ts`의 matcher에서 `/api/admin/auth/*`를 빼서 CSRF 쿠키가 두 번 실리는 문제도 없앤다.

**Files:**
- Create: `types/next-auth.d.ts`, `tests/auth/admin-guard.test.ts`, `tests/auth/proxy.test.ts`
- Modify: `lib/auth.ts`, `lib/admin-guard.ts`, `proxy.ts`, `app/admin/(panel)/layout.tsx`

**Interfaces:**
- Consumes: `isAdminSession` (Task 1), `sessionCookie`, `ADMIN_SESSION_COOKIE`, `MEMBER_SESSION_COOKIE` (Task 1)
- Produces: `requireAdmin(): Promise<Session | NextResponse>` (세션의 역할이 admin이 아니면 401 응답). `proxy.ts`의 `config.matcher = ['/admin/:path*', '/api/admin', '/api/admin/((?!auth/).*)']`. `Session['user']`에 `role?: 'admin' | 'member'`, `userId?: string`.

- [x] **Step 1: 실패하는 테스트 작성**

`tests/auth/admin-guard.test.ts`:

```ts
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
```

`tests/auth/proxy.test.ts`:

```ts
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
```

- [x] **Step 2: 실패 확인**

Run: `pnpm test tests/auth`
Expected: FAIL 3개.
- `requireAdmin > 어드민 쿠키로 풀리는 토큰이어도 역할이 admin이 아니면 401` — 지금은 세션만 있으면 통과해 200이 나온다.
- `proxy matcher > 두 Auth.js 경로와 공개 화면에서는 돌지 않는다` — 지금은 `/api/admin/auth/csrf`에서도 돈다.
- `proxy > 어드민 쿠키로 풀리는 토큰이어도 역할이 admin이 아니면 401` — 지금은 통과한다.

나머지는 통과한다(쿠키 이름과 소금이 달라 이미 막혀 있다).

- [x] **Step 3: 세션 타입 넓히기**

`types/next-auth.d.ts`:

```ts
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
```

- [x] **Step 4: 어드민 인스턴스 정리**

`lib/auth.ts`의 맨 위 주석과 `callbacks`를 아래로 바꾼다. `providers`까지의 설정(`basePath`, `trustHost`, `session`, `pages`, `Credentials`)은 그대로 둔다.

주석:

```ts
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
```

`callbacks`:

```ts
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
```

`authorized` 콜백은 지운다. `proxy.ts`가 `auth()`에 함수를 넘기면 Auth.js는 이 콜백의 결과를 쓰지 않는다. "세션만 있으면 통과"라는 옛 규칙이 남아 있으면 헷갈린다.

- [x] **Step 5: 가드 세 곳 고치기**

`lib/admin-guard.ts` (전체 교체):

```ts
/**
 * 어드민 API 가드. Route Handler 시작 부분에서 부른다.
 * proxy.ts가 1차, 여기가 2차다. 둘 다 세션의 역할이 admin인지 본다.
 *
 * 사용:
 *   const guard = await requireAdmin()
 *   if (guard instanceof NextResponse) return guard
 */
import { NextResponse } from 'next/server'

import { auth } from '@/lib/auth'
import { isAdminSession } from '@/lib/session-role'

export async function requireAdmin() {
  const session = await auth()
  if (!session || !isAdminSession(session)) {
    return NextResponse.json(
      { error: { code: 'UNAUTHORIZED', message: '로그인이 필요합니다.' } },
      { status: 401 }
    )
  }
  return session
}
```

`proxy.ts` (전체 교체):

```ts
/**
 * 어드민 라우트 보호.
 *
 * 보호 대상: /admin/* (/admin/login 제외), /api/admin/* (/api/admin/auth/* 제외)
 * 어드민 세션(role === 'admin')이 아니면 화면은 /admin/login 으로 보내고 API는 401을 준다.
 * 회원 세션은 쿠키가 달라 여기서 읽히지 않고, 읽히더라도 역할에서 걸린다.
 *
 * /api/admin/auth/* 는 matcher에서 뺀다. 여기서 감싸면 Auth.js가 CSRF 쿠키를
 * 한 번 더 만들어 /api/admin/auth/csrf 응답에 쿠키가 두 개 실린다.
 */
import { NextResponse } from 'next/server'

import { auth } from '@/lib/auth'
import { isAdminSession } from '@/lib/session-role'

export default auth((req) => {
  const { pathname, search } = req.nextUrl

  if (pathname === '/admin/login') return NextResponse.next()
  if (isAdminSession(req.auth)) return NextResponse.next()

  if (pathname.startsWith('/api/')) {
    return NextResponse.json(
      { error: { code: 'UNAUTHORIZED', message: '로그인이 필요합니다.' } },
      { status: 401 }
    )
  }

  const url = req.nextUrl.clone()
  url.pathname = '/admin/login'
  url.search = `?callbackUrl=${encodeURIComponent(pathname + search)}`
  return NextResponse.redirect(url)
})

export const config = {
  matcher: ['/admin/:path*', '/api/admin', '/api/admin/((?!auth/).*)'],
}
```

`app/admin/(panel)/layout.tsx` (전체 교체):

```tsx
import { redirect } from 'next/navigation'

import { AdminMobileNav } from '@/components/admin/AdminMobileNav'
import { AdminSidebar } from '@/components/admin/AdminSidebar'
import { auth } from '@/lib/auth'
import { isAdminSession } from '@/lib/session-role'

/**
 * /admin/* 공통 레이아웃 (로그인 화면 제외).
 * proxy.ts가 먼저 막지만, 여기서도 어드민 세션인지 한 번 더 확인한다.
 */
export default async function AdminLayout({
  children,
}: {
  children: React.ReactNode
}) {
  const session = await auth()
  if (!isAdminSession(session)) redirect('/admin/login')

  return (
    <div className="flex min-h-screen flex-col bg-background md:flex-row">
      <AdminMobileNav />
      <AdminSidebar />
      <div className="flex-1 overflow-x-auto">{children}</div>
    </div>
  )
}
```

- [x] **Step 6: 통과 확인**

Run: `pnpm test tests/auth`
Expected: PASS (requireAdmin 6개, proxy 8개).

Run: `pnpm typecheck`
Expected: 오류 없음.

Run (개발 서버가 떠 있는 상태에서):

```bash
curl -s -D - -o /dev/null http://localhost:3000/api/admin/auth/csrf | grep -ci "^set-cookie: authjs.csrf-token"
curl -s -o /dev/null -w "%{http_code}\n" http://localhost:3000/api/admin/announcements
curl -s -o /dev/null -w "%{http_code} %{redirect_url}\n" http://localhost:3000/admin
```

Expected: `1` (전에는 2), `401`, `307 http://localhost:3000/admin/login?callbackUrl=%2Fadmin`.

---

### Task 3: 어드민 로그인·로그아웃을 서버 액션으로

어드민 로그인 폼과 로그아웃 버튼은 `next-auth/react`의 `signIn`·`signOut`을 쓴다. 이 함수들은 브라우저에서 `/api/auth`를 부르는데 어드민 인스턴스는 `/api/admin/auth`에 있다. 그래서 지금도 로그인이 되지 않고, 회원 인스턴스가 `/api/auth`에 올라가면 회원 로그인 화면으로 넘어가게 된다. 어드민 인스턴스가 내보내는 서버용 `signIn`·`signOut`을 서버 액션에서 부르도록 바꾼다.

**Files:**
- Create: `lib/safe-next.ts`, `tests/unit/safe-next.test.ts`, `app/admin/actions.ts`
- Modify: `components/admin/AdminLoginForm.tsx`, `app/admin/login/page.tsx`, `components/admin/AdminSidebar.tsx`, `components/admin/AdminMobileNav.tsx`

**Interfaces:**
- Consumes: `signIn`, `signOut`, `auth` (`lib/auth.ts`), `isAdminSession` (Task 1)
- Produces: `MEMBER_HOME = '/my'`, `safeNextPath(raw: unknown, fallback: string): string`, `safeAdminPath(raw: unknown): string` (`lib/safe-next.ts`). `adminLogin(prev: AdminLoginState, formData: FormData): Promise<AdminLoginState>`, `adminLogout(): Promise<void>`, `interface AdminLoginState { error: string | null; id: string }` (`app/admin/actions.ts`). `<AdminLoginForm callbackUrl={string} />`.

- [x] **Step 1: 실패하는 테스트 작성**

`tests/unit/safe-next.test.ts`:

```ts
import { describe, expect, it } from 'vitest'

import { MEMBER_HOME, safeAdminPath, safeNextPath } from '@/lib/safe-next'

describe('safeNextPath', () => {
  it('사이트 안의 경로는 그대로 쓴다', () => {
    expect(safeNextPath('/apply/27', MEMBER_HOME)).toBe('/apply/27')
    expect(safeNextPath('/my?from=login', MEMBER_HOME)).toBe('/my?from=login')
    expect(safeNextPath('/', MEMBER_HOME)).toBe('/')
  })

  it('값이 없거나 글자가 아니면 기본 경로를 쓴다', () => {
    expect(MEMBER_HOME).toBe('/my')
    expect(safeNextPath(undefined, MEMBER_HOME)).toBe('/my')
    expect(safeNextPath(null, MEMBER_HOME)).toBe('/my')
    expect(safeNextPath('', MEMBER_HOME)).toBe('/my')
    expect(safeNextPath(['/a', '/b'], MEMBER_HOME)).toBe('/my')
  })

  it('바깥 주소로 보내는 값은 버린다', () => {
    expect(safeNextPath('https://evil.example/', MEMBER_HOME)).toBe('/my')
    expect(safeNextPath('//evil.example/', MEMBER_HOME)).toBe('/my')
    expect(safeNextPath('/\\evil.example/', MEMBER_HOME)).toBe('/my')
    expect(safeNextPath('apply/27', MEMBER_HOME)).toBe('/my')
    expect(safeNextPath('javascript:alert(1)', MEMBER_HOME)).toBe('/my')
    expect(safeNextPath('/a\nb', MEMBER_HOME)).toBe('/my')
  })
})

describe('safeAdminPath', () => {
  it('어드민 화면 경로만 허용한다', () => {
    expect(safeAdminPath('/admin')).toBe('/admin')
    expect(safeAdminPath('/admin/plots?tab=1')).toBe('/admin/plots?tab=1')
  })

  it('그 밖의 값은 /admin 으로 바꾼다', () => {
    expect(safeAdminPath(undefined)).toBe('/admin')
    expect(safeAdminPath('/my')).toBe('/admin')
    expect(safeAdminPath('/administrator')).toBe('/admin')
    expect(safeAdminPath('//evil.example/admin')).toBe('/admin')
    expect(safeAdminPath('/admin/login')).toBe('/admin')
    expect(safeAdminPath('/admin/login?callbackUrl=%2Fadmin')).toBe('/admin')
  })
})
```

- [x] **Step 2: 실패 확인**

Run: `pnpm test tests/unit/safe-next.test.ts`
Expected: FAIL — `@/lib/safe-next`를 찾을 수 없다는 오류.

- [x] **Step 3: 경로 고르기 구현**

`lib/safe-next.ts`:

```ts
/**
 * 로그인 뒤에 돌아갈 경로를 고른다. 사이트 안의 경로만 허용한다.
 * (로그인 주소에 바깥 주소를 실어 보내는 링크를 만들지 못하게 한다)
 */

/** 회원이 로그인한 뒤 갈 곳을 따로 정하지 않았을 때의 경로 */
export const MEMBER_HOME = '/my'

const BACKSLASH = String.fromCharCode(92)

function hasControlChar(value: string): boolean {
  for (let i = 0; i < value.length; i++) {
    if (value.charCodeAt(i) < 32) return true
  }
  return false
}

export function safeNextPath(raw: unknown, fallback: string): string {
  if (typeof raw !== 'string') return fallback
  if (!raw.startsWith('/') || raw.startsWith('//')) return fallback
  // 역슬래시와 제어 문자는 브라우저가 다르게 풀 수 있다
  if (raw.includes(BACKSLASH) || hasControlChar(raw)) return fallback
  return raw
}

/** 어드민 로그인 뒤에 갈 경로. 어드민 화면만 허용하고 로그인 화면으로는 보내지 않는다. */
export function safeAdminPath(raw: unknown): string {
  const path = safeNextPath(raw, '/admin')
  const pathname = path.split('?')[0]
  if (pathname !== '/admin' && !pathname.startsWith('/admin/')) return '/admin'
  if (pathname === '/admin/login') return '/admin'
  return path
}
```

Run: `pnpm test tests/unit/safe-next.test.ts`
Expected: PASS (5 tests).

- [x] **Step 4: 서버 액션**

`app/admin/actions.ts`:

```ts
'use server'

/**
 * 어드민 로그인·로그아웃 (Server Action).
 *
 * next-auth/react 의 signIn·signOut 은 브라우저에서 /api/auth 를 부른다.
 * 어드민 인스턴스는 /api/admin/auth 에 있고 /api/auth 는 회원용이라,
 * 어드민 인스턴스의 서버 함수를 여기서 직접 부른다.
 */
import { AuthError } from 'next-auth'

import { signIn, signOut } from '@/lib/auth'
import { safeAdminPath } from '@/lib/safe-next'

export interface AdminLoginState {
  error: string | null
  /** 실패했을 때 ID 입력란을 다시 채운다 */
  id: string
}

export async function adminLogin(
  _prev: AdminLoginState,
  formData: FormData
): Promise<AdminLoginState> {
  const id = String(formData.get('id') ?? '').trim()
  const password = String(formData.get('password') ?? '')
  const redirectTo = safeAdminPath(formData.get('callbackUrl'))

  try {
    await signIn('credentials', { id, password, redirectTo })
  } catch (error) {
    if (error instanceof AuthError) {
      return {
        id,
        error:
          error.type === 'CredentialsSignin'
            ? 'ID 또는 비밀번호가 올바르지 않습니다.'
            : '로그인 중 오류가 발생했습니다. 잠시 후 다시 시도해주세요.',
      }
    }
    // 로그인에 성공하면 signIn이 redirect()를 부른다. 그 신호는 그대로 올려 보낸다
    throw error
  }
  return { id, error: null }
}

export async function adminLogout(): Promise<void> {
  await signOut({ redirectTo: '/admin/login' })
}
```

- [x] **Step 5: 로그인 폼과 화면**

`components/admin/AdminLoginForm.tsx` (전체 교체):

```tsx
'use client'

import { useActionState } from 'react'

import { adminLogin, type AdminLoginState } from '@/app/admin/actions'
import { Alert, AlertDescription } from '@/components/ui/alert'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'

const INITIAL: AdminLoginState = { error: null, id: '' }

export function AdminLoginForm({ callbackUrl }: { callbackUrl: string }) {
  const [state, formAction, pending] = useActionState(adminLogin, INITIAL)

  return (
    <form action={formAction} className="space-y-4">
      <input type="hidden" name="callbackUrl" value={callbackUrl} />

      <div>
        <Label htmlFor="admin-id" className="mb-1.5 block text-sm font-medium">
          관리자 ID
        </Label>
        <Input
          id="admin-id"
          name="id"
          type="text"
          autoComplete="username"
          enterKeyHint="next"
          required
          defaultValue={state.id}
        />
      </div>

      <div>
        <Label htmlFor="admin-pw" className="mb-1.5 block text-sm font-medium">
          비밀번호
        </Label>
        <Input
          id="admin-pw"
          name="password"
          type="password"
          autoComplete="current-password"
          enterKeyHint="go"
          required
        />
      </div>

      {state.error && (
        <Alert variant="destructive">
          <AlertDescription>{state.error}</AlertDescription>
        </Alert>
      )}

      <Button type="submit" size="lg" disabled={pending} className="w-full">
        {pending ? '로그인 중...' : '로그인'}
      </Button>
    </form>
  )
}
```

`app/admin/login/page.tsx`에서 세 군데를 바꾼다.

import 줄(파일 맨 위):

```tsx
import type { Metadata } from 'next'
import Link from 'next/link'
import { redirect } from 'next/navigation'

import { AdminLoginForm } from '@/components/admin/AdminLoginForm'
import { auth } from '@/lib/auth'
import { safeAdminPath } from '@/lib/safe-next'
import { isAdminSession } from '@/lib/session-role'
```

함수 머리(`export default function AdminLoginPage() {` 줄을 대체):

```tsx
export default async function AdminLoginPage({
  searchParams,
}: {
  searchParams: Promise<{ callbackUrl?: string | string[] }>
}) {
  const callbackUrl = safeAdminPath((await searchParams).callbackUrl)
  if (isAdminSession(await auth())) redirect(callbackUrl)

```

폼 자리(`<Suspense …>`부터 `</Suspense>`까지를 대체):

```tsx
            <AdminLoginForm callbackUrl={callbackUrl} />
```

`Suspense` import는 지운다(폼이 더는 `useSearchParams`를 쓰지 않는다).

- [x] **Step 6: 로그아웃 버튼**

`components/admin/AdminSidebar.tsx`:

- `import { signOut } from 'next-auth/react'` 줄을 지우고, `@/` import들 맨 앞에 `import { adminLogout } from '@/app/admin/actions'`를 넣는다.
- `handleLogout` 안의 `await signOut({ callbackUrl: '/admin/login' })`을 `await adminLogout()`으로 바꾼다.

`components/admin/AdminMobileNav.tsx`:

- `import { signOut } from 'next-auth/react'` 줄을 지우고, `@/` import들 맨 앞에 `import { adminLogout } from '@/app/admin/actions'`를 넣는다.
- 로그아웃 버튼(`<Button variant="outline" size="sm" onClick={() => signOut(…)} className="w-full">`부터 `</Button>`까지)을 아래로 바꾼다.

```tsx
            <form action={adminLogout}>
              <Button
                type="submit"
                variant="outline"
                size="sm"
                className="w-full"
              >
                로그아웃
              </Button>
            </form>
```

- [x] **Step 7: 확인**

Run: `grep -rn "next-auth/react" app components lib`
Expected: 출력 없음.

Run: `pnpm typecheck` → 오류 없음. `pnpm lint` → 오류 없음.

브라우저 확인은 실제 어드민 비밀번호를 쓰지 않고 한다. 개발 서버를 끄고, 한 번 쓰고 버릴 비밀번호의 해시를 환경변수로 덮어써서 다시 띄운다(셸의 환경변수가 `.env.local`보다 우선한다).

해시의 `$`는 `\$`로 바꿔서 넘긴다. Next.js는 `.env.local`에 같은 이름이 있으면 셸에서 온 값에도 `$변수` 치환을 적용한다. 그대로 넘기면 해시가 깨져 맞는 비밀번호도 틀렸다고 나온다(`.env.local`의 해시가 `\$`로 적혀 있는 것도 같은 이유다).

```bash
TMP_PW_FILE=$(mktemp)
node -e "require('fs').writeFileSync(process.argv[1], require('crypto').randomBytes(12).toString('base64url'))" "$TMP_PW_FILE"
TMP_HASH=$(node -e "
  const hash = require('bcryptjs').hashSync(require('fs').readFileSync(process.argv[1], 'utf8'), 10)
  console.log(hash.split(String.fromCharCode(36)).join(String.fromCharCode(92, 36)))
" "$TMP_PW_FILE")
ADMIN_ID=adminyeowol ADMIN_PASSWORD_HASH="$TMP_HASH" pnpm dev
```

임시 비밀번호는 `$TMP_PW_FILE`에 있다. 확인이 끝나면 그 파일을 지운다.

Aside로 `http://localhost:3000/admin/login`을 열어 차례로 본다.

1. 틀린 비밀번호 → 화면에 "ID 또는 비밀번호가 올바르지 않습니다."가 나오고 ID가 남아 있다. 주소는 `/admin/login` 그대로다.
2. 맞는 비밀번호 → `/admin` 대시보드가 뜬다.
3. `/admin/plots`로 간 뒤 사이드바의 로그아웃 → `/admin/login`으로 돌아온다. 다시 `/admin`을 열면 로그인으로 보내진다.
4. `/admin/login?callbackUrl=%2Fadmin%2Fplots`에서 로그인 → `/admin/plots`로 간다.

확인이 끝나면 임시 서버를 끄고 `pnpm dev`로 다시 띄운다.

---

### Task 4: 회원 계정 넣기

**Files:**
- Create: `lib/members.ts`, `tests/db/members.test.ts`

**Interfaces:**
- Consumes: `users` (`db/schema.ts`), `AppDb` (`db/types.ts`), `createTestDb` (`tests/helpers/test-db.ts`)
- Produces: `MEMBER_PROVIDERS`, `type MemberProvider = 'kakao' | 'google'`, `isMemberProvider(value: unknown): value is MemberProvider`, `upsertMemberUser(db: AppDb, provider: MemberProvider, providerAccountId: string, now?: Date): Promise<string>`, `type MemberToken = { role: 'member'; userId: string }`, `memberTokenFor(db: AppDb, account: { provider: string; providerAccountId: string }): Promise<MemberToken>`.

- [x] **Step 1: 실패하는 테스트 작성**

`tests/db/members.test.ts`:

```ts
import { afterEach, beforeEach, describe, expect, it } from 'vitest'

import { users } from '@/db/schema'
import {
  isMemberProvider,
  memberTokenFor,
  upsertMemberUser,
} from '@/lib/members'
import { createTestDb } from '@/tests/helpers/test-db'

type Ctx = Awaited<ReturnType<typeof createTestDb>>

const T1 = new Date('2027-02-01T01:00:00.000Z')
const T2 = new Date('2027-02-02T01:00:00.000Z')

describe('회원 계정', () => {
  let ctx: Ctx

  beforeEach(async () => {
    ctx = await createTestDb()
  })

  afterEach(() => ctx.close())

  it('처음 로그인하면 계정을 만든다', async () => {
    const id = await upsertMemberUser(ctx.db, 'kakao', '4001', T1)

    const rows = await ctx.db.select().from(users).all()
    expect(rows).toHaveLength(1)
    expect(rows[0].id).toBe(id)
    expect(rows[0].provider).toBe('kakao')
    expect(rows[0].providerAccountId).toBe('4001')
    expect(rows[0].lastLoginAt).toEqual(T1)
  })

  it('다시 로그인하면 같은 계정을 쓰고 마지막 로그인 시각만 바꾼다', async () => {
    const first = await upsertMemberUser(ctx.db, 'kakao', '4001', T1)
    const before = await ctx.db.select().from(users).all()

    const second = await upsertMemberUser(ctx.db, 'kakao', '4001', T2)
    const after = await ctx.db.select().from(users).all()

    expect(second).toBe(first)
    expect(after).toHaveLength(1)
    expect(after[0].createdAt).toEqual(before[0].createdAt)
    expect(after[0].lastLoginAt).toEqual(T2)
  })

  it('카카오와 구글의 같은 번호는 서로 다른 회원이다', async () => {
    const kakao = await upsertMemberUser(ctx.db, 'kakao', '4001', T1)
    const google = await upsertMemberUser(ctx.db, 'google', '4001', T1)

    expect(google).not.toBe(kakao)
    expect(await ctx.db.select().from(users).all()).toHaveLength(2)
  })

  it('같은 계정이 동시에 10번 들어와도 한 줄만 생긴다', async () => {
    const ids = await Promise.all(
      Array.from({ length: 10 }, () =>
        upsertMemberUser(ctx.db, 'google', 'g-1', T1)
      )
    )

    expect(new Set(ids).size).toBe(1)
    expect(await ctx.db.select().from(users).all()).toHaveLength(1)
  })

  it('계정 번호가 비어 있으면 오류를 낸다', async () => {
    await expect(upsertMemberUser(ctx.db, 'kakao', '', T1)).rejects.toThrow()
    expect(await ctx.db.select().from(users).all()).toHaveLength(0)
  })

  it('세션 토큰에는 역할과 회원 ID만 들어간다', async () => {
    const token = await memberTokenFor(ctx.db, {
      provider: 'kakao',
      providerAccountId: '4001',
    })

    const rows = await ctx.db.select().from(users).all()
    expect(token).toStrictEqual({ role: 'member', userId: rows[0].id })
  })

  it('회원 로그인에 쓰지 않는 방식이면 계정을 만들지 않고 오류를 낸다', async () => {
    await expect(
      memberTokenFor(ctx.db, {
        provider: 'credentials',
        providerAccountId: 'admin',
      })
    ).rejects.toThrow('credentials')
    expect(await ctx.db.select().from(users).all()).toHaveLength(0)
  })

  it('로그인 수단은 카카오와 구글뿐이다', () => {
    expect(isMemberProvider('kakao')).toBe(true)
    expect(isMemberProvider('google')).toBe(true)
    expect(isMemberProvider('credentials')).toBe(false)
    expect(isMemberProvider(undefined)).toBe(false)
  })
})
```

- [x] **Step 2: 실패 확인**

Run: `pnpm test tests/db/members.test.ts`
Expected: FAIL — `@/lib/members`를 찾을 수 없다는 오류.

- [x] **Step 3: 구현**

`lib/members.ts`:

```ts
/**
 * 회원 계정. 로그인 수단과 그쪽 회원 번호만 저장한다.
 * 이름·이메일·프로필 사진은 받지 않는다.
 *
 * 참고: docs/02-design/features/site-renewal-2027.design.md 4.1, 5장
 */
import { createId } from '@paralleldrive/cuid2'

import { users } from '@/db/schema'
import type { AppDb } from '@/db/types'

export const MEMBER_PROVIDERS = ['kakao', 'google'] as const

export type MemberProvider = (typeof MEMBER_PROVIDERS)[number]

export function isMemberProvider(value: unknown): value is MemberProvider {
  return (
    typeof value === 'string' &&
    (MEMBER_PROVIDERS as readonly string[]).includes(value)
  )
}

/**
 * 로그인한 계정을 찾아 없으면 만들고, 마지막 로그인 시각을 적는다. 회원 ID를 돌려준다.
 * 문장 하나로 끝나므로 같은 계정이 동시에 두 번 들어와도 한 줄만 생긴다.
 */
export async function upsertMemberUser(
  db: AppDb,
  provider: MemberProvider,
  providerAccountId: string,
  now: Date = new Date()
): Promise<string> {
  if (!providerAccountId) {
    throw new Error('로그인 계정 번호가 비어 있습니다')
  }
  const rows = await db
    .insert(users)
    .values({ id: createId(), provider, providerAccountId, lastLoginAt: now })
    .onConflictDoUpdate({
      target: [users.provider, users.providerAccountId],
      set: { lastLoginAt: now },
    })
    .returning({ id: users.id })
  return rows[0].id
}

// interface 가 아니라 type 으로 둔다. Auth.js 의 토큰 타입(색인 서명이 있는 객체)에 그대로 넣기 위해서다
export type MemberToken = {
  role: 'member'
  userId: string
}

/** 로그인 직후 세션 토큰에 넣을 내용. 역할과 회원 ID뿐이다. */
export async function memberTokenFor(
  db: AppDb,
  account: { provider: string; providerAccountId: string }
): Promise<MemberToken> {
  if (!isMemberProvider(account.provider)) {
    throw new Error(`회원 로그인에 쓰지 않는 방식: ${account.provider}`)
  }
  const userId = await upsertMemberUser(
    db,
    account.provider,
    account.providerAccountId
  )
  return { role: 'member', userId }
}
```

- [x] **Step 4: 통과 확인**

Run: `pnpm test tests/db/members.test.ts`
Expected: PASS (8 tests).

Run: `pnpm typecheck`
Expected: 오류 없음.

---

### Task 5: 회원용 Auth.js 인스턴스

**Files:**
- Create: `lib/member-auth.ts`, `app/api/auth/[...nextauth]/route.ts`, `lib/member-guard.ts`, `tests/auth/member-session.test.ts`

**Interfaces:**
- Consumes: `memberTokenFor` (Task 4), `memberUserIdOf` (Task 1), `requireAdmin` (Task 2), `db` (`lib/db.ts`), `users`, `sessionCookie` 등 (Task 1)
- Produces: `handlers`, `auth`, `signIn`, `signOut`, `MEMBER_SESSION_COOKIE` (`lib/member-auth.ts`). `getMember(): Promise<{ userId: string } | null>` (`lib/member-guard.ts`). 경로 `/api/auth/*`.

- [x] **Step 1: 실패하는 테스트 작성**

`tests/auth/member-session.test.ts`:

```ts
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
```

- [x] **Step 2: 실패 확인**

Run: `pnpm test tests/auth/member-session.test.ts`
Expected: FAIL — `@/lib/member-auth`를 찾을 수 없다는 오류.

- [x] **Step 3: 회원 인스턴스**

`lib/member-auth.ts`:

```ts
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
```

`app/api/auth/[...nextauth]/route.ts`:

```ts
/**
 * 회원 로그인(카카오·구글)의 Auth.js 경로.
 * 어드민 로그인은 /api/admin/auth 에 따로 있다.
 */
import { handlers } from '@/lib/member-auth'

export const { GET, POST } = handlers
```

- [x] **Step 4: 회원 확인 함수**

`lib/member-guard.ts`:

```ts
/**
 * 회원 확인. 서버 컴포넌트와 Route Handler에서 부른다.
 *
 * 회원 세션이고 그 회원이 DB에 있을 때만 회원 ID를 돌려준다.
 * 세션은 30일짜리 토큰이라, 계정을 지운 뒤에도 토큰이 남아 있을 수 있다.
 */
import { eq } from 'drizzle-orm'

import { users } from '@/db/schema'
import { db } from '@/lib/db'
import { auth } from '@/lib/member-auth'
import { memberUserIdOf } from '@/lib/session-role'

export async function getMember(): Promise<{ userId: string } | null> {
  const userId = memberUserIdOf(await auth())
  if (!userId) return null

  const row = await db
    .select({ id: users.id })
    .from(users)
    .where(eq(users.id, userId))
    .get()
  return row ? { userId: row.id } : null
}
```

- [x] **Step 5: 통과 확인**

Run: `pnpm test tests/auth`
Expected: PASS (requireAdmin 6개, proxy 8개, 회원 세션 9개).

Run: `pnpm typecheck`
Expected: 오류 없음.

Run (개발 서버가 떠 있는 상태에서):

```bash
curl -s http://localhost:3000/api/auth/providers
curl -s -D - -o /dev/null http://localhost:3000/api/auth/csrf | grep -i "^set-cookie" | sed -E 's/=[^;]*/=<값>/'
```

Expected: 첫 줄은 `kakao`와 `google` 두 개가 있고 `callbackUrl`이 `http://localhost:3000/api/auth/callback/kakao`, `…/google`이다. 둘째는 쿠키 이름이 `yeowol.member-csrf-token`, `yeowol.member-callback-url`이다(`authjs.`로 시작하는 쿠키가 없다).

---

### Task 6: 로그인 화면과 내 텃밭 (임시)

`/login`에는 버튼 두 개와 안내 한 줄만 둔다. 카카오톡 안에서 열렸으면 구글 버튼 대신 바깥 브라우저로 여는 버튼을 보여 준다. `/my`는 3단계에서 채울 화면의 자리다. 지금은 로그인이 됐는지 보여 주고 로그아웃 버튼을 둔다.

**Files:**
- Create: `lib/in-app-browser.ts`, `tests/unit/in-app-browser.test.ts`, `app/(public)/login/actions.ts`, `components/public/SocialLoginButton.tsx`, `app/(public)/login/page.tsx`, `app/(public)/my/page.tsx`

**Interfaces:**
- Consumes: `signIn`, `signOut` (`lib/member-auth.ts`), `getMember` (Task 5), `MEMBER_HOME`, `safeNextPath` (Task 3)
- Produces: `isKakaoTalkInApp(userAgent: string | null | undefined): boolean`, `kakaoTalkExternalUrl(url: string): string` (`lib/in-app-browser.ts`). `loginWithKakao(formData: FormData)`, `loginWithGoogle(formData: FormData)`, `logoutMember()` (`app/(public)/login/actions.ts`). 화면 `/login?next=<경로>`, `/my`.

- [x] **Step 1: 실패하는 테스트 작성**

`tests/unit/in-app-browser.test.ts`:

```ts
import { describe, expect, it } from 'vitest'

import { isKakaoTalkInApp, kakaoTalkExternalUrl } from '@/lib/in-app-browser'

const KAKAO_ANDROID =
  'Mozilla/5.0 (Linux; Android 14; SM-S918N Build/UP1A.231005.007; wv) AppleWebKit/537.36 (KHTML, like Gecko) Version/4.0 Chrome/131.0.6778.135 Mobile Safari/537.36 KAKAOTALK/25.10.2 (INAPP)'
const KAKAO_IOS =
  'Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148 KAKAOTALK 25.10.2'
const CHROME_ANDROID =
  'Mozilla/5.0 (Linux; Android 14; SM-S918N) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Mobile Safari/537.36'
const SAMSUNG_INTERNET =
  'Mozilla/5.0 (Linux; Android 14; SM-S918N) AppleWebKit/537.36 (KHTML, like Gecko) SamsungBrowser/27.0 Chrome/125.0.0.0 Mobile Safari/537.36'
const SAFARI_IOS =
  'Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.1 Mobile/15E148 Safari/604.1'

describe('isKakaoTalkInApp', () => {
  it('카카오톡 안의 브라우저를 알아본다', () => {
    expect(isKakaoTalkInApp(KAKAO_ANDROID)).toBe(true)
    expect(isKakaoTalkInApp(KAKAO_IOS)).toBe(true)
  })

  it('일반 브라우저와 빈 값은 아니다', () => {
    expect(isKakaoTalkInApp(CHROME_ANDROID)).toBe(false)
    expect(isKakaoTalkInApp(SAMSUNG_INTERNET)).toBe(false)
    expect(isKakaoTalkInApp(SAFARI_IOS)).toBe(false)
    expect(isKakaoTalkInApp(null)).toBe(false)
    expect(isKakaoTalkInApp(undefined)).toBe(false)
    expect(isKakaoTalkInApp('')).toBe(false)
  })
})

describe('kakaoTalkExternalUrl', () => {
  it('주소를 바깥 브라우저로 여는 카카오톡 링크로 바꾼다', () => {
    expect(
      kakaoTalkExternalUrl('https://yeowolfarm.netlify.app/login?next=/apply/27')
    ).toBe(
      'kakaotalk://web/openExternal?url=https%3A%2F%2Fyeowolfarm.netlify.app%2Flogin%3Fnext%3D%2Fapply%2F27'
    )
  })
})
```

- [x] **Step 2: 실패 확인**

Run: `pnpm test tests/unit/in-app-browser.test.ts`
Expected: FAIL — `@/lib/in-app-browser`를 찾을 수 없다는 오류.

- [x] **Step 3: 구현**

`lib/in-app-browser.ts`:

```ts
/**
 * 카카오톡 안에서 연 화면인지 판별한다.
 *
 * 구글은 앱 안 브라우저의 로그인을 막는다. 카카오톡 안에서 열렸으면
 * 구글 버튼 대신 바깥 브라우저로 여는 버튼을 보여 준다.
 */
export function isKakaoTalkInApp(
  userAgent: string | null | undefined
): boolean {
  return /KAKAOTALK/i.test(userAgent ?? '')
}

/** 카카오톡 안에서 누르면 기본 브라우저로 주소를 여는 링크 */
export function kakaoTalkExternalUrl(url: string): string {
  return `kakaotalk://web/openExternal?url=${encodeURIComponent(url)}`
}
```

Run: `pnpm test tests/unit/in-app-browser.test.ts`
Expected: PASS (3 tests).

- [x] **Step 4: 서버 액션**

`app/(public)/login/actions.ts`:

```ts
'use server'

/**
 * 회원 로그인·로그아웃 (Server Action).
 * 회원용 Auth.js 인스턴스의 서버 함수를 부른다.
 */
import { signIn, signOut } from '@/lib/member-auth'
import { MEMBER_HOME, safeNextPath } from '@/lib/safe-next'

export async function loginWithKakao(formData: FormData): Promise<void> {
  await signIn('kakao', {
    redirectTo: safeNextPath(formData.get('next'), MEMBER_HOME),
  })
}

export async function loginWithGoogle(formData: FormData): Promise<void> {
  await signIn('google', {
    redirectTo: safeNextPath(formData.get('next'), MEMBER_HOME),
  })
}

export async function logoutMember(): Promise<void> {
  await signOut({ redirectTo: '/' })
}
```

- [x] **Step 5: 로그인 버튼**

`components/public/SocialLoginButton.tsx`:

```tsx
'use client'

import { useFormStatus } from 'react-dom'

import { cn } from '@/lib/utils'

type Provider = 'kakao' | 'google'

// 색과 문구는 카카오·구글의 로그인 버튼 지침을 따른다
const STYLE: Record<Provider, string> = {
  kakao: 'bg-[#FEE500] text-[#191919] hover:bg-[#F2D900]',
  google: 'border border-[#747775] bg-white text-[#1F1F1F] hover:bg-[#F2F2F2]',
}

const LABEL: Record<Provider, string> = {
  kakao: '카카오 로그인',
  google: 'Google 계정으로 로그인',
}

function KakaoSymbol() {
  return (
    <svg viewBox="0 0 24 24" className="size-6" aria-hidden>
      <path
        fill="#191919"
        d="M12 3C6.48 3 2 6.54 2 10.9c0 2.8 1.86 5.27 4.66 6.67l-.95 3.52c-.08.31.27.56.54.38l4.18-2.77c.51.06 1.04.1 1.57.1 5.52 0 10-3.54 10-7.9S17.52 3 12 3z"
      />
    </svg>
  )
}

function GoogleSymbol() {
  return (
    <svg viewBox="0 0 48 48" className="size-6" aria-hidden>
      <path
        fill="#EA4335"
        d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5z"
      />
      <path
        fill="#4285F4"
        d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.26 5.48-4.78 7.18l7.73 6c4.51-4.18 7.09-10.36 7.09-17.65z"
      />
      <path
        fill="#FBBC05"
        d="M10.53 28.59c-.48-1.45-.76-2.99-.76-4.59s.27-3.14.76-4.59l-7.98-6.19C.92 16.46 0 20.12 0 24c0 3.88.92 7.54 2.56 10.78l7.97-6.19z"
      />
      <path
        fill="#34A853"
        d="M24 48c6.48 0 11.93-2.13 15.89-5.81l-7.73-6c-2.15 1.45-4.92 2.3-8.16 2.3-6.26 0-11.57-4.22-13.47-9.91l-7.98 6.19C6.51 42.62 14.62 48 24 48z"
      />
    </svg>
  )
}

/** 로그인 폼 안에 두는 제출 버튼. 누른 뒤에는 다시 눌리지 않는다. */
export function SocialLoginButton({ provider }: { provider: Provider }) {
  const { pending } = useFormStatus()

  return (
    <button
      type="submit"
      disabled={pending}
      aria-busy={pending}
      className={cn(
        'flex h-14 w-full items-center justify-center gap-3 rounded-xl text-lg font-semibold transition-colors',
        'outline-none focus-visible:ring-3 focus-visible:ring-ring/50 disabled:opacity-60',
        STYLE[provider]
      )}
    >
      {provider === 'kakao' ? <KakaoSymbol /> : <GoogleSymbol />}
      {pending ? '이동하는 중…' : LABEL[provider]}
    </button>
  )
}
```

- [x] **Step 6: 로그인 화면**

`app/(public)/login/page.tsx`:

```tsx
import type { Metadata } from 'next'
import { headers } from 'next/headers'
import { redirect } from 'next/navigation'

import { SocialLoginButton } from '@/components/public/SocialLoginButton'
import { isKakaoTalkInApp, kakaoTalkExternalUrl } from '@/lib/in-app-browser'
import { getMember } from '@/lib/member-guard'
import { MEMBER_HOME, safeNextPath } from '@/lib/safe-next'

import { loginWithGoogle, loginWithKakao } from './actions'

export const metadata: Metadata = {
  title: '로그인',
  robots: { index: false, follow: false },
}

const SITE_URL =
  process.env.NEXT_PUBLIC_SITE_URL ?? 'https://yeowolfarm.netlify.app'

export default async function LoginPage({
  searchParams,
}: {
  searchParams: Promise<{
    next?: string | string[]
    error?: string | string[]
  }>
}) {
  const params = await searchParams
  const next = safeNextPath(params.next, MEMBER_HOME)
  if (await getMember()) redirect(next)

  const inKakaoTalk = isKakaoTalkInApp((await headers()).get('user-agent'))
  const failed = typeof params.error === 'string' && params.error.length > 0
  const thisPage = `${SITE_URL}/login?next=${encodeURIComponent(next)}`

  return (
    <section className="py-12 sm:py-20" aria-labelledby="login-heading">
      <div className="mx-auto max-w-md px-4 sm:px-6">
        <h1
          id="login-heading"
          className="font-heading text-h2 font-bold leading-tight tracking-tight text-foreground"
        >
          로그인
        </h1>

        {failed && (
          <p
            role="alert"
            className="mt-6 rounded-md border border-destructive/40 bg-destructive/10 p-4 text-base text-destructive"
          >
            로그인하지 못했습니다. 다시 시도해 주세요.
          </p>
        )}

        <div className="mt-8 space-y-4">
          <form action={loginWithKakao}>
            <input type="hidden" name="next" value={next} />
            <SocialLoginButton provider="kakao" />
          </form>

          {inKakaoTalk ? (
            <div className="rounded-xl border border-border bg-card p-4">
              <p className="text-base leading-relaxed text-foreground">
                구글로 로그인하려면 크롬·삼성 인터넷에서 열어 주세요.
              </p>
              <a
                href={kakaoTalkExternalUrl(thisPage)}
                className="mt-3 flex h-12 w-full items-center justify-center rounded-lg border border-border bg-background text-base font-medium text-foreground hover:bg-muted"
              >
                다른 브라우저로 열기
              </a>
            </div>
          ) : (
            <form action={loginWithGoogle}>
              <input type="hidden" name="next" value={next} />
              <SocialLoginButton provider="google" />
            </form>
          )}
        </div>

        <p className="mt-8 text-base leading-relaxed text-muted-foreground">
          로그인은 본인 확인에만 씁니다. 카카오·구글에서 이름이나 연락처를 받아
          오지 않습니다.
        </p>
      </div>
    </section>
  )
}
```

- [x] **Step 7: 내 텃밭 (임시)**

`app/(public)/my/page.tsx`:

```tsx
import type { Metadata } from 'next'
import { redirect } from 'next/navigation'

import { LinkButton } from '@/components/public/LinkButton'
import { Button } from '@/components/ui/button'
import { getMember } from '@/lib/member-guard'

import { logoutMember } from '../login/actions'

export const metadata: Metadata = {
  title: '내 텃밭',
  robots: { index: false, follow: false },
}

// 임시 화면. 신청한 구획, 입금 안내, 취소는 개편 3단계에서 채운다.
export default async function MyPage() {
  const member = await getMember()
  if (!member) redirect(`/login?next=${encodeURIComponent('/my')}`)

  return (
    <section className="py-12 sm:py-20" aria-labelledby="my-heading">
      <div className="mx-auto max-w-2xl px-4 sm:px-6 lg:px-8">
        <h1
          id="my-heading"
          className="font-heading text-h2 font-bold leading-tight tracking-tight text-foreground"
        >
          내 텃밭
        </h1>

        <div className="mt-8 rounded-md border border-border bg-card p-8">
          <p className="text-lg font-medium text-foreground">
            아직 신청한 구획이 없습니다.
          </p>
          <p className="mt-2 text-base leading-relaxed text-muted-foreground">
            분양 일정은 공지사항으로 안내합니다.
          </p>
          <div className="mt-6 flex flex-col gap-3 sm:flex-row">
            <LinkButton href="/apply" size="lg">
              분양 신청 보기
            </LinkButton>
            <LinkButton href="/notice" variant="outline" size="lg">
              공지사항 보기
            </LinkButton>
          </div>
        </div>

        <form action={logoutMember} className="mt-8">
          <Button type="submit" variant="outline" size="lg">
            로그아웃
          </Button>
        </form>
      </div>
    </section>
  )
}
```

- [x] **Step 8: 확인**

Run: `pnpm test` → 전체 통과. `pnpm typecheck` → 오류 없음. `pnpm lint` → 오류 없음.

Run (개발 서버가 떠 있는 상태에서):

```bash
curl -s -o /dev/null -w "%{http_code} %{redirect_url}\n" http://localhost:3000/my
curl -s http://localhost:3000/login | grep -o "카카오 로그인\|Google 계정으로 로그인\|다른 브라우저로 열기\|로그인은 본인 확인에만 씁니다" | sort -u
curl -s -A "Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148 KAKAOTALK 25.10.2" "http://localhost:3000/login?next=/apply/27" | grep -o "카카오 로그인\|Google 계정으로 로그인\|다른 브라우저로 열기\|kakaotalk://web/openExternal[^\"]*" | sort -u
```

Expected:
- 첫째: `307 http://localhost:3000/login?next=%2Fmy`
- 둘째: `Google 계정으로 로그인`, `로그인은 본인 확인에만 씁니다`, `카카오 로그인` (세 줄. "다른 브라우저로 열기"는 없다)
- 셋째: `다른 브라우저로 열기`, `카카오 로그인`, 그리고 `kakaotalk://web/openExternal?url=…%2Flogin%3Fnext%3D%252Fapply%252F27` ("Google 계정으로 로그인"은 없다)

---

### Task 7: 통합 확인과 문서 정리

**Files:**
- Modify: `scripts/check-db.ts`(회원 수 조회), `docs/03-do/features/site-renewal-2027-step2.do.md`(이 문서의 상태와 체크), `docs/01-plan/features/site-renewal-2027.plan.md`(10장), `docs/02-design/features/site-renewal-2027.design.md`(16장), `CLAUDE.md`(기술 스택의 Auth 줄, 진행 상태)

- [x] **Step 1: 전체 검사**

Run: `pnpm test` → 전체 통과. `pnpm typecheck` → 오류 없음. `pnpm lint` → 오류 없음. `pnpm build` → 성공. 경로 목록에 `/login`, `/my`, `/api/auth/[...nextauth]`, `/api/admin/auth/[...nextauth]`가 있다.

`pnpm build`는 개발 서버를 끄고 돌린다(둘이 `.next`를 함께 쓴다). 끝나면 `pnpm dev`를 다시 띄운다.

- [x] **Step 2: 실제 서버에서 권한 확인**

로컬 개발 서버에 진짜 토큰을 만들어 보낸다. 토큰은 `.env.local`의 세션 암호화 값으로 만들고 화면에 찍지 않는다. 토큰을 만드는 스크립트는 저장소 루트에 임시로 두고(패키지를 찾으려면 저장소 안에 있어야 한다) 끝나면 지운다.

```bash
cat > .tmp-mint.mts <<'EOF'
// 임시 확인용. 끝나면 지운다.
import { config } from 'dotenv'
import { encode } from 'next-auth/jwt'

config({ path: '.env.local', quiet: true })

const [salt, json] = process.argv.slice(2)
const secret = process.env.NEXTAUTH_SECRET
if (!secret) throw new Error('NEXTAUTH_SECRET 이 없다')
process.stdout.write(
  await encode({ token: JSON.parse(json), secret, salt, maxAge: 600 })
)
EOF
mint() { pnpm -s tsx .tmp-mint.mts "$1" "$2"; }  # mint <소금(쿠키 이름)> <토큰 내용 JSON>
code() { curl -s -o /dev/null -w "%{http_code}" -H "Cookie: $1" "http://localhost:3000$2"; }

MEMBER=$(mint yeowol.member-session '{"role":"member","userId":"check"}')
ADMIN=$(mint authjs.session-token '{"role":"admin"}')
WRONG_ROLE=$(mint authjs.session-token '{"role":"member","userId":"check"}')
# 토큰이 비어 있으면 아래 결과는 뜻이 없다. 길이부터 본다 (각각 300자를 넘는다)
echo "토큰 길이: ${#MEMBER} ${#ADMIN} ${#WRONG_ROLE}"

echo "회원 쿠키 → 어드민 API:            $(code "yeowol.member-session=$MEMBER" /api/admin/announcements)"
echo "회원 토큰을 어드민 쿠키에 → API:    $(code "authjs.session-token=$MEMBER" /api/admin/announcements)"
echo "역할이 member인 어드민 토큰 → API:  $(code "authjs.session-token=$WRONG_ROLE" /api/admin/announcements)"
echo "회원 쿠키 → 어드민 화면:            $(code "yeowol.member-session=$MEMBER" /admin)"
echo "어드민 쿠키 → 어드민 API:           $(code "authjs.session-token=$ADMIN" /api/admin/announcements)"
echo "어드민 쿠키 → 내 텃밭:              $(code "authjs.session-token=$ADMIN" /my)"
echo "DB에 없는 회원 → 내 텃밭:           $(code "yeowol.member-session=$MEMBER" /my)"
rm -f .tmp-mint.mts
```

Expected (차례로): `401`, `401`, `401`, `307`, `200`, `307`, `307`.

- [x] **Step 3: 카카오·구글로 넘어가는 주소 확인**

```bash
JAR=$(mktemp)
CSRF=$(curl -s -c "$JAR" http://localhost:3000/api/auth/csrf | node -e "process.stdin.on('data', d => process.stdout.write(JSON.parse(d).csrfToken))")
for p in kakao google; do
  curl -s -b "$JAR" -o /dev/null -w "%{redirect_url}\n" -X POST "http://localhost:3000/api/auth/signin/$p" \
    --data-urlencode "csrfToken=$CSRF" --data-urlencode "callbackUrl=/my" \
    | sed -E 's/(client_id=)[^&]*/\1<가림>/; s/(code_challenge=|state=|nonce=)[^&]*/\1…/g'
done
rm -f "$JAR"
```

Expected:
- 카카오: `https://kauth.kakao.com/oauth/authorize?…`로 가고 `redirect_uri=http%3A%2F%2Flocalhost%3A3000%2Fapi%2Fauth%2Fcallback%2Fkakao`가 있다. `scope` 값은 비어 있다.
- 구글: `https://accounts.google.com/o/oauth2/v2/auth?…`로 가고 `scope=openid`, `redirect_uri=http%3A%2F%2Flocalhost%3A3000%2Fapi%2Fauth%2Fcallback%2Fgoogle`가 있다.

Aside로 `/login`을 열어 버튼을 하나씩 누른다. 카카오 로그인 화면(계정 입력)과 구글 로그인 화면이 뜨면 된다. 카카오의 `KOE…` 오류 화면이나 구글의 `redirect_uri_mismatch`가 뜨면 등록한 주소와 다른 것이다.

- [x] **Step 4: 실제 로그인 (운영자)**

운영자가 브라우저에서 한 번씩 로그인한다. 구글은 게시 상태가 '테스트'라 콘솔 `Audience`의 테스트 사용자에 운영자 계정이 들어 있어야 한다.

> 실행: 운영자 승인을 받아 Aside 브라우저에 로그인돼 있던 운영자의 카카오·구글 계정으로 Claude가 동의 버튼까지 눌러 확인했다. 구글은 테스트 사용자를 새로 넣지 않아도 그 계정으로 로그인됐다.

1. `http://localhost:3000/login` → 카카오 로그인 → 동의 화면에 "회원번호"만 나온다 → `/my`에 "아직 신청한 구획이 없습니다"가 뜬다.
2. 로그아웃 → 홈으로 간다. `/my`를 다시 열면 로그인으로 보내진다.
3. 구글로 같은 순서를 본다. 동의 화면에 이름·이메일 항목이 없어야 한다.
4. 로그인한 채로 `http://localhost:3000/admin`을 연다 → 어드민 로그인 화면으로 보내진다.
5. `scripts/check-db.ts`의 `설정` 조회 앞에 아래를 넣고 `pnpm tsx scripts/check-db.ts`를 돌린다. 카카오 1명, 구글 1명이 나오면 된다. `users`에 저장되는 값은 로그인 수단과 회원 번호뿐이다.

```ts
  const members = await c.execute(
    'SELECT provider, COUNT(*) AS cnt FROM users GROUP BY provider ORDER BY provider'
  )
  console.log('회원 (로그인 수단별):', members.rows)
```

- [x] **Step 5: 문서 정리**

- 이 문서: 맨 위 상태 줄, 체크 표시, 구현하면서 계획과 달라진 점.
- 계획서 10장: 2단계 완료, 3단계를 시작할 때 알아 둘 것.
- 설계서 16장: '아직 확인하지 못한 것' 표에서 확인된 항목을 위로 옮긴다(쿠키 분리, 구글 `openid`, 카카오 연결 해제 웹훅 판단).
- CLAUDE.md: 기술 스택의 Auth 줄, 개편 진행 상태.

---

## 실행 결과 (2026-12-07)

**확인한 것**

| 확인 | 결과 |
|---|---|
| `pnpm test` | 11개 파일, 66개 통과 (1단계 23개 + 이번 43개) |
| `pnpm typecheck`, `pnpm lint`, `pnpm build` | 통과. 린트 경고 5개는 전부터 있던 것이다(공지 편집기, `scripts/bank-check`) |
| 로컬 서버에 실제 토큰을 보낸 결과 | 회원 쿠키 → 어드민 API 401, 어드민 화면 307. 회원 토큰을 어드민 쿠키 이름에 넣어도 401. 역할이 member인 어드민 토큰도 401. 어드민 쿠키 → 어드민 API 200, `/my`는 307. 회원 쿠키로 어드민 설정 변경(POST)도 401 |
| `/api/admin/auth/csrf`의 CSRF 쿠키 | 1개 (전에는 2개) |
| 어드민 로그인 (브라우저, 임시 비밀번호) | 틀린 비밀번호 안내와 ID 유지, 로그인, `callbackUrl` 따라가기, 사이드바·모바일 로그아웃이 모두 된다. 브라우저가 `/api/…`를 부르지 않는다 |
| 카카오·구글로 넘어가는 주소 | 카카오는 `scope`가 비어 있고 구글은 `scope=openid`다. Redirect URI가 등록한 값과 같다 |
| 로그인 화면 (브라우저) | 버튼 두 개와 안내 한 줄. 카카오 버튼 → "여월농장 서비스 이용을 위해 회원번호가 제공됩니다" 동의 화면. 구글 버튼 → "Choose an account to continue to 여월농장" 계정 선택 화면. 오류 화면은 뜨지 않았다 |
| 카카오톡 안 브라우저 | 구글 버튼 대신 안내 문구와 '다른 브라우저로 열기'(`kakaotalk://web/openExternal?url=…`)가 나온다 |
| 카카오 실제 로그인 (로컬) | 동의 화면에 "회원번호가 제공됩니다"만 나온다. 동의 → `/my`. 세션에는 `role`과 `userId`만 있다. 회원인 채로 `/admin`은 어드민 로그인으로, `/api/admin/announcements`는 401. 로그아웃 → 홈, `/my`는 다시 로그인으로. 두 번째 로그인은 동의 화면 없이 같은 회원 ID로 돌아온다 |
| 구글 실제 로그인 (로컬) | `openid`만으로 로그인된다. 동의 화면의 항목은 "Associate you with your personal info on Google" 하나다(이름·이메일 항목이 없다). 나머지는 카카오와 같다 |
| 로컬 DB의 `users` | 카카오 1명, 구글 1명. 로그인 수단과 회원 번호만 들어 있다 |
| Netlify 환경변수 | `NEXTAUTH_URL`이 `https://yeowolfarm.netlify.app`이라 실제 사이트에서는 쿠키가 `__Secure-yeowol.member-session`으로 나간다. 로그인 키 4개와 `NEXTAUTH_SECRET`이 들어 있다 |

**구현하면서 계획과 달라진 점**

- **회원 세션 콜백이 토큰의 역할을 확인한다.** 처음 쓴 코드는 회원 쿠키로 풀린 토큰이면 역할을 보지 않고 `member` 세션을 내보냈다. "회원 쿠키로 풀리는 토큰이어도 역할이 member가 아니면 회원이 아니다" 테스트가 이것을 잡았다. 위 작업 5의 코드는 고친 것이다.
- **`MemberToken`은 `interface`가 아니라 `type`이다.** `interface`는 Auth.js의 토큰 타입에 넣을 수 없어 타입 검사가 실패했다.
- **`lib/safe-next.ts`는 정규식 대신 글자 코드를 본다.** 역슬래시와 제어 문자를 정규식으로 쓰면 셸을 거쳐 파일을 만들 때 역슬래시가 줄어들어 깨졌다.
- **임시 비밀번호 해시는 `$`를 `\$`로 바꿔 넘긴다.** 작업 3의 7번에 적었다.
- **토큰을 만드는 확인 명령은 임시 파일로 돌린다.** `tsx -e`에 `await`를 쓰면 아무것도 찍지 않고 끝나서, 빈 쿠키로 확인한 결과가 한 번 나왔다(전부 401·307이라 그럴듯해 보였다). 토큰 길이를 먼저 보게 고쳤다.

**남은 것**

없다. 구글의 `Publish app`은 배포 때 누른다(설계서 14장). 그 전에는 테스트 사용자와 프로젝트 소유 계정만 구글로 로그인된다.

**이번에 알게 된 것**

- **실제 사이트의 어드민 로그인 화면은 지금 동작하지 않는다.** 폼이 `/api/auth/providers`(404)를 부르고 멈춘다. 이번 단계에서 고쳤지만 배포 전까지 실제 사이트는 그대로다. 그때까지 어드민에 들어가려면 `/api/admin/auth/csrf`로 토큰을 받아 `/api/admin/auth/callback/credentials`에 직접 보내는 방법뿐이다(2026-12-07에 모집을 끌 때 쓴 방법).

## 이번 단계에서 하지 않는 것

| 항목 | 언제 |
|---|---|
| 헤더의 '내 텃밭' 링크, 죽은 링크(`/apply/status`) 정리 | 7단계 (문구·헤더·푸터) |
| `/my`의 신청 내용·입금 안내·취소, `requireMember()` API 가드 | 3단계 |
| 화면 테스트용 시험 로그인(`E2E_TEST_LOGIN=1`) | 3단계에서 화면 테스트를 쓸 때 |
| 카카오 연결 해제 웹훅 | 받지 않는다. 카카오에서 받아 저장하는 것이 회원번호뿐이라 연결을 끊어도 지울 정보가 없다. 다시 로그인하면 같은 회원번호로 같은 계정이 된다. 처리방침을 쓸 때(7단계) 다시 본다 |
| 어드민 로그인 잠금(5회 실패 시 잠금) | 1차 보고서의 남은 과제. 설계서 3.1·5장 범위 밖이다 |
| 구글 콘솔의 `Publish app` | 배포 때 (설계서 14장) |
