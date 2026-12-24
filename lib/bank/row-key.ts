/**
 * 입금 지문. 같은 입금이 자동 조회와 파일 올리기로 두 번 들어와도 한 번만 처리하게 한다.
 *
 *   sha256("계좌|거래일시|금액|입금자명|거래 후 잔액")
 *   예: HOJEONG|2027-02-01T12:34:39+09:00|100000|홍길동27|1234567
 *
 * 운영자 PC의 scripts/bank-check/nightly.py 가 같은 식으로 만든다.
 * 잔액은 지문에만 쓰고 저장하지 않는다.
 *
 * 참고: docs/02-design/features/site-renewal-2027.design.md 4.1
 */
import { createHash } from 'node:crypto'

import type { CorpKey } from '@/lib/corps'

const KST_OFFSET_MS = 9 * 60 * 60 * 1000

/** 한국 시각으로 쓴 초 단위 문자열. 예: 2027-02-01T12:34:39+09:00 */
export function kstIsoSeconds(date: Date): string {
  const kst = new Date(date.getTime() + KST_OFFSET_MS)
  return `${kst.toISOString().slice(0, 19)}+09:00`
}

export interface RowKeyInput {
  corp: CorpKey
  txAt: Date
  amountKrw: number
  /** 거래기록사항 원문 */
  depositor: string
  /** 거래 후 잔액 */
  balanceKrw: number
}

export function rowKeyOf(input: RowKeyInput): string {
  const text = [
    input.corp,
    kstIsoSeconds(input.txAt),
    input.amountKrw,
    input.depositor.trim(),
    input.balanceKrw,
  ].join('|')
  return createHash('sha256').update(text, 'utf8').digest('hex')
}
