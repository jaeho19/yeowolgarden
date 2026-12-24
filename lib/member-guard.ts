/**
 * 회원 확인. 서버 컴포넌트와 Route Handler에서 부른다.
 *
 * 회원 세션이고 그 회원이 DB에 있을 때만 회원 ID를 돌려준다.
 * 세션은 30일짜리 토큰이라, 계정을 지운 뒤에도 토큰이 남아 있을 수 있다.
 */
import { NextResponse } from 'next/server'
import { eq } from 'drizzle-orm'

import { users } from '@/db/schema'
import { db } from '@/lib/db'
import { ERRORS } from '@/lib/errors'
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

/**
 * 회원 API 가드. Route Handler 시작 부분에서 부른다.
 *
 *   const member = await requireMember()
 *   if (member instanceof NextResponse) return member
 */
export async function requireMember(): Promise<{ userId: string } | NextResponse> {
  const member = await getMember()
  if (member) return member
  return NextResponse.json(
    { error: { code: 'UNAUTHORIZED', message: ERRORS.UNAUTHORIZED.message } },
    { status: ERRORS.UNAUTHORIZED.status }
  )
}
