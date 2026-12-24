import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { eq } from 'drizzle-orm'

import { auditLogs, callbackRequests } from '@/db/schema'
import {
  DONE_LIMIT,
  getCallbackBoard,
  markCalled,
  saveCallbackRequest,
  submitCallbackRequest,
  updateCallbackRequest,
  type CallbackInput,
} from '@/lib/callbacks'
import { DomainError } from '@/lib/errors'
import type { CallbackStatus } from '@/lib/schemas/callback'
import { createTestDb } from '@/tests/helpers/test-db'

type Ctx = Awaited<ReturnType<typeof createTestDb>>

const HOUR_MS = 60 * 60 * 1000
/** 2027-02-01(월) 오전 10시 */
const T0 = new Date('2027-02-01T10:00:00+09:00')
const at = (hours: number) => new Date(T0.getTime() + hours * HOUR_MS)

function input(over: Partial<CallbackInput> = {}): CallbackInput {
  return {
    name: '홍길동',
    phone: '01012345678',
    preferredTime: 'MORNING',
    category: 'APPLY',
    question: '신청은 어떻게 하나요?',
    ...over,
  }
}

describe('전화 상담 요청', () => {
  let ctx: Ctx

  beforeEach(async () => {
    ctx = await createTestDb()
  })

  afterEach(() => {
    ctx.close()
  })

  const rows = () => ctx.db.select().from(callbackRequests).all()
  const rowOf = async (id: string) => {
    const row = await ctx.db
      .select()
      .from(callbackRequests)
      .where(eq(callbackRequests.id, id))
      .get()
    if (!row) throw new Error(`요청 ${id} 없음`)
    return row
  }
  /** 테스트 준비: 상태와 시도 횟수를 바로 바꾼다 */
  const force = (id: string, status: CallbackStatus, attemptCount = 0) =>
    ctx.db
      .update(callbackRequests)
      .set({ status, attemptCount })
      .where(eq(callbackRequests.id, id))

  describe('saveCallbackRequest', () => {
    it('새 번호면 처리 전 요청을 만들고, 기록에는 이름·번호·문의를 넣지 않는다', async () => {
      const result = await saveCallbackRequest(ctx.db, input(), 'WEB', T0)

      expect(result.appended).toBe(false)
      expect(await rowOf(result.id)).toMatchObject({
        name: '홍길동',
        phone: '01012345678',
        preferredTime: 'MORNING',
        category: 'APPLY',
        question: '신청은 어떻게 하나요?',
        consentAt: T0,
        status: 'NEW',
        attemptCount: 0,
        lastCalledAt: null,
        adminAnswer: null,
        reuseAnswer: false,
        source: 'WEB',
        createdAt: T0,
      })
      const logs = await ctx.db.select().from(auditLogs).all()
      expect(logs).toHaveLength(1)
      expect(logs[0]).toMatchObject({
        action: 'CREATE_CALLBACK',
        targetType: 'CallbackRequest',
        targetId: result.id,
        actor: 'public',
      })
      for (const secret of ['홍길동', '01012345678', '신청은']) {
        expect(logs[0].payload).not.toContain(secret)
      }
    })

    it('같은 번호의 처리 전 요청이 있으면 덧붙인다', async () => {
      const first = await saveCallbackRequest(ctx.db, input(), 'WEB', T0)

      const second = await saveCallbackRequest(
        ctx.db,
        input({
          name: '홍길순',
          preferredTime: 'AFTERNOON',
          category: 'PAYMENT',
          question: '입금은 언제까지 하나요?',
        }),
        'WEB',
        at(4)
      )

      expect(second).toEqual({ id: first.id, appended: true })
      expect(await rows()).toHaveLength(1)
      expect(await rowOf(first.id)).toMatchObject({
        name: '홍길순',
        preferredTime: 'AFTERNOON',
        category: 'PAYMENT',
        question:
          '신청은 어떻게 하나요? [추가 2월 1일(월) 오후 2시 · 체험비·입금] 입금은 언제까지 하나요?',
        consentAt: at(4),
        createdAt: T0,
      })
      const actions = (await ctx.db.select().from(auditLogs).all()).map((log) => log.action)
      expect(actions).toEqual(['CREATE_CALLBACK', 'APPEND_CALLBACK'])
    })

    it('하나라도 기타면 기타로 남는다', async () => {
      const first = await saveCallbackRequest(ctx.db, input({ category: 'OTHER' }), 'WEB', T0)
      await saveCallbackRequest(ctx.db, input({ category: 'RULES', question: '개를 데려가도 되나요?' }), 'WEB', at(1))

      expect((await rowOf(first.id)).category).toBe('OTHER')
    })

    it('같은 글을 두 번 보내거나 내용 없이 다시 보내면 문의는 그대로다', async () => {
      const first = await saveCallbackRequest(ctx.db, input(), 'WEB', T0)
      await saveCallbackRequest(ctx.db, input(), 'WEB', at(1))
      await saveCallbackRequest(ctx.db, input({ question: '' }), 'WEB', at(2))

      expect((await rowOf(first.id)).question).toBe('신청은 어떻게 하나요?')
    })

    it.each<[CallbackStatus, number]>([
      ['NEEDS_OPERATOR', 0],
      ['NO_ANSWER', 1],
    ])('%s(시도 %i회)에도 덧붙인다', async (status, attempts) => {
      const first = await saveCallbackRequest(ctx.db, input(), 'WEB', T0)
      await force(first.id, status, attempts)

      const again = await saveCallbackRequest(ctx.db, input({ question: '또 궁금한 것' }), 'WEB', at(1))

      expect(again).toEqual({ id: first.id, appended: true })
      expect((await rowOf(first.id)).status).toBe(status)
    })

    it.each<[CallbackStatus, number]>([
      ['DONE', 1],
      ['NO_ANSWER', 2],
    ])('%s(시도 %i회)면 끝난 요청이라 새로 만든다', async (status, attempts) => {
      const first = await saveCallbackRequest(ctx.db, input(), 'WEB', T0)
      await force(first.id, status, attempts)

      const again = await saveCallbackRequest(ctx.db, input(), 'WEB', at(1))

      expect(again.appended).toBe(false)
      expect(again.id).not.toBe(first.id)
      expect(await rows()).toHaveLength(2)
    })

    it('다른 번호는 따로 만든다', async () => {
      await saveCallbackRequest(ctx.db, input(), 'WEB', T0)
      await saveCallbackRequest(ctx.db, input({ phone: '01098765432' }), 'WEB', at(1))

      expect(await rows()).toHaveLength(2)
    })

    it('덧붙인 문의가 1,500자를 넘으면 CALLBACK_FULL, 앞선 요청은 그대로다', async () => {
      const first = await saveCallbackRequest(ctx.db, input({ question: '가'.repeat(300) }), 'WEB', T0)
      for (let i = 1; i <= 4; i++) {
        await saveCallbackRequest(ctx.db, input({ question: String(i).repeat(250) }), 'WEB', at(i))
      }
      const before = (await rowOf(first.id)).question

      await expect(
        saveCallbackRequest(ctx.db, input({ question: '나'.repeat(300) }), 'WEB', at(6))
      ).rejects.toMatchObject({ code: 'CALLBACK_FULL' })
      expect((await rowOf(first.id)).question).toBe(before)
    })

    it('운영자가 번호만 받아 넣으면 이름이 비고, 덧붙일 때 앞선 이름을 지우지 않는다', async () => {
      const first = await saveCallbackRequest(ctx.db, input(), 'WEB', T0)
      const again = await saveCallbackRequest(
        ctx.db,
        input({ name: '', question: '', category: 'OTHER' }),
        'ADMIN',
        at(1)
      )
      const onlyNumber = await saveCallbackRequest(
        ctx.db,
        input({ name: '', phone: '021234567', question: '', category: 'OTHER' }),
        'ADMIN',
        at(2)
      )

      expect(again.appended).toBe(true)
      expect((await rowOf(first.id)).name).toBe('홍길동')
      expect(await rowOf(onlyNumber.id)).toMatchObject({ name: '', question: '', source: 'ADMIN' })
      const log = (await ctx.db.select().from(auditLogs).all()).find(
        (row) => row.targetId === onlyNumber.id
      )
      expect(log?.actor).toBe('admin')
    })
  })

  describe('submitCallbackRequest', () => {
    const form = {
      name: '홍길동',
      phone: '01012345678',
      preferredTime: 'ANY' as const,
      category: 'APPLY' as const,
      question: '',
      consent: true as const,
    }

    it('홈페이지 요청으로 저장한다', async () => {
      expect(await submitCallbackRequest(ctx.db, form, T0)).toEqual({ saved: true })
      expect(await rows()).toHaveLength(1)
      expect((await rows())[0].source).toBe('WEB')
    })

    it('숨긴 칸이 채워져 있으면 저장하지 않는다', async () => {
      expect(await submitCallbackRequest(ctx.db, { ...form, website: 'x' }, T0)).toEqual({
        saved: false,
      })
      expect(await rows()).toHaveLength(0)
      expect(await ctx.db.select().from(auditLogs).all()).toHaveLength(0)
    })
  })

  describe('updateCallbackRequest', () => {
    it('답과 다음에도 쓰기, 결과를 저장하고 기록에는 답 내용을 넣지 않는다', async () => {
      const { id } = await saveCallbackRequest(ctx.db, input({ category: 'OTHER' }), 'WEB', T0)

      const result = await updateCallbackRequest(
        ctx.db,
        id,
        { adminAnswer: '네, 됩니다.', reuseAnswer: true },
        at(1)
      )
      await updateCallbackRequest(ctx.db, id, { status: 'DONE' }, at(2))

      expect(result).toEqual({ id, status: 'NEW', adminAnswer: '네, 됩니다.', reuseAnswer: true })
      expect(await rowOf(id)).toMatchObject({
        adminAnswer: '네, 됩니다.',
        reuseAnswer: true,
        status: 'DONE',
      })
      const logs = (await ctx.db.select().from(auditLogs).all()).filter(
        (log) => log.action === 'UPDATE_CALLBACK'
      )
      expect(logs.map((log) => JSON.parse(log.payload ?? '{}'))).toEqual([
        { answer: true, reuse: true },
        { status: 'DONE' },
      ])
      expect(logs.every((log) => log.actor === 'admin')).toBe(true)
    })

    it('답을 지우면 다음에도 쓰기도 풀린다', async () => {
      const { id } = await saveCallbackRequest(ctx.db, input(), 'WEB', T0)
      await updateCallbackRequest(ctx.db, id, { adminAnswer: '답', reuseAnswer: true }, at(1))

      await updateCallbackRequest(ctx.db, id, { adminAnswer: '' }, at(2))

      expect(await rowOf(id)).toMatchObject({ adminAnswer: null, reuseAnswer: false })
    })

    it('답 없이 다음에도 쓰기를 고르면 VALIDATION_FAILED', async () => {
      const { id } = await saveCallbackRequest(ctx.db, input(), 'WEB', T0)

      const error = await updateCallbackRequest(ctx.db, id, { reuseAnswer: true }, at(1)).catch(
        (e: unknown) => e
      )

      expect(error).toBeInstanceOf(DomainError)
      expect(error).toMatchObject({
        code: 'VALIDATION_FAILED',
        message: '답을 적어야 다음에도 쓸 수 있습니다.',
      })
    })

    it('없는 요청이면 NOT_FOUND', async () => {
      await expect(
        updateCallbackRequest(ctx.db, 'none', { status: 'DONE' }, T0)
      ).rejects.toMatchObject({ code: 'NOT_FOUND' })
    })
  })

  describe('markCalled', () => {
    it('대상인 요청만 시도 횟수를 올리고 마지막 발신 시각을 적는다', async () => {
      const fresh = await saveCallbackRequest(ctx.db, input(), 'WEB', T0)
      const missedOnce = await saveCallbackRequest(ctx.db, input({ phone: '01000000002' }), 'WEB', T0)
      const done = await saveCallbackRequest(ctx.db, input({ phone: '01000000003' }), 'WEB', T0)
      const operator = await saveCallbackRequest(ctx.db, input({ phone: '01000000004' }), 'WEB', T0)
      await force(missedOnce.id, 'NO_ANSWER', 1)
      await force(done.id, 'DONE')
      await force(operator.id, 'NEEDS_OPERATOR')

      const result = await markCalled(
        ctx.db,
        [fresh.id, missedOnce.id, done.id, operator.id, 'none'],
        at(1)
      )

      expect(result).toEqual({ marked: 2, skipped: 3 })
      expect(await rowOf(fresh.id)).toMatchObject({ attemptCount: 1, lastCalledAt: at(1), status: 'NEW' })
      expect(await rowOf(missedOnce.id)).toMatchObject({ attemptCount: 2, lastCalledAt: at(1) })
      expect(await rowOf(done.id)).toMatchObject({ attemptCount: 0, lastCalledAt: null })
      expect(await rowOf(operator.id)).toMatchObject({ attemptCount: 0, lastCalledAt: null })
      const logs = (await ctx.db.select().from(auditLogs).all()).filter(
        (log) => log.action === 'MARK_CALLED'
      )
      expect(logs.map((log) => log.targetId).sort()).toEqual([fresh.id, missedOnce.id].sort())
    })

    it('같은 날 두 번 눌러도 한 번만 센다. 다음 날에는 다시 센다', async () => {
      const { id } = await saveCallbackRequest(ctx.db, input(), 'WEB', T0)

      await markCalled(ctx.db, [id], at(1))
      const again = await markCalled(ctx.db, [id, id], at(5))
      expect(again).toEqual({ marked: 0, skipped: 1 })
      expect((await rowOf(id)).attemptCount).toBe(1)

      await markCalled(ctx.db, [id], at(24))
      expect((await rowOf(id)).attemptCount).toBe(2)
    })
  })

  describe('getCallbackBoard', () => {
    it('직접 회신 필요, 오늘 걸 사람, 두 번 부재, 완료, 다음에도 쓰는 문답으로 나눈다', async () => {
      const a = await saveCallbackRequest(ctx.db, input({ phone: '01000000001' }), 'WEB', T0)
      const b = await saveCallbackRequest(ctx.db, input({ phone: '01000000002' }), 'WEB', at(1))
      const c = await saveCallbackRequest(ctx.db, input({ phone: '01000000003' }), 'WEB', at(2))
      const d = await saveCallbackRequest(ctx.db, input({ phone: '01000000004' }), 'WEB', at(3))
      const e = await saveCallbackRequest(ctx.db, input({ phone: '01000000005' }), 'WEB', at(4))
      const f = await saveCallbackRequest(ctx.db, input({ phone: '01000000006' }), 'WEB', at(5))
      await force(b.id, 'NO_ANSWER', 1)
      await force(c.id, 'NO_ANSWER', 2)
      await force(d.id, 'DONE', 1)
      await force(e.id, 'NEEDS_OPERATOR', 1)
      await updateCallbackRequest(ctx.db, d.id, { adminAnswer: '네.', reuseAnswer: true }, at(6))
      await updateCallbackRequest(ctx.db, f.id, { adminAnswer: '아직 안 씀' }, at(6))

      const board = await getCallbackBoard(ctx.db)

      expect(board.targets.map((row) => row.id)).toEqual([a.id, b.id, f.id])
      expect(board.needsOperator.map((row) => row.id)).toEqual([e.id])
      expect(board.gaveUp.map((row) => row.id)).toEqual([c.id])
      expect(board.done.map((row) => row.id)).toEqual([d.id])
      expect(board.reused).toEqual([
        { id: d.id, question: '신청은 어떻게 하나요?', answer: '네.' },
      ])
      expect(board.targets[0]).toEqual({
        id: a.id,
        name: '홍길동',
        phone: '01000000001',
        preferredTime: 'MORNING',
        category: 'APPLY',
        question: '신청은 어떻게 하나요?',
        adminAnswer: null,
        reuseAnswer: false,
        status: 'NEW',
        attemptCount: 0,
        lastCalledAt: null,
        source: 'WEB',
        createdAt: T0.getTime(),
      })
    })

    it(`완료는 최근 것부터 ${DONE_LIMIT}건만`, async () => {
      for (let i = 0; i < DONE_LIMIT + 2; i++) {
        const { id } = await saveCallbackRequest(
          ctx.db,
          input({ phone: `0100000${String(i).padStart(4, '0')}` }),
          'WEB',
          at(i)
        )
        await force(id, 'DONE')
      }

      const { done } = await getCallbackBoard(ctx.db)

      expect(done).toHaveLength(DONE_LIMIT)
      expect(done[0].createdAt).toBe(at(DONE_LIMIT + 1).getTime())
    })
  })
})
