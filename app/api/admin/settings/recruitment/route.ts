/**
 * POST /api/admin/settings/recruitment — 접수 켜기·끄기 (어드민)
 * Body: { open: boolean }
 *
 * 신청은 스위치가 켜져 있고 접수 시작 시각이 지나야 받는다.
 * 200 { open }
 */
import { NextResponse } from 'next/server'

import { requireAdmin } from '@/lib/admin-guard'
import { errorResponse, parseBody } from '@/lib/api'
import { db } from '@/lib/db'
import { recruitmentToggleSchema } from '@/lib/schemas/admin'
import { setRecruitmentOpen } from '@/lib/season'

export const dynamic = 'force-dynamic'

export async function POST(req: Request) {
  const guard = await requireAdmin()
  if (guard instanceof NextResponse) return guard

  const input = await parseBody(req, recruitmentToggleSchema)
  if (input instanceof NextResponse) return input

  try {
    return NextResponse.json(await setRecruitmentOpen(db, input.open))
  } catch (error) {
    return errorResponse(error)
  }
}
