/**
 * POST /api/admin/applications/release-overdue — 기한 지난 미입금 일괄 해제 (어드민)
 * Body: { applicationIds }  화면에 보인 신청들
 *
 * 그중 지금도 조건이 맞는 것만 푼다: 입금 대기, 기한 지남, 두 계좌가 모두 그 기한
 * 뒤에 반영됨, 처리 안 된 입금의 후보가 아님.
 * 200 { released: [구획 번호], skipped }
 */
import { NextResponse } from 'next/server'

import { requireAdmin } from '@/lib/admin-guard'
import { errorResponse, parseBody } from '@/lib/api'
import { releaseOverdue } from '@/lib/bank/reconcile'
import { db } from '@/lib/db'
import { releaseBodySchema } from '@/lib/schemas/bank'

export const dynamic = 'force-dynamic'

export async function POST(req: Request) {
  const guard = await requireAdmin()
  if (guard instanceof NextResponse) return guard

  const input = await parseBody(req, releaseBodySchema)
  if (input instanceof NextResponse) return input

  try {
    return NextResponse.json(await releaseOverdue(db, input.applicationIds))
  } catch (error) {
    return errorResponse(error)
  }
}
