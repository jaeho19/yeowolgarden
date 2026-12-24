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
