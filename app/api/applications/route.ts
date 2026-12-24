/**
 * POST /api/applications — 임시 확보 (회원)
 * Body: { plotNumber, name, phone, termsAgreed, privacyAgreed }
 *
 * 201 { plotNumber, paymentDueAt }
 * 409 PLOT_TAKEN 이면 error.nearby 에 가까운 빈 구획 번호가 붙는다(같은 크기만).
 */
import { NextResponse } from 'next/server'

import { errorJson, errorResponse, parseBody } from '@/lib/api'
import { claimPlot } from '@/lib/claims'
import { db } from '@/lib/db'
import { DomainError } from '@/lib/errors'
import { requireMember } from '@/lib/member-guard'
import { nearbyAvailablePlots } from '@/lib/plot-status'
import { rateLimit } from '@/lib/rate-limit'
import { applyInputSchema } from '@/lib/schemas/application'

export const dynamic = 'force-dynamic'

export async function POST(req: Request) {
  const member = await requireMember()
  if (member instanceof NextResponse) return member

  if (!(await rateLimit(`apply:${member.userId}`, { limit: 10, windowSec: 60 }))) {
    return errorJson('RATE_LIMITED')
  }

  const input = await parseBody(req, applyInputSchema)
  if (input instanceof NextResponse) return input

  try {
    const result = await claimPlot(db, {
      userId: member.userId,
      plotNumber: input.plotNumber,
      name: input.name,
      phone: input.phone,
    })
    return NextResponse.json(
      {
        plotNumber: result.plotNumber,
        paymentDueAt: result.paymentDueAt.toISOString(),
      },
      { status: 201 }
    )
  } catch (error) {
    if (error instanceof DomainError && error.code === 'PLOT_TAKEN') {
      const nearby = await nearbyAvailablePlots(db, input.plotNumber).catch(() => [])
      return errorJson('PLOT_TAKEN', error.message, { nearby })
    }
    return errorResponse(error)
  }
}
