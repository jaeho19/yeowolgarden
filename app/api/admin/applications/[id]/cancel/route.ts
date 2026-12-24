/**
 * POST /api/admin/applications/[id]/cancel — 어드민 취소 (환불 대상 표시)
 * Body: { reason? }
 *
 * 입금 대기·확정 신청을 취소하고 구획을 바로 푼다. 확정이었으면 개장일로 환불 대상을 정한다
 * (개장일 당일까지 환불할 것, 다음 날부터 환불 없음).
 * 200 { plotNumber, refundStatus }
 *
 * 참고: docs/02-design/features/site-renewal-2027.design.md 4.2, 10.2
 */
import { NextResponse } from 'next/server'

import { requireAdmin } from '@/lib/admin-guard'
import { cancelByAdmin } from '@/lib/admin-applications'
import { errorResponse, parseBody } from '@/lib/api'
import { db } from '@/lib/db'
import { adminCancelSchema } from '@/lib/schemas/admin'

export const dynamic = 'force-dynamic'

export async function POST(req: Request, ctx: { params: Promise<{ id: string }> }) {
  const guard = await requireAdmin()
  if (guard instanceof NextResponse) return guard

  const { id } = await ctx.params
  const input = await parseBody(req, adminCancelSchema)
  if (input instanceof NextResponse) return input

  try {
    return NextResponse.json(await cancelByAdmin(db, id, { reason: input.reason }))
  } catch (error) {
    return errorResponse(error)
  }
}
