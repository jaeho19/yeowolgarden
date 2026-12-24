/**
 * POST /api/callback-requests — 전화 상담 요청 (공개)
 * Body: { name, phone, preferredTime, category, question, consent, website }
 *
 * 201 { ok: true }. 같은 번호의 처리 전 요청이 있으면 덧붙인다.
 * 새로 만들었는지 덧붙였는지, 숨긴 칸(website) 때문에 버렸는지는 응답에 드러내지 않는다
 * (남의 번호에 요청이 있는지 알려 주지 않는다).
 * 접속 주소당 한 시간에 5번. 형식이 틀린 요청은 세지 않는다.
 *
 * 참고: docs/02-design/features/site-renewal-2027.design.md 8.1
 */
import { NextResponse } from 'next/server'

import { errorJson, errorResponse, parseBody } from '@/lib/api'
import { submitCallbackRequest } from '@/lib/callbacks'
import { db } from '@/lib/db'
import { getClientIp, rateLimit } from '@/lib/rate-limit'
import { callbackRequestSchema } from '@/lib/schemas/callback'

export const dynamic = 'force-dynamic'

/** 접속 주소당 한 시간에 받는 요청 수 */
const LIMIT_PER_HOUR = 5

export async function POST(req: Request) {
  const input = await parseBody(req, callbackRequestSchema)
  if (input instanceof NextResponse) return input

  const ip = getClientIp(req)
  if (!(await rateLimit(`callback:${ip}`, { limit: LIMIT_PER_HOUR, windowSec: 60 * 60 }))) {
    return errorJson('RATE_LIMITED')
  }

  try {
    await submitCallbackRequest(db, input)
    return NextResponse.json({ ok: true }, { status: 201 })
  } catch (error) {
    return errorResponse(error)
  }
}
