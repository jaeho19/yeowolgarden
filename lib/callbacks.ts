/**
 * 전화 상담 요청: 저장(같은 번호면 덧붙이기), 운영자의 답과 결과, 발신함 표시, 어드민 목록.
 *
 * 같은 번호에 끝나지 않은 요청이 있으면 새로 만들지 않고 그 요청에 덧붙인다.
 * 끝난 요청은 완료와, 두 번 걸었는데 받지 않은 부재다.
 *
 * 요청문은 이름과 번호가 들어가므로 저장하지 않는다(lib/callback-text.ts 가 그때그때 만든다).
 * 변경 기록(audit_logs)에는 이름·번호·문의 내용·답을 넣지 않는다.
 *
 * 참고: docs/02-design/features/site-renewal-2027.design.md 4.1, 8장
 */
import { createId } from '@paralleldrive/cuid2'
import { asc, desc, eq, inArray, sql } from 'drizzle-orm'

import { auditLogs, callbackRequests, type CallbackRequest } from '@/db/schema'
import type { AppDb, DbReader } from '@/db/types'
import { formatDateTimeKo, isSameKstDay } from '@/lib/deadline'
import { DomainError } from '@/lib/errors'
import {
  CALLBACK_CATEGORY_LABEL,
  MAX_CALL_ATTEMPTS,
  QUESTION_TOTAL_MAX,
  type CallbackCategory,
  type CallbackPatch,
  type CallbackRequestInput,
  type CallbackSource,
  type CallbackStatus,
  type CallbackTime,
} from '@/lib/schemas/callback'
import { writeTx } from '@/lib/write-tx'

/** 저장할 요청. 입력 검증(lib/schemas/callback.ts)을 거친 값이다 */
export interface CallbackInput {
  /** 운영자가 번호만 받아 넣으면 빈 문자열 */
  name: string
  /** 숫자만 */
  phone: string
  preferredTime: CallbackTime
  category: CallbackCategory
  /** 한 줄로 편 문의. 비어 있을 수 있다 */
  question: string
}

type CallState = Pick<CallbackRequest, 'status' | 'attemptCount'>

/** 오늘 요청문에 넣을 요청인가: 처리 전, 그리고 아직 두 번 걸지 않은 부재 */
export function isCallTarget(row: CallState): boolean {
  if (row.status === 'NEW') return true
  return row.status === 'NO_ANSWER' && row.attemptCount < MAX_CALL_ATTEMPTS
}

/** 아직 끝나지 않은 요청인가. 같은 번호로 새 요청이 오면 여기에 덧붙인다 */
export function isOpenCallback(row: CallState): boolean {
  return row.status === 'NEEDS_OPERATOR' || isCallTarget(row)
}

function auditRow(
  action: string,
  targetId: string,
  actor: string,
  payload: Record<string, unknown>,
  now: Date
) {
  return {
    id: createId(),
    action,
    targetType: 'CallbackRequest',
    targetId,
    payload: JSON.stringify(payload),
    actor,
    createdAt: now,
  }
}

const actorOf = (source: CallbackSource) => (source === 'ADMIN' ? 'admin' : 'public')

/** 앞선 문의 뒤에 새 문의를 덧붙인다. 같은 글을 다시 보냈으면 그대로 둔다 */
function mergeQuestion(existing: CallbackRequest, input: CallbackInput, now: Date): string {
  const sameCategory = existing.category === input.category
  if (sameCategory && (input.question === '' || existing.question.includes(input.question))) {
    return existing.question
  }
  const tag = `[추가 ${formatDateTimeKo(now)} · ${CALLBACK_CATEGORY_LABEL[input.category]}]`
  const merged = [existing.question, tag, input.question]
    .filter((part) => part !== '')
    .join(' ')
  if (merged.length > QUESTION_TOTAL_MAX) throw new DomainError('CALLBACK_FULL')
  return merged
}

/**
 * 전화 상담 요청을 저장한다. 같은 번호에 끝나지 않은 요청이 있으면 거기에 덧붙인다
 * (이름·시간대·동의 시각은 새 값으로, 문의 종류는 하나라도 '기타'면 기타).
 *
 * 오류: CALLBACK_FULL (덧붙인 문의가 너무 길다)
 */
