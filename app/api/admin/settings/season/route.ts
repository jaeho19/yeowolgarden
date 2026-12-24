/**
 * POST /api/admin/settings/season — 접수 시작 시각, 환불 마감일, 개장일 (어드민)
 * Body: { opensAt: 'YYYY-MM-DDTHH:mm', refundDeadline: 'YYYY-MM-DD' | '', seasonOpenDate: 'YYYY-MM-DD' | '' }
 *   (한국 시각. 빈 날짜는 미정)
 *
 * 환불 마감일 당일까지의 확정 취소는 환불할 것, 다음 날 0시부터는 환불 없음.
 * 개장일은 '내 텃밭'과 안내 화면에 나오는 날짜다.
 * 200 { opensAt, seasonOpenDate, refundDeadline }
 *
 * 참고: docs/02-design/features/site-renewal-2027.design.md 4.1, 10.3
 */
import { NextResponse } from 'next/server'

import { requireAdmin } from '@/lib/admin-guard'
import { errorResponse, parseBody } from '@/lib/api'
import { db } from '@/lib/db'
import { kstLocalToIso, seasonScheduleSchema } from '@/lib/schemas/admin'
import { updateSeasonSchedule } from '@/lib/season'

export const dynamic = 'force-dynamic'

export async function POST(req: Request) {
  const guard = await requireAdmin()
  if (guard instanceof NextResponse) return guard

  const input = await parseBody(req, seasonScheduleSchema)
  if (input instanceof NextResponse) return input

  try {
    return NextResponse.json(
      await updateSeasonSchedule(db, {
        opensAt: kstLocalToIso(input.opensAt),
        seasonOpenDate: input.seasonOpenDate === '' ? null : input.seasonOpenDate,
        refundDeadline: input.refundDeadline === '' ? null : input.refundDeadline,
      })
    )
  } catch (error) {
    return errorResponse(error)
  }
}
