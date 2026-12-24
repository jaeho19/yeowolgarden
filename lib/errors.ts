/**
 * 도메인 오류. lib 의 함수가 던지고 API Route 가 HTTP 응답으로 바꾼다 (lib/api.ts).
 * 코드마다 HTTP 상태와 사용자에게 보여 줄 문장이 정해져 있다.
 *
 * 참고: docs/02-design/features/site-renewal-2027.design.md 6.2
 */
export const ERRORS = {
  VALIDATION_FAILED: {
    status: 400,
    message: '입력한 내용을 다시 확인해 주세요.',
  },
  BAD_FILE: {
    status: 400,
    message:
      '파일을 읽지 못했습니다. 농협에서 내려받은 거래내역 파일인지 확인해 주세요.',
  },
  UNAUTHORIZED: { status: 401, message: '로그인이 필요합니다.' },
  RECRUITMENT_CLOSED: { status: 403, message: '지금은 신청을 받지 않습니다.' },
  TOO_MANY_RELEASES: {
    status: 403,
    message:
      '온라인 신청이 제한됐습니다. 다시 신청하시려면 전화 상담 요청을 남겨 주세요. 운영자가 확인한 뒤 다시 신청하실 수 있게 해 드립니다.',
  },
  NOT_FOUND: { status: 404, message: '찾을 수 없습니다.' },
  NO_APPLICATION: { status: 404, message: '신청한 구획이 없습니다.' },
  PLOT_TAKEN: { status: 409, message: '방금 다른 분이 먼저 신청했습니다.' },
  ALREADY_APPLIED: { status: 409, message: '이미 신청한 구획이 있습니다.' },
  PHONE_ALREADY_USED: {
    status: 409,
    message:
      '이 번호로 신청한 구획이 있습니다. 다른 계정으로 신청하셨다면 그 계정으로 로그인해 주세요.',
  },
  NOT_PENDING: {
    status: 409,
    message: '입금 대기 중인 신청만 바꿀 수 있습니다.',
  },
  TX_ALREADY_HANDLED: { status: 409, message: '이미 처리한 입금입니다.' },
  NOT_LINKABLE: {
    status: 409,
    message: '입금 대기 중이거나 기한이 지나 해제된 신청에만 연결할 수 있습니다.',
  },
  NOT_RELEASED: {
    status: 409,
    message: '기한이 지나 해제된 신청만 되살릴 수 있습니다.',
  },
  PLOT_NOT_AVAILABLE: {
    status: 409,
    message: '그 구획을 이미 다른 분이 신청해서 되살릴 수 없습니다.',
  },
  APPLICANT_HAS_ACTIVE: {
    status: 409,
    message: '이 신청자에게 다른 신청이 있어 되살릴 수 없습니다.',
  },
  NOT_ACTIVE: {
    status: 409,
    message: '입금 대기나 확정인 신청만 취소할 수 있습니다.',
  },
  OPEN_DEPOSIT_FIRST: {
    status: 409,
    message:
      "이 신청으로 보이는 입금이 '입금 대조'에 남아 있습니다. 그 입금을 먼저 처리해 주세요.",
  },
  NOT_REFUND_DUE: {
    status: 409,
    message: '환불할 것으로 표시된 신청이 아닙니다.',
  },
  NOT_BLOCKED: {
    status: 409,
    message: '이 분은 지금도 홈페이지에서 다시 신청할 수 있습니다.',
  },
  PLOT_IN_USE: {
    status: 409,
    message: '신청이 있는 구획은 잠글 수 없습니다. 신청을 먼저 취소해 주세요.',
  },
  CALLBACK_FULL: {
    status: 409,
    message: '앞서 남기신 문의가 많습니다. 전화드릴 때 함께 말씀해 주세요.',
  },
  PAYLOAD_TOO_LARGE: { status: 413, message: '보낸 내용이 너무 큽니다.' },
  RATE_LIMITED: {
    status: 429,
    message: '요청이 너무 많습니다. 잠시 후 다시 시도해 주세요.',
  },
  INTERNAL_ERROR: {
    status: 500,
    message: '처리하지 못했습니다. 잠시 후 다시 시도해 주세요.',
  },
  BUSY: { status: 503, message: '접속이 많습니다. 잠시 후 다시 눌러 주세요.' },
} as const

export type ErrorCode = keyof typeof ERRORS

export class DomainError extends Error {
  readonly code: ErrorCode
  readonly status: number

  constructor(code: ErrorCode, message?: string) {
    super(message ?? ERRORS[code].message)
    this.name = 'DomainError'
    this.code = code
    this.status = ERRORS[code].status
  }
}
