/**
 * PATCH /api/admin/plots/[id] — 구획 잠그기·풀기, 메모 (어드민)
 * Body: { blocked?, notes? } (하나 이상. 빈 메모는 지우기)
 *
 * 잠그면 '준비 중'이 되어 아무도 신청할 수 없다. 신청이 있는 구획은 잠그지 않는다.
 * 200 { plotNumber, status, notes }
 *
 * 참고: docs/02-design/features/site-renewal-2027.design.md 10.2
 */
import { NextResponse } from 'next/server'

import { requireAdmin } from '@/lib/admin-guard'
import { updatePlot } from '@/lib/admin-plots'
import { errorResponse, parseBody } from '@/lib/api'
import { db } from '@/lib/db'
import { plotPatchSchema } from '@/lib/schemas/admin'

export const dynamic = 'force-dynamic'

export async function PATCH(req: Request, ctx: { params: Promise<{ id: string }> }) {
  const guard = await requireAdmin()
  if (guard instanceof NextResponse) return guard

  const { id } = await ctx.params
  const input = await parseBody(req, plotPatchSchema)
  if (input instanceof NextResponse) return input

  try {
    return NextResponse.json(await updatePlot(db, id, input))
  } catch (error) {
    return errorResponse(error)
  }
}
