import type { Metadata } from 'next'
import type { ReactNode } from 'react'
import Link from 'next/link'
import { redirect } from 'next/navigation'

import { AltDepositorForm } from '@/components/public/AltDepositorForm'
import { CancelApplication } from '@/components/public/CancelApplication'
import { CopyButton } from '@/components/public/CopyButton'
import { LinkButton } from '@/components/public/LinkButton'
import { PlotLocator } from '@/components/public/PlotLocator'
import { PrintButton } from '@/components/public/PrintButton'
import { Button } from '@/components/ui/button'
import {
  MAX_MISSED_CLAIMS,
  countMissedClaims,
  getMyApplication,
  type MyApplication,
} from '@/lib/claims'
import { CORPS } from '@/lib/corps'
import { db } from '@/lib/db'
import {
  formatDateKo,
  formatDateTimeKo,
  formatDueKo,
  isOverdue,
} from '@/lib/deadline'
import { ERRORS } from '@/lib/errors'
import { getMember } from '@/lib/member-guard'
import { formatKrw } from '@/lib/pricing'
import { formatPhone } from '@/lib/schemas/application'
import { readSeason } from '@/lib/season'
import { faqOpeningAnswer, faqRefundAnswer, type SeasonLike } from '@/lib/season-calendar'
import { SITE_ZONES, plotPyeongOf } from '@/lib/site-data'

import { logoutMember } from '../login/actions'

export const metadata: Metadata = {
  title: '내 텃밭',
  robots: { index: false, follow: false },
}

const BIG = 'h-12 px-6 text-lg'
const CONTACT_LINK = 'text-brand-700 underline underline-offset-4'

/**
 * 내 텃밭. 세션의 회원 ID로만 읽는다 (주소로 신청 ID를 받지 않는다).
 *
 * 참고: docs/02-design/features/site-renewal-2027.design.md 6.4
 */
export default async function MyPage() {
  const member = await getMember()
  if (!member) redirect(`/login?next=${encodeURIComponent('/my')}`)

  const now = new Date()
  const season = await readSeason(db, now)
  const [mine, missed] = await Promise.all([
    getMyApplication(db, member.userId, season.seasonYear),
    countMissedClaims(db, member.userId, season.seasonYear),
  ])
  const canApply = missed < MAX_MISSED_CLAIMS

  return (
    <section className="py-12 sm:py-20" aria-labelledby="my-heading">
      <div className="mx-auto max-w-3xl px-4 sm:px-6 lg:px-8">
        <h1
          id="my-heading"
          className="font-heading text-h2 leading-tight font-bold tracking-tight text-foreground"
        >
          내 텃밭
        </h1>

        <div className="mt-10">
          {!mine && <Empty canApply={canApply} />}
          {mine?.application.status === 'PENDING_PAYMENT' && (
            <Pending mine={mine} now={now} />
          )}
          {mine?.application.status === 'CONFIRMED' && (
            <Confirmed mine={mine} season={season} />
          )}
          {mine?.application.status === 'RELEASED' && (
            <Released mine={mine} canApply={canApply} />
          )}
          {mine?.application.status === 'CANCELLED' && (
            <Cancelled mine={mine} canApply={canApply} />
          )}
        </div>

        <form action={logoutMember} className="mt-14 print:hidden">
          <Button type="submit" variant="outline" className="h-11 px-4 text-base">
            로그아웃
          </Button>
        </form>
      </div>
    </section>
  )
}

