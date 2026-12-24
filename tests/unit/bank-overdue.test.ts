import { describe, expect, it } from 'vitest'

import { coveredUntilOf, overdueStateOf } from '@/lib/bank/overdue'

const DUE = new Date('2027-02-03T23:59:59.999+09:00')
const BEFORE_DUE = new Date('2027-02-03T21:00:00+09:00')
const AFTER_DUE = new Date('2027-02-04T21:00:00+09:00')
const LATER = new Date('2027-02-05T21:00:00+09:00')

describe('coveredUntilOf', () => {
  it('두 계좌가 반영된 시각 중 이른 쪽이다', () => {
    expect(coveredUntilOf({ HOJEONG: LATER, KJFARM: AFTER_DUE })).toEqual(AFTER_DUE)
    expect(coveredUntilOf({ HOJEONG: AFTER_DUE, KJFARM: LATER })).toEqual(AFTER_DUE)
  })

  it('한 계좌라도 반영된 적이 없으면 null', () => {
    expect(coveredUntilOf({ HOJEONG: LATER, KJFARM: null })).toBeNull()
    expect(coveredUntilOf({ HOJEONG: null, KJFARM: null })).toBeNull()
  })
})

describe('overdueStateOf', () => {
  it('두 계좌가 모두 기한 뒤에 반영됐으면 해제할 수 있다', () => {
    expect(
      overdueStateOf({ paymentDueAt: DUE, coveredUntil: AFTER_DUE, hasOpenDeposit: false })
    ).toBe('RELEASABLE')
  })

  it('반영된 적이 없으면 거래내역 반영 대기', () => {
    expect(
      overdueStateOf({ paymentDueAt: DUE, coveredUntil: null, hasOpenDeposit: false })
    ).toBe('WAITING_SYNC')
  })

  it('마지막 반영이 기한 전이면 거래내역 반영 대기', () => {
    expect(
      overdueStateOf({ paymentDueAt: DUE, coveredUntil: BEFORE_DUE, hasOpenDeposit: false })
    ).toBe('WAITING_SYNC')
    expect(
      overdueStateOf({ paymentDueAt: DUE, coveredUntil: DUE, hasOpenDeposit: false })
    ).toBe('WAITING_SYNC')
  })

  it('처리 안 된 입금의 후보면 반영됐어도 해제하지 않는다', () => {
    expect(
      overdueStateOf({ paymentDueAt: DUE, coveredUntil: AFTER_DUE, hasOpenDeposit: true })
    ).toBe('DEPOSIT_UNRESOLVED')
  })
})
