/**
 * POST /api/admin/callback-requests/mark-called — 발신함으로 표시 (어드민)
 * Body: { ids } — 복사한 요청문에 든 요청
 *
 * 지금도 요청문 대상인 요청만 시도 횟수를 올린다. 오늘 이미 표시한 요청은 건너뛴다.
 * 200 { marked, skipped }
 */
import { NextResponse } from 'next/server'

import { requireAdmin } from '@/lib/admin-guard'
import { errorResponse, parseBody } from '@/lib/api'
import { markCalled } from '@/lib/callbacks'
import { db } from '@/lib/db'
import { markCalledSchema } from '@/lib/schemas/callback'

export const dynamic = 'force-dynamic'

export async function POST(req: Request) {
  const guard = await requireAdmin()
  if (guard instanceof NextResponse) return guard

  const input = await parseBody(req, markCalledSchema)
  if (input instanceof NextResponse) return input

  try {
    return NextResponse.json(await markCalled(db, input.ids))
  } catch (error) {
    return errorResponse(error)
  }
}
