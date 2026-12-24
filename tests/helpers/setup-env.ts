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
