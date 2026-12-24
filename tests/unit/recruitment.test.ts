import { describe, expect, it } from 'vitest'

import { recruitmentNotice, recruitmentOf } from '@/lib/recruitment'

const OPENS_AT = '2027-02-01T10:00:00+09:00'
const at = (iso: string) => new Date(iso)

describe('recruitmentOf', () => {
  it('스위치가 켜져 있고 시작 시각이 지나야 접수 중이다', () => {
    expect(
      recruitmentOf({ open: 'true', opensAt: OPENS_AT }, at('2027-02-01T10:00:00+09:00'))
    ).toEqual({ open: true, opensAt: '2027-02-01T01:00:00.000Z' })
  })

  it('시작 1초 전에는 접수 전이다', () => {
    expect(
      recruitmentOf({ open: 'true', opensAt: OPENS_AT }, at('2027-02-01T09:59:59+09:00')).open
    ).toBe(false)
  })

  it('시작 시각이 지났어도 스위치가 꺼져 있으면 닫혀 있다', () => {
    expect(
      recruitmentOf({ open: 'false', opensAt: OPENS_AT }, at('2027-02-02T10:00:00+09:00')).open
    ).toBe(false)
    expect(
      recruitmentOf({ open: undefined, opensAt: OPENS_AT }, at('2027-02-02T10:00:00+09:00')).open
    ).toBe(false)
  })

  it('시작 시각이 없거나 읽을 수 없으면 닫혀 있다', () => {
    const now = at('2027-02-02T10:00:00+09:00')
    expect(recruitmentOf({ open: 'true', opensAt: null }, now)).toEqual({
      open: false,
      opensAt: null,
    })
    expect(recruitmentOf({ open: 'true', opensAt: '2월 1일' }, now)).toEqual({
      open: false,
      opensAt: null,
    })
  })
})

describe('recruitmentNotice', () => {
  it('접수 중이면 안내가 없다', () => {
    expect(
      recruitmentNotice({ open: true, opensAt: '2027-02-01T01:00:00.000Z' }, at(OPENS_AT))
    ).toBeNull()
  })

  it('시작 전이면 시작 시각을 알려 준다', () => {
    expect(
      recruitmentNotice(
        { open: false, opensAt: '2027-02-01T01:00:00.000Z' },
        at('2027-01-20T09:00:00+09:00')
      )
    ).toBe('2월 1일(월) 오전 10시부터 신청할 수 있습니다.')
  })

  it('시작 시각이 지났는데 닫혀 있으면 닫혔다고 알려 준다', () => {
    expect(
      recruitmentNotice(
        { open: false, opensAt: '2027-02-01T01:00:00.000Z' },
        at('2027-02-05T09:00:00+09:00')
      )
    ).toBe('지금은 신청을 받지 않습니다.')
    expect(recruitmentNotice({ open: false, opensAt: null }, at(OPENS_AT))).toBe(
      '지금은 신청을 받지 않습니다.'
    )
  })
})
