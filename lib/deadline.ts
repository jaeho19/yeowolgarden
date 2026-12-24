/**
 * 입금 기한과 한국 시각 표기. DB를 모르는 순수 함수다.
 * 한국은 서머타임이 없어 +9시간 고정으로 계산한다.
 *
 * 참고: docs/02-design/features/site-renewal-2027.design.md 6.3
 */
const KST_OFFSET_MS = 9 * 60 * 60 * 1000
const DAY_MS = 24 * 60 * 60 * 1000
const WEEKDAYS = ['일', '월', '화', '수', '목', '금', '토'] as const

/** 입금 기한은 신청일을 포함해 3일째 되는 날의 밤 12시다 */
export const PAYMENT_DAYS = 3

/** 입금 기한. 한국 시각으로 신청일 + 2일의 마지막 순간(23:59:59.999)이다. */
export function paymentDueAt(appliedAt: Date): Date {
  const kstMs = appliedAt.getTime() + KST_OFFSET_MS
  const kstDayStart = Math.floor(kstMs / DAY_MS) * DAY_MS
  return new Date(kstDayStart + PAYMENT_DAYS * DAY_MS - 1 - KST_OFFSET_MS)
}

export function isOverdue(dueAt: Date, now: Date): boolean {
  return now.getTime() > dueAt.getTime()
}

/** 한국 날짜로 같은 날인가 */
export function isSameKstDay(a: Date, b: Date): boolean {
  const day = (date: Date) => Math.floor((date.getTime() + KST_OFFSET_MS) / DAY_MS)
  return day(a) === day(b)
}

function kstParts(date: Date) {
  const kst = new Date(date.getTime() + KST_OFFSET_MS)
  return {
    month: kst.getUTCMonth() + 1,
    day: kst.getUTCDate(),
    weekday: WEEKDAYS[kst.getUTCDay()],
    hour: kst.getUTCHours(),
    minute: kst.getUTCMinutes(),
  }
}

/** "2월 3일(수)" */
export function formatDateKo(date: Date): string {
  const { month, day, weekday } = kstParts(date)
  return `${month}월 ${day}일(${weekday})`
}

/** "오전 10시", "오후 2시 30분" */
export function formatTimeKo(date: Date): string {
  const { hour, minute } = kstParts(date)
  const half = hour < 12 ? '오전' : '오후'
  const hour12 = hour % 12 === 0 ? 12 : hour % 12
  const minutes = minute === 0 ? '' : ` ${minute}분`
  return `${half} ${hour12}시${minutes}`
}

/** "2월 1일(월) 오전 10시", "2월 1일(월) 오후 2시 30분" */
export function formatDateTimeKo(date: Date): string {
  return `${formatDateKo(date)} ${formatTimeKo(date)}`
}

/** 한국 날짜의 연도 */
export function kstYear(date: Date): number {
  return new Date(date.getTime() + KST_OFFSET_MS).getUTCFullYear()
}

/** "3월 31일" (요일 없이) */
export function formatMonthDayKo(date: Date): string {
  const { month, day } = kstParts(date)
  return `${month}월 ${day}일`
}

/** 기한 표기: "2월 3일(수) 밤 12시까지" */
export function formatDueKo(dueAt: Date): string {
  return `${formatDateKo(dueAt)} 밤 12시까지`
}

/** 'YYYY-MM-DD'(한국 날짜)를 그 날 0시의 Date 로 바꾼다. 형식이 다르면 null */
export function parseKstDate(ymd: string): Date | null {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(ymd)) return null
  const date = new Date(`${ymd}T00:00:00+09:00`)
  return Number.isNaN(date.getTime()) ? null : date
}