/** 상태 라벨, 구획 번호, 위치 약도 */
function PlotHeading({ mine, label }: { mine: MyApplication; label: string }) {
  const { application } = mine
  const zone = SITE_ZONES.find((z) => z.zone === mine.zone)
  const pyeong = plotPyeongOf(application.plotNumber)

  return (
    <div className="flex items-start justify-between gap-6">
      <div>
        <p className="text-sm font-medium text-brand-700">{label}</p>
        <p className="mt-2 font-heading text-h1 leading-[1.2] font-bold tracking-[-0.01em] text-foreground tabular-nums">
          {application.plotNumber}번 구획
        </p>
        <p className="mt-3 text-base text-muted-foreground">
          밭 {mine.zone}
          {zone ? ` · ${zone.name}` : ''}
          {pyeong !== null ? ` · ${pyeong}평` : ''}
        </p>
        <p className="mt-1 text-base text-muted-foreground">
          신청자 {application.applicantName} ·{' '}
          <span className="whitespace-nowrap tabular-nums">
            {formatPhone(application.applicantPhone)}
          </span>
        </p>
        <Link
          href={`/apply?plot=${application.plotNumber}`}
          className={`mt-1 inline-flex min-h-11 items-center text-base print:hidden ${CONTACT_LINK}`}
        >
          지도에서 위치 보기
        </Link>
      </div>
      <PlotLocator
        plotNumber={application.plotNumber}
        className="w-24 shrink-0 sm:w-32"
      />
    </div>
  )
}

function Row({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="flex flex-col gap-1 py-4 sm:flex-row sm:items-center sm:gap-6">
      <dt className="w-24 shrink-0 text-sm text-muted-foreground">{label}</dt>
      <dd className="flex flex-wrap items-center gap-3 text-lg font-medium text-foreground">
        {children}
      </dd>
    </div>
  )
}

function Pending({ mine, now }: { mine: MyApplication; now: Date }) {
  const { application } = mine
  const corp = CORPS[mine.corp]
  const overdue = isOverdue(application.paymentDueAt, now)

  return (
    <>
      <PlotHeading mine={mine} label="입금 대기" />

      {overdue && (
        <p
          role="alert"
          className="mt-6 rounded-md border border-destructive/40 bg-destructive/10 p-4 text-base leading-relaxed text-foreground"
        >
          기한이 지났습니다. 입금하셨다면 다음 확인 때 확정됩니다. 입금 전이라면
          자리가 풀릴 수 있습니다.
        </p>
      )}

      <dl className="mt-8 divide-y divide-border border-y border-border">
        <Row label="입금 계좌">
          <span className="text-xl tracking-tight tabular-nums">
            {corp.bank} {corp.account}
          </span>
          <CopyButton
            text={corp.account.replace(/-/g, '')}
            label="계좌번호 복사"
            className="h-11 px-3 text-base print:hidden"
          />
        </Row>
        <Row label="예금주">{corp.holder}</Row>
        <Row label="금액">
          <span className="tabular-nums">{formatKrw(application.amountKrw)}</span>
        </Row>
        <Row label="입금자명">
          <span className="text-xl tracking-tight">{application.depositorName}</span>
          <CopyButton
            text={application.depositorName}
            label="입금자명 복사"
            className="h-11 px-3 text-base print:hidden"
          />
        </Row>
        <Row label="입금 기한">{formatDueKo(application.paymentDueAt)}</Row>
      </dl>

      <ul className="mt-6 space-y-2 text-base leading-relaxed text-muted-foreground">
        <li>
          입금자명을 위에 적힌 그대로 써 주세요. 이름 뒤의 숫자는 구획
          번호입니다.
        </li>
        <li>
          입금 확인은 2월 1일부터 3일까지는 오전 10시부터 밤 10시까지 한 시간마다, 그 뒤에는
          매일 밤 9시에 합니다.
        </li>
        <li>
          확인되면 이 화면이 &lsquo;확정&rsquo;으로 바뀝니다. 문자는 따로 보내 드리지 않습니다.
        </li>
        <li>여월농장은 전화나 문자로 입금을 요구하지 않습니다.</li>
      </ul>

      <div className="mt-8 space-y-4 print:hidden">
        <AltDepositorForm current={application.altDepositorName} />
        <div className="flex flex-wrap gap-3">
          <PrintButton />
          <CancelApplication plotNumber={application.plotNumber} />
        </div>
      </div>
    </>
  )
}

