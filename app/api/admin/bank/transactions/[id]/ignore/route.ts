/**
 * POST /api/admin/bank/transactions/[id]/ignore — 참여 신청과 무관한 입금으로 표시 (어드민)
 *
 * 퇴비 대금처럼 신청과 상관없는 입금이다. 목록에서 빠지고 다시 대조하지 않는다.
 * 200 { ok: true }
 */
import { NextResponse } from 'next/server'

import { requireAdmin } from '@/lib/admin-guard'
import { errorResponse } from '@/lib/api'
import { ignoreTransaction } from '@/lib/bank/reconcile'
import { db } from '@/lib/db'

export const dynamic = 'force-dynamic'

export async function POST(
  _req: Request,
  ctx: { params: Promise<{ id: string }> }
) {
  const guard = await requireAdmin()
  if (guard instanceof NextResponse) return guard

  const { id } = await ctx.params
  try {
    await ignoreTransaction(db, id)
    return NextResponse.json({ ok: true })
  } catch (error) {
    return errorResponse(error)
  }
}
