/**
 * 전화 상담 요청의 상태 값과 입력 검증. 클라이언트와 서버가 함께 쓴다.
 *
 * db/schema.ts 가 이 파일을 읽으므로 '@/' 별칭 대신 상대 경로를 쓴다.
 * 참고: docs/02-design/features/site-renewal-2027.design.md 4.1, 8장
 */
import { z } from 'zod'

import {
  mobilePhoneSchema,
  normalizePhone,
  personNameSchema,
  squeezeSpaces,
} from './application'

export const CALLBACK_STATUS = ['NEW', 'DONE', 'NO_ANSWER', 'NEEDS_OPERATOR'] as const
export type CallbackStatus = (typeof CALLBACK_STATUS)[number]

export const CALLBACK_CATEGORY = [
  'APPLY',
  'PAYMENT',
  'LOCATION',
  'RULES',
  'OTHER',
] as const
export type CallbackCategory = (typeof CALLBACK_CATEGORY)[number]

export const CALLBACK_TIME = ['MORNING', 'AFTERNOON', 'ANY'] as const
export type CallbackTime = (typeof CALLBACK_TIME)[number]

export const CALLBACK_SOURCE = ['WEB', 'ADMIN'] as const
export type CallbackSource = (typeof CALLBACK_SOURCE)[number]

export const CALLBACK_STATUS_LABEL: Record<CallbackStatus, string> = {
  NEW: '처리 전',
  DONE: '완료',
  NO_ANSWER: '부재',
  NEEDS_OPERATOR: '직접 회신 필요',
}

export const CALLBACK_CATEGORY_LABEL: Record<CallbackCategory, string> = {
  APPLY: '신청 방법',
  PAYMENT: '체험비·입금',
  LOCATION: '위치·시설',
  RULES: '이용 규칙',
  OTHER: '기타',
}

export const CALLBACK_TIME_LABEL: Record<CallbackTime, string> = {
  MORNING: '오전 (9시~12시)',
  AFTERNOON: '오후 (12시~6시)',
  ANY: '아무 때나',
}

/** 한 번에 남기는 문의 글자 수 */
export const QUESTION_MAX = 300
/** 같은 번호의 요청에 덧붙여 쌓을 수 있는 문의 글자 수 */
export const QUESTION_TOTAL_MAX = 1500
/** 운영자가 적는 답 글자 수 */
export const ANSWER_MAX = 300
/** 이 횟수만큼 걸었는데 '부재'면 요청문에서 빼고 목록 아래로 내린다 */
export const MAX_CALL_ATTEMPTS = 2
/** 발신함으로 한 번에 표시하는 요청 수 */
export const MARK_CALLED_MAX = 200

/**
 * 제어 문자를 지우고 줄바꿈을 포함한 공백을 한 칸으로 줄인다.
 * 요청문은 AI가 읽는 지시문이라, 신청자가 쓴 글이 줄을 바꿔 새 항목처럼 보이지 않게 한다.
 */
export function cleanText(value: string): string {
  return squeezeSpaces(value.replace(/[\u0000-\u001f\u007f]/g, ' '))
}

const questionSchema = z
  .string()
  .transform(cleanText)
  .pipe(
    z
      .string()
      .max(QUESTION_MAX, `궁금한 내용은 ${QUESTION_MAX}자까지 적을 수 있습니다.`)
  )

/** POST /api/callback-requests 의 본문 (공개) */
export const callbackRequestSchema = z
  .object({
    name: personNameSchema,
    phone: mobilePhoneSchema,
    preferredTime: z.enum(CALLBACK_TIME, '통화하기 좋은 시간을 골라 주세요.'),
    category: z.enum(CALLBACK_CATEGORY, '문의 종류를 골라 주세요.'),
    question: questionSchema.default(''),
    consent: z.literal(true, 'AI 비서의 전화에 동의해 주세요.'),
    // 사람에게는 보이지 않는 칸. 채워져 있으면 자동 입력으로 보고 저장하지 않는다
    website: z.string().max(200).optional(),
  })
  .superRefine((value, ctx) => {
    if (value.category === 'OTHER' && value.question === '') {
      ctx.addIssue({
        code: 'custom',
        path: ['question'],
        message: '기타 문의는 궁금한 내용을 적어 주세요.',
      })
    }
  })

export type CallbackRequestInput = z.infer<typeof callbackRequestSchema>

/** 집 전화·휴대폰. 운영자가 받은 전화에서 적는다 */
const anyPhoneSchema = z
  .string('전화번호를 적어 주세요.')
  .transform(normalizePhone)
  .pipe(
    z
      .string()
      .regex(
        /^0\d{8,10}$/,
        '전화번호를 다시 확인해 주세요. (예: 010-1234-5678, 02-123-4567)'
      )
  )

/** 비워도 되는 이름. 적으면 신청과 같은 규칙을 따른다 */
const optionalNameSchema = z
  .string()
  .transform(squeezeSpaces)
  .refine(
    (value) => value === '' || personNameSchema.safeParse(value).success,
    '이름은 한글이나 영문 2~20자로 적어 주세요.'
  )

/** POST /api/admin/callback-requests 의 본문. 운영자가 받은 전화에서 번호를 받아 넣는다 */
export const adminCallbackSchema = z.object({
  name: optionalNameSchema.default(''),
  phone: anyPhoneSchema,
  preferredTime: z.enum(CALLBACK_TIME).default('ANY'),
  category: z.enum(CALLBACK_CATEGORY, '문의 종류를 골라 주세요.'),
  question: questionSchema.default(''),
  consent: z.literal(true, 'AI 비서가 다시 전화드린다고 알렸는지 확인해 주세요.'),
})

export type AdminCallbackInput = z.infer<typeof adminCallbackSchema>

/** PATCH /api/admin/callback-requests/[id] 의 본문. 빈 답은 지운다 */
export const callbackPatchSchema = z
  .object({
    adminAnswer: z
      .string()
      .transform(cleanText)
      .pipe(z.string().max(ANSWER_MAX, `답은 ${ANSWER_MAX}자까지 적을 수 있습니다.`))
      .optional(),
    reuseAnswer: z.boolean().optional(),
    status: z.enum(CALLBACK_STATUS).optional(),
  })
  .refine(
    (value) =>
      value.adminAnswer !== undefined ||
      value.reuseAnswer !== undefined ||
      value.status !== undefined,
    '바꿀 내용이 없습니다.'
  )

export type CallbackPatch = z.infer<typeof callbackPatchSchema>

/** POST /api/admin/callback-requests/mark-called 의 본문: 복사한 요청문에 든 요청 */
export const markCalledSchema = z.object({
  ids: z.array(z.string().min(1).max(64)).min(1).max(MARK_CALLED_MAX),
})
