/**
 * 접수 중인지 판정한다. DB를 모르는 순수 함수라 화면(클라이언트)에서도 쓴다.
 *
 * 접수는 스위치(RECRUITMENT_OPEN)가 켜져 있고 시작 시각(RECRUITMENT_OPENS_AT)이
 * 지났을 때만 받는다. 시작 시각을 읽을 수 없으면 닫힌 것으로 본다.
 *
 * 참고: docs/02-design/features/site-renewal-2027.design.md 4.1, 6.1
 */
import { formatDateTimeKo } from '@/lib/deadline'

export interface Recruitment {
  /** 지금 신청을 받는가 */
  open: boolean
  /** 접수 시작 시각 (ISO). 설정이 없거나 읽을 수 없으면 null */
  opensAt: string | null
}

export function recruitmentOf(
  values: { open?: string | null; opensAt?: string | null },
  now: Date
): Recruitment {
  const opensAtMs = values.opensAt ? Date.parse(values.opensAt) : Number.NaN
  if (!Number.isFinite(opensAtMs)) return { open: false, opensAt: null }
  return {
    open: values.open === 'true' && now.getTime() >= opensAtMs,
    opensAt: new Date(opensAtMs).toISOString(),
  }
}

/** 신청 버튼 자리에 보여 줄 안내. 접수 중이면 null */
export function recruitmentNotice(
  recruitment: Recruitment,
  now: Date
): string | null {
  if (recruitment.open) return null
  if (recruitment.opensAt && now.getTime() < Date.parse(recruitment.opensAt)) {
    return `${formatDateTimeKo(new Date(recruitment.opensAt))}부터 신청할 수 있습니다.`
  }
  return '지금은 신청을 받지 않습니다.'
}
