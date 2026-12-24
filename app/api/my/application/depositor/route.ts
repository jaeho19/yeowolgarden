/**
 * POST /api/my/application/depositor — "다른 이름으로 입금했어요" (회원)
 * Body: { altDepositorName }  빈 값이면 지운다
 *
 * 세션의 회원 ID로 신청을 찾는다. 입금 대기일 때만 바꿀 수 있다.
 */
import { NextResponse } from 'next/server'

import { errorJson, errorResponse, parseBody } from '@/lib/api'
import { setAltDepositorName } from '@/lib/claims'
import { db } from '@/lib/db'
import { requireMember } from '@/lib/member-guard'
import { rateLimit } from '@/lib/rate-limit'
import { altDepositorSchema } from '@/lib/schemas/application'

export const dynamic = 'force-dynamic'

export async function POST(req: Request) {
  const member = await requireMember()
  if (member instanceof NextResponse) return member

  if (!(await rateLimit(`my:${member.userId}`, { limit: 20, windowSec: 60 }))) {
    return errorJson('RATE_LIMITED')
  }

  const input = await parseBody(req, altDepositorSchema)
  if (input instanceof NextResponse) return input

  const altDepositorName = input.altDepositorName || null
  try {
    await setAltDepositorName(db, member.userId, altDepositorName)
    return NextResponse.json({ altDepositorName })
  } catch (error) {
    return errorResponse(error)
  }
}
