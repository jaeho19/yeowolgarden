/**
 * POST /api/admin/applications/[id]/allow-reapply — 재신청 허용 (어드민)
 *
 * 두 번 놓쳐 온라인 재신청이 막힌 회원이 문의하면, 그 회원이 다시 신청할 수 있게 한다.
 * 이번 시즌에 놓친 신청을 더는 세지 않는다(운영자 2026-12-08).
 * 200 { plotNumber, waived }
 *
 * 참고: docs/02-design/features/site-renewal-2027.design.md 10.2
 */
import { NextResponse } from 'next/server'

import { allowReapply } from '@/lib/admin-applications'
import { requireAdmin } from '@/lib/admin-guard'
import { errorResponse } from '@/lib/api'
import { db } from '@/lib/db'

export const dynamic = 'force-dynamic'

export async function POST(_req: Request, ctx: { params: Promise<{ id: string }> }) {
  const guard = await requireAdmin()
  if (guard instanceof NextResponse) return guard

  const { id } = await ctx.params
  try {
    return NextResponse.json(await allowReapply(db, id))
  } catch (error) {
    return errorResponse(error)
  }
}
