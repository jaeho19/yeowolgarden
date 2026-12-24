/**
 * GET /api/plots/status — 구획 번호와 상태 (공개)
 *
 * { open, opensAt, plots: [{ n: 27, s: 'A' }] }
 * 지도 화면이 20초마다, 그리고 화면으로 돌아올 때 다시 부른다.
 */
import { NextResponse } from 'next/server'

import { errorResponse } from '@/lib/api'
import { db } from '@/lib/db'
import { getPlotStatus } from '@/lib/plot-status'

export const dynamic = 'force-dynamic'

export async function GET() {
  try {
    return NextResponse.json(await getPlotStatus(db), {
      headers: { 'Cache-Control': 'no-store' },
    })
  } catch (error) {
    return errorResponse(error)
  }
}