export async function saveCallbackRequest(
  db: AppDb,
  input: CallbackInput,
  source: CallbackSource,
  now: Date = new Date()
): Promise<{ id: string; appended: boolean }> {
  return writeTx(db, async (tx) => {
    const samePhone = await tx
      .select()
      .from(callbackRequests)
      .where(eq(callbackRequests.phone, input.phone))
      .orderBy(desc(callbackRequests.createdAt))
      .all()
    const open = samePhone.find(isOpenCallback)

    if (open) {
      const category =
        open.category === 'OTHER' || input.category === 'OTHER' ? 'OTHER' : input.category
      await tx
        .update(callbackRequests)
        .set({
          name: input.name || open.name,
          preferredTime: input.preferredTime,
          category,
          question: mergeQuestion(open, input, now),
          consentAt: now,
        })
        .where(eq(callbackRequests.id, open.id))
      await tx
        .insert(auditLogs)
        .values(auditRow('APPEND_CALLBACK', open.id, actorOf(source), { source }, now))
      return { id: open.id, appended: true }
    }

    const id = createId()
    await tx.insert(callbackRequests).values({
      id,
      name: input.name,
      phone: input.phone,
      preferredTime: input.preferredTime,
      category: input.category,
      question: input.question,
      consentAt: now,
      status: 'NEW',
      source,
      createdAt: now,
    })
    await tx
      .insert(auditLogs)
      .values(
        auditRow('CREATE_CALLBACK', id, actorOf(source), { source, category: input.category }, now)
      )
    return { id, appended: false }
  })
}

/**
 * 홈페이지의 전화 상담 요청. 숨긴 칸이 채워져 있으면 자동 입력으로 보고 저장하지 않는다.
 * 라우트는 저장했든 안 했든 같은 응답을 준다.
 *
 * 오류: CALLBACK_FULL
 */
export async function submitCallbackRequest(
  db: AppDb,
  input: CallbackRequestInput,
  now: Date = new Date()
): Promise<{ saved: boolean }> {
  if (input.website) return { saved: false }
  await saveCallbackRequest(
    db,
    {
      name: input.name,
      phone: input.phone,
      preferredTime: input.preferredTime,
      category: input.category,
      question: input.question,
    },
    'WEB',
    now
  )
  return { saved: true }
}

export interface CallbackUpdate {
  id: string
  status: CallbackStatus
  adminAnswer: string | null
  reuseAnswer: boolean
}

/**
 * 운영자의 답, '다음에도 쓰기', 결과 표시. 답을 지우면 '다음에도 쓰기'도 풀린다.
 *
 * 오류: NOT_FOUND, VALIDATION_FAILED (답 없이 다음에도 쓰기)
 */
export async function updateCallbackRequest(
  db: AppDb,
  id: string,
  patch: CallbackPatch,
  now: Date = new Date()
): Promise<CallbackUpdate> {
  return writeTx(db, async (tx) => {
    const row = await tx
      .select()
      .from(callbackRequests)
      .where(eq(callbackRequests.id, id))
      .get()
    if (!row) throw new DomainError('NOT_FOUND', '요청을 찾을 수 없습니다.')

    const adminAnswer =
      patch.adminAnswer === undefined ? row.adminAnswer : patch.adminAnswer || null
    if (patch.reuseAnswer === true && !adminAnswer) {
      throw new DomainError('VALIDATION_FAILED', '답을 적어야 다음에도 쓸 수 있습니다.')
    }
    const reuseAnswer = adminAnswer ? (patch.reuseAnswer ?? row.reuseAnswer) : false
    const status = patch.status ?? row.status

    await tx
      .update(callbackRequests)
      .set({ adminAnswer, reuseAnswer, status })
      .where(eq(callbackRequests.id, id))

    const changed: Record<string, unknown> = {}
    if (patch.status) changed.status = patch.status
    if (patch.adminAnswer !== undefined) changed.answer = adminAnswer !== null
    if (patch.reuseAnswer !== undefined || reuseAnswer !== row.reuseAnswer) {
      changed.reuse = reuseAnswer
    }
    await tx.insert(auditLogs).values(auditRow('UPDATE_CALLBACK', id, 'admin', changed, now))

    return { id, status, adminAnswer, reuseAnswer }
  })
}

