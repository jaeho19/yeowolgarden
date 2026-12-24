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
