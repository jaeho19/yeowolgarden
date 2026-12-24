/**
 * 기한이 지난 입금 대기 신청을 해제해도 되는지 판정한다. DB를 모르는 순수 함수다.
 *
 * 두 계좌가 모두 그 신청의 기한 뒤에 성공적으로 반영됐을 때만 해제할 수 있다
 * (다른 계좌로 보낸 입금까지 본 뒤에 푼다). 처리하지 않은 입금의 후보인 신청은
 * 그 입금을 먼저 처리해야 한다.
 *
 * 참고: docs/02-design/features/site-renewal-2027.design.md 7.3
 */
import { CORP_KEYS, type CorpKey } from '@/lib/corps'

export type OverdueState =
  /** 해제할 수 있다 */
  | 'RELEASABLE'
  /** 거래내역 반영 대기 */
  | 'WAITING_SYNC'
  /** 이 신청의 것으로 보이는 입금이 처리되지 않았다 */
  | 'DEPOSIT_UNRESOLVED'

/** 두 계좌가 성공적으로 반영된 시각 중 이른 쪽. 한 계좌라도 반영된 적이 없으면 null */
export function coveredUntilOf(lastOk: Record<CorpKey, Date | null>): Date | null {
  let earliest: Date | null = null
  for (const key of CORP_KEYS) {
    const at = lastOk[key]
    if (!at) return null
    if (!earliest || at.getTime() < earliest.getTime()) earliest = at
  }
  return earliest
}

export function overdueStateOf(input: {
  paymentDueAt: Date
  coveredUntil: Date | null
  hasOpenDeposit: boolean
}): OverdueState {
  if (input.hasOpenDeposit) return 'DEPOSIT_UNRESOLVED'
  const covered =
    input.coveredUntil !== null &&
    input.coveredUntil.getTime() > input.paymentDueAt.getTime()
  return covered ? 'RELEASABLE' : 'WAITING_SYNC'
}
