import type { Metadata } from 'next'
import { notFound, redirect } from 'next/navigation'

import { ApplyForm } from '@/components/public/ApplyForm'
import { LinkButton } from '@/components/public/LinkButton'
import {
  MAX_MISSED_CLAIMS,
  countMissedClaims,
  getMyApplication,
} from '@/lib/claims'
import { CORPS } from '@/lib/corps'
import { db } from '@/lib/db'
import { formatDueKo, paymentDueAt } from '@/lib/deadline'
import { ERRORS } from '@/lib/errors'
import { SUPPORT_SUMMARY } from '@/lib/farm-purpose'
import { getMember } from '@/lib/member-guard'
import { findPlot } from '@/lib/plot-status'
import { formatKrw, priceOf } from '@/lib/pricing'
import { recruitmentNotice } from '@/lib/recruitment'
import { readSeason } from '@/lib/season'
import { SITE_ZONES, parsePlotParam, plotPyeongOf } from '@/lib/site-data'

export const metadata: Metadata = {
  title: '구획 신청',
  robots: { index: false, follow: false },
}

/** 신청할 수 없을 때 폼 대신 보여 줄 안내 */
interface Blocked {
  message: string
  href: string
  label: string
}

export default async function ApplyPlotPage({
  params,
}: {
  params: Promise<{ plotNumber: string }>
}) {
  const plotNumber = parsePlotParam((await params).plotNumber)
  if (plotNumber === null) notFound()
  const pyeong = plotPyeongOf(plotNumber)
  if (pyeong === null) notFound()

  const member = await getMember()
  if (!member) {
    redirect(`/login?next=${encodeURIComponent(`/apply/${plotNumber}`)}`)
  }

  const now = new Date()
  const season = await readSeason(db, now)
  const [mine, missed, plot] = await Promise.all([
    getMyApplication(db, member.userId, season.seasonYear),
    countMissedClaims(db, member.userId, season.seasonYear),
    findPlot(db, season.seasonYear, plotNumber),
  ])
  if (!plot) notFound()

  // 이미 신청이 있는 사람은 내 텃밭으로 보낸다
  const status = mine?.application.status
  if (status === 'PENDING_PAYMENT' || status === 'CONFIRMED') redirect('/my')

  const zone = SITE_ZONES.find((z) => z.zone === plot.zone)
  const notice = recruitmentNotice(season.recruitment, now)
  const backToMap = { href: '/apply', label: '자리 둘러보기' }

  let blocked: Blocked | null = null
  if (notice) {
    blocked = { message: notice, ...backToMap }
  } else if (missed >= MAX_MISSED_CLAIMS) {
    blocked = {
      message: ERRORS.TOO_MANY_RELEASES.message,
      href: '/contact',
      label: '전화 상담 요청하기',
    }
  } else if (plot.status !== 'AVAILABLE') {
    blocked = {
      message: `${plotNumber}번 구획은 다른 분이 먼저 신청했습니다.`,
      href: '/apply',
      label: '다른 자리 고르기',
    }
  }

  return (
    <section className="py-10 sm:py-16" aria-labelledby="apply-plot-heading">
      <div className="mx-auto max-w-xl px-4 sm:px-6">
        <p className="text-sm font-medium text-brand-700">
          {season.seasonYear} 시즌 참여 신청
        </p>
        <h1
          id="apply-plot-heading"
          className="mt-3 font-heading text-h2 leading-[1.2] font-bold tracking-[-0.01em] text-foreground tabular-nums"
        >
          {plotNumber}번 구획 신청
        </h1>

        <dl className="mt-6 divide-y divide-border border-y border-border text-base">
          <div className="flex gap-4 py-3">
            <dt className="w-20 shrink-0 text-muted-foreground">위치</dt>
            <dd className="text-foreground">
              밭 {plot.zone}
              {zone ? ` · ${zone.name}` : ''}
            </dd>
          </div>
          <div className="flex gap-4 py-3">
            <dt className="w-20 shrink-0 text-muted-foreground">면적</dt>
            <dd className="text-foreground">{pyeong}평</dd>
          </div>
          <div className="flex gap-4 py-3">
            <dt className="w-20 shrink-0 text-muted-foreground">체험비</dt>
            <dd className="text-foreground tabular-nums">
              {`${formatKrw(priceOf(pyeong))} (한 시즌)`}
            </dd>
          </div>
          <div className="flex gap-4 py-3">
            <dt className="w-20 shrink-0 text-muted-foreground">지원</dt>
            <dd className="text-foreground">{SUPPORT_SUMMARY}</dd>
          </div>
          {/* 구획을 운영하는 법인이 참여 계약의 상대이고 입금도 그 법인 계좌로 받는다(약관 제1조) */}
          <div className="flex gap-4 py-3">
            <dt className="w-20 shrink-0 text-muted-foreground">받는 곳</dt>
            <dd className="text-foreground">{CORPS[plot.corp].name}</dd>
          </div>
        </dl>

        {blocked ? (
          <div className="mt-8">
            <p role="alert" className="text-lg leading-relaxed text-foreground">
              {blocked.message}
            </p>
            <LinkButton href={blocked.href} className="mt-6 h-12 px-6 text-lg">
              {blocked.label}
            </LinkButton>
          </div>
        ) : (
          <>
            {/* 문장을 문자열 하나로 둔다. JSX 에 나눠 쓰면 띄어쓰기가 빠지는 자리가 생긴다 */}
            <p className="mt-6 text-base leading-relaxed text-muted-foreground">
              {`신청하면 이 자리가 임시로 잡힙니다. 지금 신청하면 ${formatDueKo(paymentDueAt(now))} 입금하면 됩니다. 입금 계좌는 신청한 뒤 ‘내 텃밭’에 나옵니다.`}
            </p>
            <p className="mt-2 text-base leading-relaxed text-muted-foreground">
              {missed > 0
                ? '이미 한 번 신청을 취소했거나 입금 기한을 넘겼습니다. 한 번 더 그러면 온라인으로 신청할 수 없습니다.'
                : '신청을 취소하거나 입금 기한을 넘긴 것이 두 번이 되면 온라인으로 다시 신청할 수 없습니다.'}
            </p>
            <div className="mt-8">
              <ApplyForm plotNumber={plotNumber} />
            </div>
          </>
        )}
      </div>
    </section>
  )
}
