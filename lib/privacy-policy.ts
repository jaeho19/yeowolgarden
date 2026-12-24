/**
 * 개인정보 처리방침 시행일.
 *
 * 시행일은 실제로 배포하는 날(한국 날짜)이다(운영자, 2026-12-08). 운영자가 "배포하자"고 하면
 * 배포하는 커밋에서 PRIVACY_EFFECTIVE_DATE 를 그날 날짜('YYYY-MM-DD')로 넣는다.
 * 한 번 넣은 뒤에는 처리방침 내용을 바꿀 때만 고친다. 다시 배포한다고 바꾸지 않는다.
 *
 * - 비어 있으면(null) 처리방침에 시행일 줄이 나오지 않는다(개발 중).
 * - Netlify 실제 배포는 빌드 전에 이 값을 본다(scripts/deploy-check.ts). 비었거나, 형식이 틀리거나,
 *   배포하는 날보다 뒤의 날짜면 빌드가 멈추고 지금 사이트가 그대로 남는다.
 */
import { parseKstDate } from '@/lib/deadline'
import { formatYmdKo } from '@/lib/season-calendar'

export const PRIVACY_EFFECTIVE_DATE: string | null = '2026-12-25'

const KST_OFFSET_MS = 9 * 60 * 60 * 1000

/** 'YYYY-MM-DD'가 실제로 있는 한국 날짜면 그 날 0시, 아니면 null (2월 30일 같은 것도 null) */
function parseEffectiveDate(ymd: string): Date | null {
  const date = parseKstDate(ymd)
  if (!date) return null
  const back = new Date(date.getTime() + KST_OFFSET_MS).toISOString().slice(0, 10)
  return back === ymd ? date : null
}

/** 처리방침에 적을 시행일: "2027년 1월 20일". 비었거나 틀리면 null */
export function privacyEffectiveLabel(
  ymd: string | null = PRIVACY_EFFECTIVE_DATE
): string | null {
  if (ymd === null) return null
  const date = parseEffectiveDate(ymd)
  return date ? formatYmdKo(date) : null
}

/** 실제 배포 전에 볼 문제. 없으면 null, 있으면 빌드 로그에 찍을 문장 */
export function privacyEffectiveProblem(
  ymd: string | null = PRIVACY_EFFECTIVE_DATE,
  now: Date = new Date()
): string | null {
  if (ymd === null) {
    return '처리방침 시행일이 비어 있습니다. lib/privacy-policy.ts 의 PRIVACY_EFFECTIVE_DATE 에 배포하는 날(YYYY-MM-DD)을 넣어 주세요.'
  }
  const date = parseEffectiveDate(ymd)
  if (!date) {
    return `처리방침 시행일 '${ymd}'이 날짜가 아닙니다. YYYY-MM-DD 로 넣어 주세요.`
  }
  if (date.getTime() > now.getTime()) {
    return `처리방침 시행일 '${ymd}'이 배포하는 날보다 뒤입니다. 배포하는 날로 넣어 주세요.`
  }
  return null
}
