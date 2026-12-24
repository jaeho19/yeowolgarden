/**
 * PATCH /api/admin/callback-requests/[id] — 답, 다음에도 쓰기, 결과 표시 (어드민)
 * Body: { adminAnswer?, reuseAnswer?, status? } (하나 이상)
 *
 * 200 { id, status, adminAnswer, reuseAnswer }
 */
import { NextResponse } from 'next/server'

import { requireAdmin } from '@/lib/admin-guard'
import { errorResponse, parseBody } from '@/lib/api'
import { updateCallbackRequest } from '@/lib/callbacks'
import { db } from '@/lib/db'
import { callbackPatchSchema } from '@/lib/schemas/callback'

export const dynamic = 'force-dynamic'

export async function PATCH(
  req: Request,
  ctx: { params: Promise<{ id: string }> }
) {
  const guard = await requireAdmin()
  if (guard instanceof NextResponse) return guard

  const { id } = await ctx.params
  const input = await parseBody(req, callbackPatchSchema)
  if (input instanceof NextResponse) return input

  try {
    return NextResponse.json(await updateCallbackRequest(db, id, input))
  } catch (error) {
    return errorResponse(error)
  }
}
