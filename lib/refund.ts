/**
 * 어드민 취소의 환불 판정. DB를 모르는 순수 함수라 취소 확인 화면(클라이언트)에서도 쓴다.
 *
 * - 환불 마감일(REFUND_DEADLINE_DATE) 당일까지 취소하면 전액 환불,
 *   다음 날 0시(한국 시각)부터는 환불하지 않는다. 예외 없음
 *   (가이드라인 4장, 운영자 2026-12-08: 3월 31일까지 환불, 4월 2일 개장)
 * - 환불 마감일이 설정되지 않았으면 환불할 것으로 본다
 * - 운영자가 판정을 바꾸지 않는다 (규칙대로만)
 *
 * 참고: docs/02-design/features/site-renewal-2027.design.md 4.1, 4.2
 */
import { parseKstDate } from '@/lib/deadline'

const DAY_MS = 24 * 60 * 60 * 1000

/** 환불 마감일 다음 날 0시(한국 시각). 이 순간부터 확정 취소는 환불하지 않는다 */
export function refundCutoffOf(refundDeadline: string | null): Date | null {
  const deadline = refundDeadline ? parseKstDate(refundDeadline) : null
  return deadline ? new Date(deadline.getTime() + DAY_MS) : null
}

/** 확정 신청을 이 시각에 취소하면 환불할 것인가 */
export function isRefundable(at: Date, refundDeadline: string | null): boolean {
  const cutoff = refundCutoffOf(refundDeadline)
  return cutoff === null || at.getTime() < cutoff.getTime()
}

/** 취소할 때 적을 환불 상태. 입금 대기 신청은 돌려줄 돈이 없다 */
export function refundStatusOnCancel(
  status: 'PENDING_PAYMENT' | 'CONFIRMED',
  at: Date,
  refundDeadline: string | null
): 'NONE' | 'DUE' {
  return status === 'CONFIRMED' && isRefundable(at, refundDeadline) ? 'DUE' : 'NONE'
}
