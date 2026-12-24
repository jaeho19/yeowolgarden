/**
 * POST /api/admin/callback-requests — 요청 직접 등록 (어드민)
 * Body: { name?, phone, preferredTime?, category, question?, consent }
 *
 * 운영자가 받은 전화나 현장에서 번호를 받아 넣는다. 이름과 문의는 비워도 되고 집 전화도 받는다.
 * 같은 번호의 처리 전 요청이 있으면 덧붙인다.
 * 201 { id, appended }
 *
 * 참고: docs/02-design/features/site-renewal-2027.design.md 8.2
 */
import { NextResponse } from 'next/server'

import { requireAdmin } from '@/lib/admin-guard'
import { errorResponse, parseBody } from '@/lib/api'
import { saveCallbackRequest } from '@/lib/callbacks'
import { db } from '@/lib/db'
import { adminCallbackSchema } from '@/lib/schemas/callback'

export const dynamic = 'force-dynamic'

export async function POST(req: Request) {
  const guard = await requireAdmin()
  if (guard instanceof NextResponse) return guard

  const input = await parseBody(req, adminCallbackSchema)
  if (input instanceof NextResponse) return input

  try {
    const result = await saveCallbackRequest(
      db,
      {
        name: input.name,
        phone: input.phone,
        preferredTime: input.preferredTime,
        category: input.category,
        question: input.question,
      },
      'ADMIN'
    )
    return NextResponse.json(result, { status: 201 })
  } catch (error) {
    return errorResponse(error)
  }
}
