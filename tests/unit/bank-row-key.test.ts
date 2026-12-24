import { describe, expect, it } from 'vitest'

import { kstIsoSeconds, rowKeyOf } from '@/lib/bank/row-key'
import type { CorpKey } from '@/lib/corps'
import vectors from '@/scripts/bank-check/row-key-vectors.json'

const BASE = {
  corp: 'HOJEONG' as CorpKey,
  txAt: new Date('2027-02-01T12:34:39+09:00'),
  amountKrw: 100_000,
  depositor: '홍길동27',
  balanceKrw: 1_234_567,
}

describe('kstIsoSeconds', () => {
  it('한국 시각의 초 단위 문자열로 쓴다', () => {
    expect(kstIsoSeconds(new Date('2027-02-01T03:34:39.700Z'))).toBe(
      '2027-02-01T12:34:39+09:00'
    )
  })

  it('자정을 넘으면 날짜가 바뀐다', () => {
    expect(kstIsoSeconds(new Date('2027-01-31T15:00:00Z'))).toBe(
      '2027-02-01T00:00:00+09:00'
    )
  })
})

describe('rowKeyOf', () => {
  // 같은 시험값을 운영자 PC의 스크립트(scripts/bank-check/test_nightly.py)도 쓴다
  it.each(vectors)('PC 스크립트와 같은 지문을 낸다: $depositor', (v) => {
    expect(
      rowKeyOf({
        corp: v.corp as CorpKey,
        txAt: new Date(v.txAt),
        amountKrw: v.amountKrw,
        depositor: v.depositor,
        balanceKrw: v.balanceKrw,
      })
    ).toBe(v.rowKey)
  })

  it('입금자명 앞뒤 공백은 지문에 들어가지 않는다', () => {
    expect(rowKeyOf({ ...BASE, depositor: '  홍길동27 ' })).toBe(rowKeyOf(BASE))
  })

  it('계좌·시각·금액·입금자명·잔액 중 하나라도 다르면 지문이 다르다', () => {
    const base = rowKeyOf(BASE)
    expect(rowKeyOf({ ...BASE, corp: 'KJFARM' })).not.toBe(base)
    expect(
      rowKeyOf({ ...BASE, txAt: new Date('2027-02-01T12:34:40+09:00') })
    ).not.toBe(base)
    expect(rowKeyOf({ ...BASE, amountKrw: 100_001 })).not.toBe(base)
    expect(rowKeyOf({ ...BASE, depositor: '홍길동28' })).not.toBe(base)
    // 같은 초에 같은 이름·금액으로 두 번 들어와도 잔액이 달라 구분된다
    expect(rowKeyOf({ ...BASE, balanceKrw: 1_334_567 })).not.toBe(base)
  })
})
