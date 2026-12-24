import { describe, expect, it } from 'vitest'

import { isRefundable, refundCutoffOf, refundStatusOnCancel } from '@/lib/refund'

/** 운영자 2026-12-08: 3월 31일까지 환불, 4월 1일 0시부터 환불 없음, 4월 2일 개장 */
const DEADLINE = '2027-03-31'
const kst = (iso: string) => new Date(`${iso}+09:00`)

describe('refundCutoffOf', () => {
  it('환불 마감일 다음 날 0시(한국 시각)다', () => {
    expect(refundCutoffOf(DEADLINE)?.toISOString()).toBe(
      kst('2027-04-01T00:00:00').toISOString()
    )
  })

  it('환불 마감일이 없거나 형식이 틀리면 null', () => {
    expect(refundCutoffOf(null)).toBeNull()
    expect(refundCutoffOf('')).toBeNull()
    expect(refundCutoffOf('3월 31일')).toBeNull()
  })
})

describe('isRefundable', () => {
  it('환불 마감일이 정해지지 않았으면 환불한다', () => {
    expect(isRefundable(kst('2027-06-01T12:00:00'), null)).toBe(true)
    expect(isRefundable(kst('2027-06-01T12:00:00'), '')).toBe(true)
  })

  it('접수 기간과 3월에는 환불한다', () => {
    expect(isRefundable(kst('2027-02-01T10:30:00'), DEADLINE)).toBe(true)
    expect(isRefundable(kst('2027-03-30T23:59:00'), DEADLINE)).toBe(true)
  })

  it('환불 마감일 당일 밤 12시 전까지 환불한다', () => {
    expect(isRefundable(kst('2027-03-31T09:00:00'), DEADLINE)).toBe(true)
    expect(isRefundable(kst('2027-03-31T23:59:59'), DEADLINE)).toBe(true)
  })

  it('다음 날 0시부터는 환불하지 않는다. 개장일(4월 2일) 전이어도 같다', () => {
    expect(isRefundable(kst('2027-04-01T00:00:00'), DEADLINE)).toBe(false)
    expect(isRefundable(kst('2027-04-01T15:00:00'), DEADLINE)).toBe(false)
    expect(isRefundable(kst('2027-04-02T10:00:00'), DEADLINE)).toBe(false)
    expect(isRefundable(kst('2027-07-01T10:00:00'), DEADLINE)).toBe(false)
  })
})

describe('refundStatusOnCancel', () => {
  it('확정 신청은 환불 마감일로 정한다', () => {
    expect(refundStatusOnCancel('CONFIRMED', kst('2027-02-10T10:00:00'), DEADLINE)).toBe('DUE')
    expect(refundStatusOnCancel('CONFIRMED', kst('2027-04-01T10:00:00'), DEADLINE)).toBe('NONE')
  })

  it('입금 대기 신청은 돌려줄 돈이 없다', () => {
    expect(refundStatusOnCancel('PENDING_PAYMENT', kst('2027-02-10T10:00:00'), DEADLINE)).toBe(
      'NONE'
    )
    expect(refundStatusOnCancel('PENDING_PAYMENT', kst('2027-02-10T10:00:00'), null)).toBe(
      'NONE'
    )
  })
})
