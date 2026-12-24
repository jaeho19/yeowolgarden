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
