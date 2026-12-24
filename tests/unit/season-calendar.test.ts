import { describe, expect, it } from 'vitest'

import { formatMonthDayKo, formatTimeKo, kstYear } from '@/lib/deadline'
import {
  faqOpeningAnswer,
  faqOpensAnswer,
  faqRefundAnswer,
  formatFullDateKo,
  formatYmdKo,
  seasonDates,
  seasonEndDate,
  seasonMonthsLabel,
  seasonSchedule,
  termsOpensLine,
  termsRefundRules,
  termsSeasonLine,
  type SeasonLike,
} from '@/lib/season-calendar'

const kst = (iso: string) => new Date(`${iso}+09:00`)

const SEASON: SeasonLike = {
  seasonYear: 2027,
  recruitment: { open: false, opensAt: '2027-02-01T01:00:00.000Z' },
  seasonOpenDate: '2027-04-02',
  refundDeadline: '2027-03-31',
}

const EMPTY: SeasonLike = {
  seasonYear: 2027,
  recruitment: { open: false, opensAt: null },
  seasonOpenDate: null,
  refundDeadline: null,
}

describe('날짜 표기', () => {
  it('한국 시각으로 연도·월·일·요일·시각', () => {
    const date = kst('2027-03-31T00:00:00')
    expect(kstYear(date)).toBe(2027)
    expect(formatFullDateKo(date)).toBe('2027년 3월 31일(수)')
    expect(formatYmdKo(date)).toBe('2027년 3월 31일')
    expect(formatMonthDayKo(date)).toBe('3월 31일')
    expect(formatTimeKo(kst('2027-02-01T10:00:00'))).toBe('오전 10시')
    expect(formatTimeKo(kst('2027-02-01T14:30:00'))).toBe('오후 2시 30분')
    // UTC 로는 12월 31일이지만 한국은 1월 1일
    expect(kstYear(new Date('2027-12-31T15:00:00Z'))).toBe(2028)
  })

  it('시즌 끝은 11월 30일', () => {
    expect(seasonEndDate(2027)).toBe('2027-11-30')
  })
})

describe('seasonDates', () => {
  it('설정의 날짜를 한국 0시로 읽고, 환불 마감 다음 날 0시를 함께 준다', () => {
    const dates = seasonDates(SEASON)
    expect(dates.opensAt?.toISOString()).toBe('2027-02-01T01:00:00.000Z')
    expect(dates.refundDeadline?.getTime()).toBe(kst('2027-03-31T00:00:00').getTime())
    expect(dates.refundCutoff?.getTime()).toBe(kst('2027-04-01T00:00:00').getTime())
    expect(dates.openDate?.getTime()).toBe(kst('2027-04-02T00:00:00').getTime())
    expect(dates.endDate.getTime()).toBe(kst('2027-11-30T00:00:00').getTime())
  })

  it('비어 있으면 null (시즌 끝은 늘 있다)', () => {
    expect(seasonDates(EMPTY)).toMatchObject({
      opensAt: null,
      refundDeadline: null,
      refundCutoff: null,
      openDate: null,
    })
  })
})

describe('약관 문장', () => {
  it('설정 날짜로 만든다', () => {
    expect(termsSeasonLine(SEASON)).toBe('시즌은 2027년 4월 2일(금)에 열고 11월 30일(화)에 끝난다.')
    expect(termsOpensLine(SEASON)).toBe(
      '신청은 2027년 2월 1일(월) 오전 10시부터 받는다. 마감일은 없다. 빈 구획이 있는 동안 계속 받는다.'
    )
    expect(termsRefundRules(SEASON)).toEqual([
      '확정된 신청을 2027년 3월 31일(수)까지 취소하면 전액 환불한다.',
      '2027년 4월 1일(목) 0시부터는 환불하지 않는다. 예외는 없다.',
    ])
  })

  it('날짜를 바꾸면 문장도 바뀐다', () => {
    const moved = { ...SEASON, refundDeadline: '2027-03-30', seasonOpenDate: '2027-04-03' }
    expect(termsRefundRules(moved)[0]).toContain('2027년 3월 30일(화)까지')
    expect(termsRefundRules(moved)[1]).toContain('2027년 3월 31일(수) 0시부터')
    expect(termsSeasonLine(moved)).toContain('2027년 4월 3일(토)에 열고')
  })

  it('비어 있으면 공지로 알린다', () => {
    expect(termsSeasonLine(EMPTY)).toBe(
      '시즌은 2027년 11월 30일(화)에 끝난다. 개장일은 정해지면 공지사항으로 알린다.'
    )
    expect(termsOpensLine(EMPTY)).toContain('정해지면 공지사항으로 알린다.')
    expect(termsRefundRules(EMPTY)).toEqual([
      '확정된 신청의 환불 마감일은 정해지면 공지사항으로 알린다. 그때까지 취소하면 전액 환불한다.',
    ])
  })
})

describe('자주 묻는 질문의 날짜 답', () => {
  it('설정 날짜로 만든다', () => {
    expect(faqOpensAnswer(SEASON)).toBe(
      '2027년 2월 1일 오전 10시부터입니다. 마감일은 없고, 빈 자리가 있는 동안 계속 받습니다.'
    )
    expect(faqRefundAnswer(SEASON)).toBe(
      '2027년 3월 31일까지 취소하시면 전액 돌려드립니다. 4월 1일부터는 환불하지 않습니다.'
    )
    expect(faqOpeningAnswer(SEASON)).toBe('2027년 4월 2일에 엽니다. 11월 30일까지 가꾸실 수 있습니다.')
  })

  it('환불 마감이 해의 마지막 날이면 다음 날에 연도를 붙인다', () => {
    expect(faqRefundAnswer({ ...SEASON, refundDeadline: '2026-12-31' })).toBe(
      '2026년 12월 31일까지 취소하시면 전액 돌려드립니다. 2027년 1월 1일부터는 환불하지 않습니다.'
    )
  })
})

describe('seasonMonthsLabel', () => {
  it('개장 달과 끝 달', () => {
    expect(seasonMonthsLabel(SEASON)).toBe('4월 — 11월')
    expect(seasonMonthsLabel(EMPTY)).toBe('11월까지')
  })
})

describe('seasonSchedule', () => {
  it('일정 표 네 줄', () => {
    expect(seasonSchedule(SEASON)).toEqual([
      { label: '신청 시작', value: '2월 1일(월) 오전 10시' },
      { label: '환불 마감', value: '3월 31일(수)까지' },
      { label: '개장', value: '4월 2일(금)' },
      { label: '시즌 끝', value: '11월 30일(화)' },
    ])
  })

  it('비어 있는 날짜는 공지로 알린다고 쓴다', () => {
    expect(seasonSchedule(EMPTY).map((row) => row.value)).toEqual([
      '정해지면 공지사항으로 알려 드립니다',
      '정해지면 공지사항으로 알려 드립니다',
      '정해지면 공지사항으로 알려 드립니다',
      '11월 30일(화)',
    ])
  })
})
