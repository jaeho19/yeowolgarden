/**
 * POST /api/my/application/cancel — 입금 전의 내 신청 취소 (회원)
 *
 * 본문이 없다. 세션의 회원 ID로 신청을 찾는다. 구획이 바로 풀린다.
 */
import { NextResponse } from 'next/server'

import { errorJson, errorResponse } from '@/lib/api'
import { cancelOwnApplication } from '@/lib/claims'
import { db } from '@/lib/db'
import { requireMember } from '@/lib/member-guard'
import { rateLimit } from '@/lib/rate-limit'

export const dynamic = 'force-dynamic'

export async function POST() {
  const member = await requireMember()
  if (member instanceof NextResponse) return member

  if (!(await rateLimit(`my:${member.userId}`, { limit: 20, windowSec: 60 }))) {
    return errorJson('RATE_LIMITED')
  }

  try {
    const result = await cancelOwnApplication(db, member.userId)
    return NextResponse.json({ plotNumber: result.plotNumber })
  } catch (error) {
    return errorResponse(error)
  }
}