function Confirmed({ mine, season }: { mine: MyApplication; season: SeasonLike }) {
  return (
    <>
      <PlotHeading mine={mine} label="확정" />
      <p className="mt-8 text-lg leading-relaxed text-foreground">
        {`입금을 확인했습니다. ${season.seasonYear} 시즌 동안 이 자리가 ${mine.application.applicantName} 님의 텃밭입니다.`}
      </p>
      <p className="mt-3 text-base leading-relaxed text-muted-foreground">
        {faqOpeningAnswer(season)}
      </p>
      <div className="mt-8 flex flex-wrap gap-3 print:hidden">
        <PrintButton />
        <LinkButton href="/notice" variant="outline" className="h-11 px-4 text-base">
          공지사항 보기
        </LinkButton>
      </div>
      <p className="mt-6 text-base leading-relaxed text-muted-foreground print:hidden">
        {`${faqRefundAnswer(season)} 확정된 뒤에 취소하려면 `}
        <Link href="/contact" className={CONTACT_LINK}>
          전화 상담 요청
        </Link>
        을 남겨 주세요.
      </p>
    </>
  )
}

function Released({ mine, canApply }: { mine: MyApplication; canApply: boolean }) {
  return (
    <>
      <p className="text-sm font-medium text-soil-600">자리가 풀렸습니다</p>
      <p className="mt-2 font-heading text-h2 leading-tight font-bold tracking-tight text-foreground">
        입금 기한이 지나 {mine.application.plotNumber}번 구획이 풀렸습니다.
      </p>
      <p className="mt-4 text-base leading-relaxed text-muted-foreground">
        입금했는데 자리가 풀렸다면{' '}
        <Link href="/contact" className={CONTACT_LINK}>
          전화 상담 요청
        </Link>
        을 남겨 주세요. 확인해서 연락드립니다.
      </p>
      <Again canApply={canApply} label="다시 고르기" />
    </>
  )
}

function Cancelled({ mine, canApply }: { mine: MyApplication; canApply: boolean }) {
  const { application } = mine

  return (
    <>
      <p className="text-sm font-medium text-soil-600">
        {application.cancelledBy === 'ADMIN'
          ? '신청이 취소됐습니다'
          : '신청을 취소했습니다'}
      </p>
      <p className="mt-2 font-heading text-h2 leading-tight font-bold tracking-tight text-foreground">
        {application.plotNumber}번 구획 신청이 취소됐습니다.
      </p>
      {application.cancelledAt && (
        <p className="mt-4 text-base text-muted-foreground">
          취소된 때: {formatDateTimeKo(application.cancelledAt)}
        </p>
      )}
      {application.refundStatus === 'DUE' && (
        <p className="mt-2 text-base text-foreground">환불 진행 중입니다.</p>
      )}
      {application.refundStatus === 'DONE' && (
        <p className="mt-2 text-base text-foreground">
          환불 완료
          {application.refundedAt
            ? ` (${formatDateKo(application.refundedAt)})`
            : ''}
        </p>
      )}
      <Again canApply={canApply} label="다시 고르기" />
    </>
  )
}

function Empty({ canApply }: { canApply: boolean }) {
  return (
    <>
      <p className="text-lg font-medium text-foreground">
        아직 신청한 구획이 없습니다.
      </p>
      <p className="mt-2 text-base leading-relaxed text-muted-foreground">
        지도에서 빈 자리를 골라 신청할 수 있습니다.
      </p>
      <Again canApply={canApply} label="자리 고르러 가기" />
    </>
  )
}

/** 다시 신청하러 가는 버튼. 두 번 놓쳤으면 전화 상담 요청으로 안내한다 */
function Again({ canApply, label }: { canApply: boolean; label: string }) {
  if (!canApply) {
    return (
      <p className="mt-6 text-base leading-relaxed text-foreground">
        {ERRORS.TOO_MANY_RELEASES.message}{' '}
        <Link href="/contact" className={CONTACT_LINK}>
          전화 상담 요청하기
        </Link>
      </p>
    )
  }
  return (
    <LinkButton href="/apply" className={`mt-6 ${BIG}`}>
      {label}
    </LinkButton>
  )
}
