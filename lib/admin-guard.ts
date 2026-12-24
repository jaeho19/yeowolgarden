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
