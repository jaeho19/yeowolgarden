/**
 * POST /api/admin/applications/[id]/refund-done — 환불 완료 (어드민)
 *
 * 환불할 것으로 표시된 신청을 환불 완료로 바꾼다. 돈은 운영자가 은행에서 직접 돌려준다.
 * 200 { plotNumber }
 *
 * 참고: docs/02-design/features/site-renewal-2027.design.md 10.2
 */
import { NextResponse } from 'next/server'

import { requireAdmin } from '@/lib/admin-guard'
import { markRefundDone } from '@/lib/admin-applications'
import { errorResponse } from '@/lib/api'
import { db } from '@/lib/db'

export const dynamic = 'force-dynamic'

export async function POST(_req: Request, ctx: { params: Promise<{ id: string }> }) {
  const guard = await requireAdmin()
  if (guard instanceof NextResponse) return guard

  const { id } = await ctx.params
  try {
    return NextResponse.json(await markRefundDone(db, id))
  } catch (error) {
    return errorResponse(error)
  }
}