/**
 * 복사한 요청문의 요청을 발신함으로 표시한다: 시도 횟수 +1, 마지막 발신 시각.
 * 지금도 요청문 대상인 것만 표시하고, 오늘 이미 표시한 요청은 건너뛴다(두 번 눌러도 한 번만 센다).
 */
export async function markCalled(
  db: AppDb,
  ids: readonly string[],
  now: Date = new Date()
): Promise<{ marked: number; skipped: number }> {
  const unique = [...new Set(ids)]
  return writeTx(db, async (tx) => {
    const rows = await tx
      .select({
        id: callbackRequests.id,
        status: callbackRequests.status,
        attemptCount: callbackRequests.attemptCount,
        lastCalledAt: callbackRequests.lastCalledAt,
      })
      .from(callbackRequests)
      .where(inArray(callbackRequests.id, unique))
      .all()
    const targets = rows
      .filter(
        (row) =>
          isCallTarget(row) && !(row.lastCalledAt && isSameKstDay(row.lastCalledAt, now))
      )
      .map((row) => row.id)

    if (targets.length > 0) {
      await tx
        .update(callbackRequests)
        .set({ attemptCount: sql`${callbackRequests.attemptCount} + 1`, lastCalledAt: now })
        .where(inArray(callbackRequests.id, targets))
      await tx
        .insert(auditLogs)
        .values(targets.map((id) => auditRow('MARK_CALLED', id, 'admin', {}, now)))
    }
    return { marked: targets.length, skipped: unique.length - targets.length }
  })
}

/** 어드민 화면에 넘기는 요청. 날짜는 ms */
export interface CallbackView {
  id: string
  name: string
  phone: string
  preferredTime: CallbackTime
  category: CallbackCategory
  question: string
  adminAnswer: string | null
  reuseAnswer: boolean
  status: CallbackStatus
  attemptCount: number
  lastCalledAt: number | null
  source: CallbackSource
  createdAt: number
}

export interface ReusedAnswerView {
  id: string
  question: string
  answer: string
}

export interface CallbackBoard {
  /** 직접 회신 필요: 운영자가 전화할 것 (먼저 온 것부터) */
  needsOperator: CallbackView[]
  /** 오늘 요청문에 넣을 것: 처리 전, 한 번 받지 않은 부재 (먼저 온 것부터) */
  targets: CallbackView[]
  /** 두 번 걸었는데 받지 않은 것 (최근 것부터) */
  gaveUp: CallbackView[]
  /** 완료 (최근 것부터 DONE_LIMIT 건) */
  done: CallbackView[]
  /** '다음에도 쓰기'로 고른 문답 */
  reused: ReusedAnswerView[]
}

export const DONE_LIMIT = 50

function toView(row: CallbackRequest): CallbackView {
  return {
    id: row.id,
    name: row.name,
    phone: row.phone,
    preferredTime: row.preferredTime,
    category: row.category,
    question: row.question,
    adminAnswer: row.adminAnswer,
    reuseAnswer: row.reuseAnswer,
    status: row.status,
    attemptCount: row.attemptCount,
    lastCalledAt: row.lastCalledAt?.getTime() ?? null,
    source: row.source,
    createdAt: row.createdAt.getTime(),
  }
}

/** 어드민 '전화 요청' 화면이 읽는 것 */
export async function getCallbackBoard(db: DbReader): Promise<CallbackBoard> {
  const rows = await db
    .select()
    .from(callbackRequests)
    .orderBy(asc(callbackRequests.createdAt), asc(sql`${callbackRequests}.rowid`))
    .all()

  const board: CallbackBoard = {
    needsOperator: [],
    targets: [],
    gaveUp: [],
    done: [],
    reused: [],
  }
  for (const row of rows) {
    const view = toView(row)
    if (row.status === 'DONE') board.done.push(view)
    else if (row.status === 'NEEDS_OPERATOR') board.needsOperator.push(view)
    else if (isCallTarget(row)) board.targets.push(view)
    else board.gaveUp.push(view)

    if (row.reuseAnswer && row.adminAnswer) {
      board.reused.push({ id: row.id, question: row.question, answer: row.adminAnswer })
    }
  }
  board.gaveUp.reverse()
  board.done = board.done.reverse().slice(0, DONE_LIMIT)
  return board
}
