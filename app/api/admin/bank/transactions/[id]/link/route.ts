/**
 * POST /api/admin/bank/transactions/[id]/link — 미매칭 입금을 신청에 연결 (어드민)
 * Body: { applicationId }
 *
 * 입금 대기 신청이면 확정하고, 기한이 지나 해제된 신청이면 되살린다.
 * 200 { plotNumber, revived }
 */
import { NextResponse } from 'next/server'

import { requireAdmin } from '@/lib/admin-guard'
import { errorResponse, parseBody } from '@/lib/api'
import { linkTransaction } from '@/lib/bank/reconcile'
import { db } from '@/lib/db'
import { linkBodySchema } from '@/lib/schemas/bank'

export const dynamic = 'force-dynamic'

export async function POST(
  req: Request,
  ctx: { params: Promise<{ id: string }> }
) {
  const guard = await requireAdmin()
  if (guard instanceof NextResponse) return guard

  const { id } = await ctx.params
  const input = await parseBody(req, linkBodySchema)
  if (input instanceof NextResponse) return input

  try {
    const result = await linkTransaction(db, {
      transactionId: id,
      applicationId: input.applicationId,
    })
    return NextResponse.json(result)
  } catch (error) {
    return errorResponse(error)
  }
}
