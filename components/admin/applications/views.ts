/**
 * 신청 관리의 걸러 보기. 서버 페이지(?view=)와 목록 화면이 함께 쓴다.
 */
export const APPLICATION_VIEWS = ['all', 'pending', 'confirmed', 'refund', 'closed'] as const
export type ApplicationViewKey = (typeof APPLICATION_VIEWS)[number]

export const VIEW_LABEL: Record<ApplicationViewKey, string> = {
  all: '전체',
  pending: '입금 대기',
  confirmed: '확정',
  refund: '환불할 것',
  closed: '취소·해제',
}

export function parseView(raw: unknown): ApplicationViewKey {
  return APPLICATION_VIEWS.find((key) => key === raw) ?? 'all'
}
