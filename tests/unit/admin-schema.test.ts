import { describe, expect, it } from 'vitest'

import {
  NOTE_MAX,
  adminCancelSchema,
  isoToKstLocal,
  kstLocalToIso,
  plotPatchSchema,
  recruitmentToggleSchema,
  seasonScheduleSchema,
} from '@/lib/schemas/admin'

describe('adminCancelSchema', () => {
  it('사유는 없어도 된다', () => {
    expect(adminCancelSchema.parse({})).toEqual({ reason: '' })
  })

  it(`사유는 ${NOTE_MAX}자까지`, () => {
    expect(adminCancelSchema.parse({ reason: ' 본인 요청\n(전화) ' })).toEqual({
      reason: '본인 요청 (전화)',
    })
    expect(adminCancelSchema.safeParse({ reason: '가'.repeat(NOTE_MAX + 1) }).success).toBe(
      false
    )
  })
})

describe('plotPatchSchema', () => {
  it('하나는 있어야 한다', () => {
    expect(plotPatchSchema.safeParse({}).success).toBe(false)
  })

  it('잠그기, 메모', () => {
    expect(plotPatchSchema.parse({ blocked: true })).toEqual({ blocked: true })
    expect(plotPatchSchema.parse({ notes: '  물 빠짐\n나쁨 ' })).toEqual({
      notes: '물 빠짐 나쁨',
    })
    expect(plotPatchSchema.parse({ blocked: false, notes: null })).toEqual({
      blocked: false,
      notes: null,
    })
  })

  it('빈 메모는 지우기다', () => {
    expect(plotPatchSchema.parse({ notes: '   ' })).toEqual({ notes: null })
  })

  it(`메모는 ${NOTE_MAX}자까지`, () => {
    expect(plotPatchSchema.safeParse({ notes: '가'.repeat(NOTE_MAX + 1) }).success).toBe(false)
  })
})

describe('recruitmentToggleSchema', () => {
  it('켜기·끄기만 받는다', () => {
    expect(recruitmentToggleSchema.parse({ open: true })).toEqual({ open: true })
    expect(recruitmentToggleSchema.safeParse({ open: 'true' }).success).toBe(false)
  })
})

describe('seasonScheduleSchema', () => {
  const OK = { opensAt: '2027-02-01T10:00', refundDeadline: '2027-03-31', seasonOpenDate: '2027-04-02' }

  it('시작 시각은 입력란 형식(YYYY-MM-DDTHH:mm)', () => {
    expect(seasonScheduleSchema.parse(OK)).toEqual(OK)
    for (const opensAt of ['2027-02-01 10:00', '2027-13-01T10:00', '2027-02-30T10:00', '']) {
      expect(seasonScheduleSchema.safeParse({ ...OK, opensAt }).success).toBe(false)
    }
  })

  it('환불 마감일과 개장일은 비워도 된다 (미정)', () => {
    const empty = { opensAt: '2027-02-01T10:00', refundDeadline: '', seasonOpenDate: '' }
    expect(seasonScheduleSchema.parse(empty)).toEqual(empty)
  })

  it('날짜 형식이 틀리거나 없는 날이면 거절한다', () => {
    for (const bad of [
      { refundDeadline: '3/31' },
      { refundDeadline: '2027-02-30' },
      { seasonOpenDate: '4월 2일' },
    ]) {
      const result = seasonScheduleSchema.safeParse({ ...OK, ...bad })
      expect(result.success).toBe(false)
    }
    expect(
      seasonScheduleSchema.safeParse({ ...OK, refundDeadline: '3/31' }).error?.issues[0].message
    ).toBe('환불 마감일을 다시 확인해 주세요.')
  })

  it('환불 마감일이 빠진 본문은 거절한다', () => {
    expect(
      seasonScheduleSchema.safeParse({ opensAt: '2027-02-01T10:00', seasonOpenDate: '' }).success
    ).toBe(false)
  })
})

describe('한국 시각 입력란', () => {
  it('입력란 값 ↔ ISO', () => {
    expect(kstLocalToIso('2027-02-01T10:00')).toBe('2027-02-01T10:00:00+09:00')
    expect(isoToKstLocal('2027-02-01T01:00:00.000Z')).toBe('2027-02-01T10:00')
    expect(isoToKstLocal('2027-01-31T15:30:00.000Z')).toBe('2027-02-01T00:30')
  })
})
