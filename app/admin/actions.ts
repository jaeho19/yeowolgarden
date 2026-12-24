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
