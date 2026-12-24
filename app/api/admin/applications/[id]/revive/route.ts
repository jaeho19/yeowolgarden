/**
 * POST /api/admin/applications/[id]/revive — 해제된 신청을 되살려 확정 (어드민)
 *
 * 해제 뒤 늦게 입금했고 자리가 아직 비어 있을 때 쓴다.
 * 입금 행이 미매칭 목록에 있으면 그 입금의 '신청 연결'을 쓴다 (되살리기까지 한다).
 * 200 { plotNumber }
 */
import { NextResponse } from 'next/server'

import { requireAdmin } from '@/lib/admin-guard'
import { errorResponse } from '@/lib/api'
import { reviveApplication } from '@/lib/bank/reconcile'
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
    return NextResponse.json(await reviveApplication(db, id))
  } catch (error) {
    return errorResponse(error)
  }
}
