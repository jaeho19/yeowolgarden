import { afterEach, beforeEach, describe, expect, it } from 'vitest'

import { getBankOverview } from '@/lib/bank/overview'
import { releaseOverdue } from '@/lib/bank/reconcile'
import {
  APPLIED_AT,
  DUE_AT,
  NIGHT_1,
  NIGHT_3,
  NIGHT_4,
  applyAs,
  depositRow,
  ingestAt,
  seedScenario,
  syncBoth,
  PLOT_PRICE,
} from '@/tests/helpers/bank-scenario'
import { createTestDb } from '@/tests/helpers/test-db'

type Ctx = Awaited<ReturnType<typeof createTestDb>>

/** 접수 시작 전 */
const BEFORE_OPEN = new Date('2027-01-20T09:00:00+09:00')
const HOUR_MS = 60 * 60 * 1000

describe('getBankOverview', () => {
  let ctx: Ctx
  let h: number
  let h2: number
  let k: number

  beforeEach(async () => {
    ctx = await createTestDb()
    const scenario = await seedScenario(ctx.db)
    ;[h, h2] = scenario.hojeong
    ;[k] = scenario.kjfarm
  })

  afterEach(() => ctx.close())

  describe('반영 상태', () => {
    it('반영한 적이 없으면 두 계좌 모두 비어 있다', async () => {
      const overview = await getBankOverview(ctx.db, APPLIED_AT)

      expect(overview.syncs).toEqual([
        { corp: 'HOJEONG', lastOk: null, lastFailure: null, stale: true },
        { corp: 'KJFARM', lastOk: null, lastFailure: null, stale: true },
      ])
    })

    it('마지막 성공 반영의 시각과 건수를 보여 준다', async () => {
      await applyAs(ctx.db, 1, h)
      await ingestAt(ctx.db, 'HOJEONG', [depositRow(`홍길동${h}`), depositRow('퇴비대금')])

      const [hojeong] = (await getBankOverview(ctx.db, NIGHT_1)).syncs

      expect(hojeong).toEqual({
        corp: 'HOJEONG',
        lastOk: {
          fetchedAt: NIGHT_1.toISOString(),
          source: 'AUTO_FETCH',
          received: 2,
          newCount: 2,
          matched: 1,
          unmatched: 1,
        },
        lastFailure: null,
        stale: false,
      })
    })

    it('마지막 성공이 26시간을 넘으면 stale 이다', async () => {
      await syncBoth(ctx.db, NIGHT_1)

      const fresh = await getBankOverview(ctx.db, new Date(NIGHT_1.getTime() + 26 * HOUR_MS))
      const stale = await getBankOverview(
        ctx.db,
        new Date(NIGHT_1.getTime() + 26 * HOUR_MS + 1)
      )

      expect(fresh.syncs.map((s) => s.stale)).toEqual([false, false])
      expect(stale.syncs.map((s) => s.stale)).toEqual([true, true])
    })

    it('성공 뒤에 온 실패 보고를 사유와 함께 보여 주고, 다시 성공하면 지운다', async () => {
      await syncBoth(ctx.db, NIGHT_1)
      await ingestAt(ctx.db, 'KJFARM', [], NIGHT_3, {
        status: 'FAILED',
        reason: '조회 결과 표를 찾지 못함',
      })

      const failed = (await getBankOverview(ctx.db, NIGHT_3)).syncs[1]
      expect(failed.lastOk?.fetchedAt).toBe(NIGHT_1.toISOString())
      expect(failed.lastFailure).toEqual({
        fetchedAt: NIGHT_3.toISOString(),
        reason: '조회 결과 표를 찾지 못함',
      })

      await ingestAt(ctx.db, 'KJFARM', [], NIGHT_4)
      const recovered = (await getBankOverview(ctx.db, NIGHT_4)).syncs[1]
      expect(recovered.lastOk?.fetchedAt).toBe(NIGHT_4.toISOString())
      expect(recovered.lastFailure).toBeNull()
    })

    it('접수 중이거나 입금 대기 신청이 있을 때만 미반영을 경고한다', async () => {
      // 접수 시작 전이고 신청도 없다
      expect((await getBankOverview(ctx.db, BEFORE_OPEN)).warnStale).toBe(false)
      // 접수 중
      expect((await getBankOverview(ctx.db, APPLIED_AT)).warnStale).toBe(true)

      await syncBoth(ctx.db, NIGHT_1)
      expect((await getBankOverview(ctx.db, NIGHT_1)).warnStale).toBe(false)
      // 한 계좌만 끊겨도 경고한다
      await ingestAt(ctx.db, 'HOJEONG', [], NIGHT_3)
      expect((await getBankOverview(ctx.db, NIGHT_3)).warnStale).toBe(true)
    })
  })

  describe('처리할 입금', () => {
    it('미매칭과 다른 계좌 입금을 나누고 추정 후보를 붙인다', async () => {
      const first = await applyAs(ctx.db, 1, h)
      const second = await applyAs(ctx.db, 2, h2)
      const third = await applyAs(ctx.db, 3, k, '김영희')
      await ingestAt(ctx.db, 'HOJEONG', [
        depositRow('홍길동', { txAt: new Date('2027-02-02T09:00:00+09:00') }),
        depositRow('퇴비대금', {
          txAt: new Date('2027-02-02T10:00:00+09:00'),
          amountKrw: 35_000,
        }),
        depositRow(`김영희${k}`, { txAt: new Date('2027-02-02T11:00:00+09:00') }),
      ])

      const overview = await getBankOverview(ctx.db, NIGHT_1)

      expect(overview.unmatched).toHaveLength(2)
      const [ambiguous, unrelated] = overview.unmatched
      expect(ambiguous).toMatchObject({
        corp: 'HOJEONG',
        txAt: '2027-02-02T00:00:00.000Z',
        amountKrw: PLOT_PRICE,
        depositor: '홍길동',
        bankMemo: '타행이체',
        status: 'UNMATCHED',
        reason: 'AMBIGUOUS',
      })
      expect(ambiguous.candidates.map((c) => c.id)).toEqual([
        first.applicationId,
        second.applicationId,
      ])
      expect(unrelated).toMatchObject({ reason: 'NO_CANDIDATE', candidates: [] })

      expect(overview.wrongAccount).toHaveLength(1)
      expect(overview.wrongAccount[0]).toMatchObject({
        status: 'WRONG_ACCOUNT',
        reason: null,
        depositor: `김영희${k}`,
      })
      expect(overview.wrongAccount[0].candidates.map((c) => c.id)).toEqual([
        third.applicationId,
      ])
    })

    it('확정했거나 무관하다고 표시한 입금은 나오지 않는다', async () => {
      await applyAs(ctx.db, 1, h)
      await ingestAt(ctx.db, 'HOJEONG', [depositRow(`홍길동${h}`)])

      const overview = await getBankOverview(ctx.db, NIGHT_1)

      expect(overview.unmatched).toEqual([])
      expect(overview.wrongAccount).toEqual([])
    })

    it('직접 찾아 연결할 신청에는 입금 대기와 해제된 신청만 있다', async () => {
      const pending = await applyAs(ctx.db, 1, h)
      await applyAs(ctx.db, 2, h2, '김영희')
      await ingestAt(ctx.db, 'HOJEONG', [depositRow(`김영희${h2}`)])

      const overview = await getBankOverview(ctx.db, NIGHT_1)

      expect(overview.linkable.map((a) => a.id)).toEqual([pending.applicationId])
      expect(overview.linkable[0]).toMatchObject({
        status: 'PENDING_PAYMENT',
        plotNumber: h,
        corp: 'HOJEONG',
        applicantName: '홍길동',
        depositorName: `홍길동${h}`,
      })
    })
  })

  describe('기한 지난 미입금', () => {
    it('기한 전에는 목록에 없다', async () => {
      await applyAs(ctx.db, 1, h)

      expect((await getBankOverview(ctx.db, NIGHT_1)).overdue).toEqual([])
    })

    it('두 계좌가 기한 뒤에 반영되기 전에는 반영 대기, 반영되면 해제 가능이다', async () => {
      const { applicationId } = await applyAs(ctx.db, 1, h)
      await syncBoth(ctx.db, NIGHT_1)

      const waiting = await getBankOverview(ctx.db, NIGHT_3)
      expect(waiting.overdue).toEqual([
        {
          id: applicationId,
          plotNumber: h,
          corp: 'HOJEONG',
          applicantName: '홍길동',
          applicantPhone: '01010000001',
          depositorName: `홍길동${h}`,
          altDepositorName: null,
          paymentDueAt: DUE_AT.toISOString(),
          state: 'WAITING_SYNC',
        },
      ])

      await syncBoth(ctx.db, NIGHT_3)
      const ready = await getBankOverview(ctx.db, NIGHT_4)
      expect(ready.overdue[0].state).toBe('RELEASABLE')
    })

    it('처리 안 된 입금의 후보면 입금 확인 필요로 나온다', async () => {
      await applyAs(ctx.db, 1, h)
      await ingestAt(
        ctx.db,
        'HOJEONG',
        [depositRow(`홍길동${h}`, { amountKrw: 10_000 })],
        NIGHT_3
      )
      await ingestAt(ctx.db, 'KJFARM', [], NIGHT_3)

      const overview = await getBankOverview(ctx.db, NIGHT_4)

      expect(overview.overdue[0].state).toBe('DEPOSIT_UNRESOLVED')
    })

    it('화면이 해제 가능이라고 한 신청은 실제로 해제된다', async () => {
      await applyAs(ctx.db, 1, h)
      await applyAs(ctx.db, 2, k, '김영희')
      await syncBoth(ctx.db, NIGHT_3)

      const overview = await getBankOverview(ctx.db, NIGHT_4)
      const ids = overview.overdue
        .filter((item) => item.state === 'RELEASABLE')
        .map((item) => item.id)
      const result = await releaseOverdue(ctx.db, ids, NIGHT_4)

      expect(result).toEqual({ released: [h, k].sort((a, b) => a - b), skipped: 0 })
      expect((await getBankOverview(ctx.db, NIGHT_4)).overdue).toEqual([])
    })
  })
})
