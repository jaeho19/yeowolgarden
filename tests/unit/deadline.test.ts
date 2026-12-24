import { describe, expect, it } from 'vitest'

import {
  formatDateKo,
  formatDateTimeKo,
  formatDueKo,
  isOverdue,
  isSameKstDay,
  parseKstDate,
  paymentDueAt,
} from '@/lib/deadline'

const at = (iso: string) => new Date(iso)

describe('paymentDueAt', () => {
  it.each([
    // 설계서 6.3의 표
    ['2027-02-01T10:05:00+09:00', '2027-02-03T23:59:59.999+09:00'],
    ['2027-02-01T23:59:59.999+09:00', '2027-02-03T23:59:59.999+09:00'],
    ['2027-02-02T00:01:00+09:00', '2027-02-04T23:59:59.999+09:00'],
    // 자정 정각은 새 날이다
    ['2027-02-02T00:00:00+09:00', '2027-02-04T23:59:59.999+09:00'],
    // 달과 해가 넘어간다
    ['2027-02-27T15:00:00+09:00', '2027-03-01T23:59:59.999+09:00'],
    ['2027-12-30T09:00:00+09:00', '2028-01-01T23:59:59.999+09:00'],
  ])('%s 에 신청하면 기한은 %s', (applied, due) => {
    expect(paymentDueAt(at(applied)).toISOString()).toBe(at(due).toISOString())
  })

  it('UTC로는 전날이어도 한국 날짜로 센다', () => {
    // 한국 2/1 00:30 = UTC 1/31 15:30
    expect(paymentDueAt(at('2027-01-31T15:30:00Z')).toISOString()).toBe(
      '2027-02-03T14:59:59.999Z'
    )
  })
})

describe('isOverdue', () => {
  const due = paymentDueAt(at('2027-02-01T10:05:00+09:00'))

  it('기한의 마지막 순간까지는 지나지 않았다', () => {
    expect(isOverdue(due, at('2027-02-03T23:59:59.999+09:00'))).toBe(false)
  })

  it('다음 날 0시부터 지났다', () => {
    expect(isOverdue(due, at('2027-02-04T00:00:00+09:00'))).toBe(true)
  })
})

describe('한국 시각 표기', () => {
  it('기한은 날짜와 요일, "밤 12시까지"로 쓴다', () => {
    const due = paymentDueAt(at('2027-02-01T10:05:00+09:00'))
    expect(formatDueKo(due)).toBe('2월 3일(수) 밤 12시까지')
  })

  it('날짜는 한국 날짜로 쓴다', () => {
    expect(formatDateKo(at('2027-01-31T15:30:00Z'))).toBe('2월 1일(월)')
  })

  it('시각은 오전·오후로 쓰고 0분은 뺀다', () => {
    expect(formatDateTimeKo(at('2027-02-01T10:00:00+09:00'))).toBe(
      '2월 1일(월) 오전 10시'
    )
    expect(formatDateTimeKo(at('2027-02-01T14:30:00+09:00'))).toBe(
      '2월 1일(월) 오후 2시 30분'
    )
    expect(formatDateTimeKo(at('2027-02-01T12:00:00+09:00'))).toBe(
      '2월 1일(월) 오후 12시'
    )
    expect(formatDateTimeKo(at('2027-02-01T00:05:00+09:00'))).toBe(
      '2월 1일(월) 오전 12시 5분'
    )
  })
})

describe('parseKstDate', () => {
  it('YYYY-MM-DD를 한국 날짜의 0시로 읽는다', () => {
    const date = parseKstDate('2027-03-06')
    expect(date?.toISOString()).toBe('2027-03-05T15:00:00.000Z')
    expect(date && formatDateKo(date)).toBe('3월 6일(토)')
  })

  it('형식이 다르면 null', () => {
    expect(parseKstDate('3월 초')).toBeNull()
    expect(parseKstDate('2027-3-6')).toBeNull()
    expect(parseKstDate('')).toBeNull()
  })
})

describe('isSameKstDay', () => {
  it('한국 날짜로 같은 날인지 본다', () => {
    expect(isSameKstDay(at('2026-12-08T00:00:00+09:00'), at('2026-12-08T23:59:59+09:00'))).toBe(true)
    // UTC로는 같은 날이지만 한국으로는 12/8 밤 11시 30분과 12/9 0시 10분이다
    expect(isSameKstDay(at('2026-12-08T14:30:00Z'), at('2026-12-08T15:10:00Z'))).toBe(false)
  })
})
