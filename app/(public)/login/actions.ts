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
