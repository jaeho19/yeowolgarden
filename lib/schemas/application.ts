/**
 * 구획·신청 상태 값과 신청 입력 검증. 클라이언트와 서버가 함께 쓴다.
 *
 * 참고: docs/02-design/features/site-renewal-2027.design.md 4장, 6.2, 6.5
 */
import { z } from 'zod'

export const PLOT_STATUS = ['AVAILABLE', 'HELD', 'CONFIRMED', 'BLOCKED'] as const
export type PlotStatus = (typeof PLOT_STATUS)[number]

export const APPLICATION_STATUS = [
  'PENDING_PAYMENT',
  'CONFIRMED',
  'RELEASED',
  'CANCELLED',
] as const
export type ApplicationStatus = (typeof APPLICATION_STATUS)[number]

/** 구획을 잡고 있는 신청 상태. 구획당·회원당·번호당 1건 제약이 이 상태에만 걸린다. */
export const ACTIVE_APPLICATION_STATUS = ['PENDING_PAYMENT', 'CONFIRMED'] as const

export const REFUND_STATUS = ['NONE', 'DUE', 'DONE'] as const
export type RefundStatus = (typeof REFUND_STATUS)[number]

export const PLOT_STATUS_LABEL: Record<PlotStatus, string> = {
  AVAILABLE: '선택 가능',
  HELD: '입금 대기',
  CONFIRMED: '확정',
  BLOCKED: '준비 중',
}

export const APPLICATION_STATUS_LABEL: Record<ApplicationStatus, string> = {
  PENDING_PAYMENT: '입금 대기',
  CONFIRMED: '확정',
  RELEASED: '기한 만료 해제',
  CANCELLED: '취소',
}

/* ─────────────────────────────────────────────────────────
 * 공개 API 가 내보내는 구획 상태 (번호와 글자 하나)
 * ─────────────────────────────────────────────────────── */
export const PLOT_STATUS_CODE = {
  AVAILABLE: 'A',
  HELD: 'H',
  CONFIRMED: 'C',
  BLOCKED: 'B',
} as const satisfies Record<PlotStatus, string>

export type PlotStatusCode = (typeof PLOT_STATUS_CODE)[PlotStatus]

export const PLOT_CODE_LABEL: Record<PlotStatusCode, string> = {
  A: PLOT_STATUS_LABEL.AVAILABLE,
  H: PLOT_STATUS_LABEL.HELD,
  C: PLOT_STATUS_LABEL.CONFIRMED,
  B: PLOT_STATUS_LABEL.BLOCKED,
}

export interface PlotStatusItem {
  n: number
  s: PlotStatusCode
}

/** GET /api/plots/status 의 응답 */
export interface PlotStatusResponse {
  open: boolean
  opensAt: string | null
  plots: PlotStatusItem[]
}

/* ─────────────────────────────────────────────────────────
 * 신청 입력
 * ─────────────────────────────────────────────────────── */
export function squeezeSpaces(value: string): string {
  return value.trim().replace(/\s+/g, ' ')
}

/** 숫자만 남긴다. +82 로 시작하면 0 으로 바꾼다 (010-1234-5678 → 01012345678) */
export function normalizePhone(raw: string): string {
  const digits = raw.replace(/\D/g, '')
  if (digits.startsWith('82') && digits.length >= 11) return `0${digits.slice(2)}`
  return digits
}

/** 01012345678 → 010-1234-5678, 0212345678 → 02-1234-5678 */
export function formatPhone(digits: string): string {
  const match = /^(02|0\d{2})(\d{3,4})(\d{4})$/.exec(digits)
  return match ? `${match[1]}-${match[2]}-${match[3]}` : digits
}

// 이름에는 숫자를 받지 않는다. 입금자명(이름 + 구획번호)에서 이름과 번호를 나눠야 한다
const NAME_RE = /^[가-힣a-zA-Z]+(?: [가-힣a-zA-Z]+)*$/
const MOBILE_RE = /^01[016789]\d{7,8}$/
const DEPOSITOR_RE = /^[가-힣a-zA-Z0-9 ()]*$/

/** 실제 이용자 이름. 한글·영문 2~20자, 숫자 없음 */
export const personNameSchema = z
  .string('이름을 적어 주세요.')
  .transform(squeezeSpaces)
  .pipe(
    z
      .string()
      .min(2, '이름을 두 글자 이상 적어 주세요.')
      .max(20, '이름은 20자까지 적을 수 있습니다.')
      .regex(NAME_RE, '이름은 한글이나 영문으로만 적어 주세요.')
  )

/** 휴대폰 번호. 숫자만 남긴다 */
export const mobilePhoneSchema = z
  .string('휴대폰 번호를 적어 주세요.')
  .transform(normalizePhone)
  .pipe(
    z
      .string()
      .regex(MOBILE_RE, '휴대폰 번호를 다시 확인해 주세요. (예: 010-1234-5678)')
  )

/** POST /api/applications 의 본문 */
export const applyInputSchema = z.object({
  plotNumber: z.number().int().min(1).max(999),
  name: personNameSchema,
  phone: mobilePhoneSchema,
  termsAgreed: z.literal(true, '이용약관에 동의해 주세요.'),
  privacyAgreed: z.literal(true, '개인정보 수집·이용에 동의해 주세요.'),
})

export type ApplyInput = z.infer<typeof applyInputSchema>

/** POST /api/my/application/depositor 의 본문. 빈 값이면 지운다 */
export const altDepositorSchema = z.object({
  altDepositorName: z
    .string('입금자명을 적어 주세요.')
    .transform(squeezeSpaces)
    .pipe(
      z
        .string()
        .max(20, '입금자명은 20자까지 적을 수 있습니다.')
        .regex(DEPOSITOR_RE, '입금자명은 한글, 영문, 숫자로 적어 주세요.')
        .refine((value) => value.length !== 1, '입금자명을 두 글자 이상 적어 주세요.')
    ),
})

/** 안내하는 입금자명: 이름(공백 없이) + 구획번호. 예: 홍길동27 */
export function depositorNameFor(name: string, plotNumber: number): string {
  return `${name.replace(/\s+/g, '')}${plotNumber}`
}

/** zod 오류를 입력란별 첫 문장으로 정리한다 */
export function fieldErrors(
  issues: readonly { path: readonly PropertyKey[]; message: string }[]
): Record<string, string> {
  const out: Record<string, string> = {}
  for (const issue of issues) {
    const key = issue.path[0]
    if (typeof key === 'string' && !(key in out)) out[key] = issue.message
  }
  return out
}

/**
 * 보이는 안내 가운데 아직 고치지 않은 칸의 것만 남긴다. 폼에서 값을 바꿀 때마다 부른다.
 * 새 안내는 더하지 않는다 (적는 도중에 다른 칸이 빨개지지 않게)
 */
export function remainingErrors<T extends Partial<Record<string, string>>>(
  shown: T,
  issues: readonly { path: readonly PropertyKey[]; message: string }[] = []
): T {
  const left = fieldErrors(issues)
  return Object.fromEntries(Object.entries(shown).filter(([field]) => field in left)) as T
}
