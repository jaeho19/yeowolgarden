/**
 * 입금 대조에 쓰는 상태 값과 입력 검증.
 *
 * db/schema.ts 가 이 파일을 읽으므로 '@/' 별칭 대신 상대 경로를 쓴다.
 * 참고: docs/02-design/features/site-renewal-2027.design.md 4.1, 7.1
 */
import { z } from 'zod'

import { CORP_KEYS } from '../corps'

export const BANK_MATCH_STATUS = [
  'MATCHED',
  'UNMATCHED',
  'WRONG_ACCOUNT',
  'IGNORED',
] as const
export type BankMatchStatus = (typeof BANK_MATCH_STATUS)[number]

/** 맞추지 못한 까닭 */
export const BANK_MATCH_REASON = [
  'NO_CANDIDATE',
  'AMBIGUOUS',
  'AMOUNT_MISMATCH',
  'ALREADY_RELEASED',
  'ALREADY_CONFIRMED',
] as const
export type BankMatchReason = (typeof BANK_MATCH_REASON)[number]

export const BANK_SOURCE = ['AUTO_FETCH', 'FILE_UPLOAD'] as const
export type BankSource = (typeof BANK_SOURCE)[number]

export const BANK_SYNC_STATUS = ['OK', 'FAILED'] as const
export type BankSyncStatus = (typeof BANK_SYNC_STATUS)[number]

export const BANK_MATCH_REASON_LABEL: Record<BankMatchReason, string> = {
  NO_CANDIDATE: '맞는 신청이 없습니다',
  AMBIGUOUS: '이름이 같은 신청이 여러 건입니다',
  AMOUNT_MISMATCH: '금액이 다릅니다',
  ALREADY_RELEASED: '기한이 지나 해제된 신청입니다',
  ALREADY_CONFIRMED: '이미 확정된 신청입니다. 한 번 더 보낸 입금일 수 있습니다',
}

export const BANK_SOURCE_LABEL: Record<BankSource, string> = {
  AUTO_FETCH: '자동 조회',
  FILE_UPLOAD: '파일 올리기',
}

/** 한 번에 받는 입금 행 수 */
export const MAX_INGEST_ROWS = 500

const INSTANT_RE =
  /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d{1,3})?(?:Z|[+-]\d{2}:\d{2})$/

/** 시간대가 붙은 ISO 시각 → Date */
const instantSchema = z
  .string()
  .regex(INSTANT_RE)
  .transform((value) => new Date(value))
  .refine((date) => !Number.isNaN(date.getTime()))

export const ingestRowSchema = z.object({
  txAt: instantSchema,
  amountKrw: z.number().int().min(1).max(1_000_000_000),
  depositor: z
    .string()
    .max(60)
    .transform((value) => value.trim()),
  bankMemo: z
    .string()
    .max(60)
    .nullish()
    .transform((value) => value?.trim() || null),
  rowKey: z.string().regex(/^[0-9a-f]{64}$/),
})

/** POST /api/bank/ingest 의 본문 */
export const ingestBodySchema = z.object({
  account: z.enum(CORP_KEYS),
  status: z.enum(BANK_SYNC_STATUS),
  fetchedAt: instantSchema,
  reason: z.string().max(200).optional(),
  rows: z.array(ingestRowSchema).max(MAX_INGEST_ROWS).default([]),
})

export type IngestBody = z.infer<typeof ingestBodySchema>

/** POST /api/admin/bank/transactions/[id]/link 의 본문 */
export const linkBodySchema = z.object({
  applicationId: z.string().min(1).max(64),
})

/** POST /api/admin/applications/release-overdue 의 본문 */
export const releaseBodySchema = z.object({
  applicationIds: z.array(z.string().min(1).max(64)).min(1).max(200),
})
