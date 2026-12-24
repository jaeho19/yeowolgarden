/**
 * 시즌 날짜(접수 시작, 환불 마감, 개장, 시즌 끝)와 날짜가 든 안내 문장. DB를 모르는 순수 함수다.
 * 화면은 readSeason() 결과를 넘긴다. 날짜는 어드민 설정에서 오므로, 환불 판정(lib/refund.ts)과
 * 약관·FAQ 문장이 늘 같은 날짜를 쓴다.
 *
 * 문장은 운영 가이드라인(docs/05-guide/farm-operating-guideline.md) 1·2·4장(약관, 평서체)과
 * 11장(FAQ, 존댓말)에서 옮겼다. 설정이 시드 기본값이면 가이드라인과 글자까지 같다
 * (tests/unit/guide-copy.test.ts). 날짜가 비어 있으면 '정해지면 공지사항으로 알린다'고 쓴다.
 */
import {
  formatDateKo,
  formatDateTimeKo,
  formatMonthDayKo,
  formatTimeKo,
  kstYear,
  parseKstDate,
} from '@/lib/deadline'
import { refundCutoffOf } from '@/lib/refund'
import type { Season } from '@/lib/season'

export type SeasonLike = Pick<
  Season,
  'seasonYear' | 'recruitment' | 'seasonOpenDate' | 'refundDeadline'
>

/** 시즌이 끝나는 날 (운영자 2026-12-08: 11월 30일). 해마다 같다 */
export const SEASON_END_MONTH_DAY = '11-30'

export function seasonEndDate(seasonYear: number): string {
  return `${seasonYear}-${SEASON_END_MONTH_DAY}`
}

/** "2027년 3월 31일(수)" */
export function formatFullDateKo(date: Date): string {
  return `${kstYear(date)}년 ${formatDateKo(date)}`
}

/** "2027년 3월 31일" (요일 없이) */
export function formatYmdKo(date: Date): string {
  return `${kstYear(date)}년 ${formatMonthDayKo(date)}`
}

export interface SeasonDates {
  /** 접수 시작 시각 */
  opensAt: Date | null
  /** 환불 마감일 0시 */
  refundDeadline: Date | null
  /** 환불 마감일 다음 날 0시. 이때부터 환불 없음 */
  refundCutoff: Date | null
  /** 개장일 0시 */
  openDate: Date | null
  /** 시즌 끝나는 날 0시 */
  endDate: Date
}

export function seasonDates(season: SeasonLike): SeasonDates {
  const opensAt = season.recruitment.opensAt ? new Date(season.recruitment.opensAt) : null
  return {
    opensAt: opensAt && Number.isFinite(opensAt.getTime()) ? opensAt : null,
    refundDeadline: season.refundDeadline ? parseKstDate(season.refundDeadline) : null,
    refundCutoff: refundCutoffOf(season.refundDeadline),
    openDate: season.seasonOpenDate ? parseKstDate(season.seasonOpenDate) : null,
    endDate: parseKstDate(seasonEndDate(season.seasonYear)) as Date,
  }
}

/** 앞 날짜와 같은 해면 연도를 빼고 "4월 1일", 아니면 "2028년 1월 1일" */
function sameYearMonthDay(date: Date, base: Date): string {
  return kstYear(date) === kstYear(base) ? formatMonthDayKo(date) : formatYmdKo(date)
}

/* ─────────────────────────────────────────────────────────
 * 약관 (평서체, 가이드라인 1·2·4장)
 * ─────────────────────────────────────────────────────── */

/** "시즌은 2027년 4월 2일(금)에 열고 11월 30일(화)에 끝난다." */
export function termsSeasonLine(season: SeasonLike): string {
  const { openDate, endDate } = seasonDates(season)
  return openDate
    ? `시즌은 ${formatFullDateKo(openDate)}에 열고 ${formatDateKo(endDate)}에 끝난다.`
    : `시즌은 ${formatFullDateKo(endDate)}에 끝난다. 개장일은 정해지면 공지사항으로 알린다.`
}

