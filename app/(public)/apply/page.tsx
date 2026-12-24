import type { Metadata } from 'next'

import { PlotPicker } from '@/components/public/PlotPicker'
import { db } from '@/lib/db'
import { listPlotStatus } from '@/lib/plot-status'
import { PRICE_SENTENCE } from '@/lib/pricing'
import { recruitmentNotice } from '@/lib/recruitment'
import { readSeason } from '@/lib/season'
import { parsePlotListParam, parsePlotParam } from '@/lib/site-data'

export const metadata: Metadata = {
  title: '참여 신청',
  description: `여월농장 치유 텃밭 참여 신청. 지도에서 자리를 고릅니다. 체험비는 ${PRICE_SENTENCE}입니다.`,
}

export const dynamic = 'force-dynamic'

/**
 * 자리 고르기. 로그인 없이 본다.
 *   ?plot=28          28번을 골라 둔 채로 연다
 *   ?near=28,31,45    가까운 빈 구획으로 표시한다 (신청하려던 자리가 먼저 나갔을 때)
 */
export default async function ApplyPage({
  searchParams,
}: {
  searchParams: Promise<{ plot?: string | string[]; near?: string | string[] }>
}) {
  const params = await searchParams
  const now = new Date()
  const season = await readSeason(db, now)
  const plots = await listPlotStatus(db, season.seasonYear)

  return (
    <>
      {/* 휴대폰에서 지도가 첫 화면에 들어오도록 머리 부분을 낮게 둔다 */}
      <section
        className="border-b border-border bg-secondary py-6 sm:py-10"
        aria-labelledby="apply-heading"
      >
        <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
          <p className="text-sm font-medium text-brand-700">
            {season.seasonYear} 시즌 참여 신청
          </p>
          <h1
            id="apply-heading"
            className="mt-2 font-heading text-h2 leading-[1.2] font-bold tracking-[-0.01em] text-foreground sm:mt-3 sm:text-h1"
          >
            자리 고르기
          </h1>
          <p className="mt-2 max-w-[52ch] text-sm leading-relaxed text-muted-foreground sm:mt-4 sm:text-base">
            {`빈 구획을 골라 신청합니다. 체험비는 ${PRICE_SENTENCE}이고 한 분이 한 구획을 신청할 수 있습니다.`}
          </p>
        </div>
      </section>

      <section className="py-5 sm:py-10">
        <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
          <PlotPicker
            initial={{
              open: season.recruitment.open,
              opensAt: season.recruitment.opensAt,
              plots,
            }}
            initialNotice={recruitmentNotice(season.recruitment, now)}
            initialSelected={parsePlotParam(params.plot)}
            highlighted={parsePlotListParam(params.near)}
          />
        </div>
      </section>
    </>
  )
}
