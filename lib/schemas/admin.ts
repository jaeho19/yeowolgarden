/**
 * 어드민 입력 검증: 어드민 취소, 구획 고치기, 접수 켜기·끄기, 접수 일정.
 * 클라이언트(어드민 화면)와 서버(API)가 함께 쓴다.
 *
 * 참고: docs/02-design/features/site-renewal-2027.design.md 10.2, 10.3
 */
import { z } from 'zod'

import { cleanText } from '@/lib/schemas/callback'

/** 메모·사유의 최대 글자 수 */
export const NOTE_MAX = 200

const KST_OFFSET_MS = 9 * 60 * 60 * 1000

const noteSchema = (label: string) =>
  z
    .string()
    .transform(cleanText)
    .pipe(z.string().max(NOTE_MAX, `${label}는 ${NOTE_MAX}자까지 적을 수 있습니다.`))

/** POST /api/admin/applications/[id]/cancel */
export const adminCancelSchema = z.object({
  reason: noteSchema('취소 사유').default(''),
})

/** PATCH /api/admin/plots/[id]. 빈 메모는 지우기(null)다 */
export const plotPatchSchema = z
  .object({
    blocked: z.boolean().optional(),
    notes: noteSchema('메모')
      .transform((value) => (value === '' ? null : value))
      .nullable()
      .optional(),
  })
  .refine(
    (value) => value.blocked !== undefined || value.notes !== undefined,
    '바꿀 내용이 없습니다.'
  )

export type PlotPatch = z.infer<typeof plotPatchSchema>

/** POST /api/admin/settings/recruitment */
export const recruitmentToggleSchema = z.object({ open: z.boolean() })

/** 'YYYY-MM-DDTHH:mm'(한국 시각) → '…:00+09:00' */
export function kstLocalToIso(local: string): string {
  return `${local}:00+09:00`
}

/** ISO → 'YYYY-MM-DDTHH:mm'(한국 시각). 입력란의 처음 값이다 */
export function isoToKstLocal(iso: string): string {
  const kst = new Date(Date.parse(iso) + KST_OFFSET_MS)
  return kst.toISOString().slice(0, 16)
}

const LOCAL_RE = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/

/** 2월 30일처럼 없는 날짜가 아닌가 */
function isRealLocal(local: string): boolean {
  if (!LOCAL_RE.test(local)) return false
  const ms = Date.parse(kstLocalToIso(local))
  return Number.isFinite(ms) && isoToKstLocal(new Date(ms).toISOString()) === local
}

function isRealDate(ymd: string): boolean {
  return /^\d{4}-\d{2}-\d{2}$/.test(ymd) && isRealLocal(`${ymd}T00:00`)
}

const optionalDate = (label: string) =>
  z
    .string()
    .refine((value) => value === '' || isRealDate(value), `${label}을 다시 확인해 주세요.`)

/** POST /api/admin/settings/season. 시각은 한국 시각, 날짜를 비우면 미정 */
export const seasonScheduleSchema = z.object({
  opensAt: z
    .string('접수 시작 시각을 적어 주세요.')
    .refine(isRealLocal, '접수 시작 시각을 다시 확인해 주세요.'),
  refundDeadline: optionalDate('환불 마감일'),
  seasonOpenDate: optionalDate('개장일'),
})

export type SeasonScheduleInput = z.infer<typeof seasonScheduleSchema>