/** "신청은 2027년 2월 1일(월) 오전 10시부터 받는다. 마감일은 없다. …" */
export function termsOpensLine(season: SeasonLike): string {
  const { opensAt } = seasonDates(season)
  const when = opensAt
    ? `신청은 ${formatFullDateKo(opensAt)} ${formatTimeKo(opensAt)}부터 받는다.`
    : '신청을 받기 시작하는 날은 정해지면 공지사항으로 알린다.'
  return `${when} 마감일은 없다. 빈 구획이 있는 동안 계속 받는다.`
}

/** 환불 조항 (가이드라인 4장). 환불 마감일이 없으면 그동안은 환불한다(lib/refund.ts) */
export function termsRefundRules(season: SeasonLike): string[] {
  const { refundDeadline, refundCutoff } = seasonDates(season)
  if (!refundDeadline || !refundCutoff) {
    return [
      '확정된 신청의 환불 마감일은 정해지면 공지사항으로 알린다. 그때까지 취소하면 전액 환불한다.',
    ]
  }
  return [
    `확정된 신청을 ${formatFullDateKo(refundDeadline)}까지 취소하면 전액 환불한다.`,
    `${formatFullDateKo(refundCutoff)} 0시부터는 환불하지 않는다. 예외는 없다.`,
  ]
}

/* ─────────────────────────────────────────────────────────
 * 자주 묻는 질문 (존댓말, 가이드라인 11장)
 * ─────────────────────────────────────────────────────── */

/** 신청은 언제부터인가요? */
export function faqOpensAnswer(season: SeasonLike): string {
  const { opensAt } = seasonDates(season)
  const when = opensAt
    ? `${formatYmdKo(opensAt)} ${formatTimeKo(opensAt)}부터입니다.`
    : '신청을 받기 시작하는 날은 정해지면 공지사항으로 알려 드립니다.'
  return `${when} 마감일은 없고, 빈 자리가 있는 동안 계속 받습니다.`
}

/** 환불이 되나요? */
export function faqRefundAnswer(season: SeasonLike): string {
  const { refundDeadline, refundCutoff } = seasonDates(season)
  if (!refundDeadline || !refundCutoff) {
    return '환불 마감일은 정해지면 공지사항으로 알려 드립니다. 그때까지 취소하시면 전액 돌려드립니다.'
  }
  return `${formatYmdKo(refundDeadline)}까지 취소하시면 전액 돌려드립니다. ${sameYearMonthDay(refundCutoff, refundDeadline)}부터는 환불하지 않습니다.`
}

/** 개장은 언제인가요? */
export function faqOpeningAnswer(season: SeasonLike): string {
  const { openDate, endDate } = seasonDates(season)
  const until = `${formatMonthDayKo(endDate)}까지 가꾸실 수 있습니다.`
  return openDate
    ? `${formatYmdKo(openDate)}에 엽니다. ${until}`
    : `개장일은 정해지면 공지사항으로 알려 드립니다. ${until}`
}

/* ─────────────────────────────────────────────────────────
 * 일정 표 (홈, 참여 안내)
 * ─────────────────────────────────────────────────────── */

/** "4월 — 11월". 개장일이 없으면 "11월까지" */
export function seasonMonthsLabel(season: SeasonLike): string {
  const { openDate, endDate } = seasonDates(season)
  const endMonth = formatMonthDayKo(endDate).split(' ')[0]
  return openDate ? `${formatMonthDayKo(openDate).split(' ')[0]} — ${endMonth}` : `${endMonth}까지`
}

export interface ScheduleRow {
  label: string
  value: string
}

const LATER = '정해지면 공지사항으로 알려 드립니다'

export function seasonSchedule(season: SeasonLike): ScheduleRow[] {
  const { opensAt, refundDeadline, openDate, endDate } = seasonDates(season)
  return [
    { label: '신청 시작', value: opensAt ? formatDateTimeKo(opensAt) : LATER },
    { label: '환불 마감', value: refundDeadline ? `${formatDateKo(refundDeadline)}까지` : LATER },
    { label: '개장', value: openDate ? formatDateKo(openDate) : LATER },
    { label: '시즌 끝', value: formatDateKo(endDate) },
  ]
}
