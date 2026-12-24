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
