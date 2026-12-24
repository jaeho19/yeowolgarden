import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { eq } from 'drizzle-orm'

import {
  applications,
  auditLogs,
  bankSyncs,
  bankTransactions,
  plots,
} from '@/db/schema'
import { ingestDeposits } from '@/lib/bank/ingest'
import { cancelOwnApplication, setAltDepositorName } from '@/lib/claims'
import {
  NIGHT_1,
  NIGHT_3,
  applyAs,
  depositRow,
  ingestAt,
  seedScenario,
  PLOT_PRICE,
} from '@/tests/helpers/bank-scenario'
import { createTestDb } from '@/tests/helpers/test-db'

type Ctx = Awaited<ReturnType<typeof createTestDb>>

describe('ingestDeposits', () => {
  let ctx: Ctx
  /** 호정 구획 둘, 케이제이팜 구획 하나 */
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

  const appOf = async (userId: string) => {
    const row = await ctx.db
      .select()
      .from(applications)
      .where(eq(applications.userId, userId))
      .get()
    if (!row) throw new Error(`${userId} 의 신청 없음`)
    return row
  }
  const plotOf = async (plotNumber: number) => {
    const row = await ctx.db
      .select()
      .from(plots)
      .where(eq(plots.plotNumber, plotNumber))
      .get()
    if (!row) throw new Error(`구획 ${plotNumber} 없음`)
    return row
  }
  const bankRows = () =>
    ctx.db.select().from(bankTransactions).orderBy(bankTransactions.txAt).all()
  const syncs = () => ctx.db.select().from(bankSyncs).all()
  const confirmLogs = () =>
    ctx.db
      .select()
      .from(auditLogs)
      .where(eq(auditLogs.action, 'CONFIRM_PAYMENT'))
      .all()

  describe('확정', () => {
    it('입금자명과 금액이 맞으면 신청과 구획이 확정된다', async () => {
      await applyAs(ctx.db, 1, h)

      const result = await ingestAt(ctx.db, 'HOJEONG', [depositRow(`홍길동${h}`)])

      expect(result).toEqual({
        received: 1,
        new: 1,
        matched: 1,
        unmatched: 0,
        rematched: 0,
        done: true,
      })
      const app = await appOf('user-1')
      expect(app.status).toBe('CONFIRMED')
      expect(app.confirmedAt).toEqual(NIGHT_1)
      const plot = await plotOf(h)
      expect(plot.status).toBe('CONFIRMED')
      expect(plot.applicationId).toBe(app.id)

      const [row] = await bankRows()
      expect(row).toMatchObject({
        corp: 'HOJEONG',
        amountKrw: PLOT_PRICE,
        depositorRaw: `홍길동${h}`,
        bankMemo: '타행이체',
        matchStatus: 'MATCHED',
        matchReason: null,
        applicationId: app.id,
        matchedBy: 'AUTO',
        source: 'AUTO_FETCH',
      })
    })

    it('변경 기록에 system:bank 로 남기고 이름은 적지 않는다', async () => {
      await applyAs(ctx.db, 1, h)
      await ingestAt(ctx.db, 'HOJEONG', [depositRow(`홍길동${h}`)])

      const app = await appOf('user-1')
      const [row] = await bankRows()
      const [log] = await confirmLogs()
      expect(log).toMatchObject({
        targetType: 'Application',
        targetId: app.id,
        actor: 'system:bank',
      })
      expect(JSON.parse(log.payload ?? '{}')).toEqual({
        plotNumber: h,
        bankTransactionId: row.id,
        by: 'AUTO',
      })
      expect(log.payload).not.toContain('홍길동')
    })

    it('기한이 지났어도 해제 전이면 확정한다', async () => {
      await applyAs(ctx.db, 1, h)

      await ingestAt(ctx.db, 'HOJEONG', [depositRow('홍길동')], NIGHT_3)

      expect((await appOf('user-1')).status).toBe('CONFIRMED')
    })

    it('다른 이름으로 입금했어요에 적은 이름으로 확정한다', async () => {
      await applyAs(ctx.db, 1, h)
      await setAltDepositorName(ctx.db, 'user-1', '김영희', NIGHT_1)

      const result = await ingestAt(ctx.db, 'HOJEONG', [depositRow('김영희')])

      expect(result.matched).toBe(1)
      expect((await appOf('user-1')).status).toBe('CONFIRMED')
    })
  })

  describe('같은 입금은 한 번만', () => {
    it('같은 입금을 두 번 넣어도 한 번만 확정한다', async () => {
      await applyAs(ctx.db, 1, h)
      const row = depositRow(`홍길동${h}`)

      await ingestAt(ctx.db, 'HOJEONG', [row])
      const again = await ingestAt(ctx.db, 'HOJEONG', [row], NIGHT_3)

      expect(again).toEqual({
        received: 1,
        new: 0,
        matched: 0,
        unmatched: 0,
        rematched: 0,
        done: true,
      })
      expect(await bankRows()).toHaveLength(1)
      expect(await confirmLogs()).toHaveLength(1)
      expect((await appOf('user-1')).confirmedAt).toEqual(NIGHT_1)
    })

    it('한 번에 같은 줄이 두 번 들어 있어도 한 번만 넣는다', async () => {
      const row = depositRow('퇴비대금')

      const result = await ingestAt(ctx.db, 'HOJEONG', [row, { ...row }])

      expect(result.received).toBe(2)
      expect(result.new).toBe(1)
      expect(await bankRows()).toHaveLength(1)
    })

    it('자동 조회로 본 입금이 파일 올리기로 또 들어와도 한 번만 처리한다', async () => {
      await applyAs(ctx.db, 1, h)
      const row = depositRow(`홍길동${h}`)
      await ingestAt(ctx.db, 'HOJEONG', [row])

      const again = await ingestAt(ctx.db, 'HOJEONG', [row], NIGHT_3, {
        source: 'FILE_UPLOAD',
      })

      expect(again.new).toBe(0)
      const rows = await bankRows()
      expect(rows).toHaveLength(1)
      expect(rows[0].source).toBe('AUTO_FETCH')
    })

    it('한 사람이 두 번 보낸 입금은 한 번만 확정하고 나머지는 미매칭으로 남긴다', async () => {
      await applyAs(ctx.db, 1, h)

      const result = await ingestAt(ctx.db, 'HOJEONG', [
        depositRow(`홍길동${h}`, { txAt: new Date('2027-02-02T10:00:00+09:00') }),
        depositRow(`홍길동${h}`, { txAt: new Date('2027-02-02T10:00:30+09:00') }),
      ])

      expect(result).toMatchObject({ new: 2, matched: 1, unmatched: 1 })
      const app = await appOf('user-1')
      const [first, second] = await bankRows()
      expect(first.matchStatus).toBe('MATCHED')
      expect(second).toMatchObject({
        matchStatus: 'UNMATCHED',
        matchReason: 'ALREADY_CONFIRMED',
        applicationId: app.id,
        matchedBy: null,
      })
      expect(await confirmLogs()).toHaveLength(1)
    })

    it('오래된 입금부터 처리한다', async () => {
      await applyAs(ctx.db, 1, h)

      await ingestAt(ctx.db, 'HOJEONG', [
        depositRow('홍길동', { txAt: new Date('2027-02-02T15:00:00+09:00') }),
        depositRow('홍길동', { txAt: new Date('2027-02-02T09:00:00+09:00') }),
      ])

      const [early, late] = await bankRows()
      expect(early.matchStatus).toBe('MATCHED')
      expect(late.matchReason).toBe('ALREADY_CONFIRMED')
    })
  })

  describe('확정하지 않는 입금', () => {
    it('다른 계좌로 들어온 입금은 자동으로 확정하지 않는다', async () => {
      await applyAs(ctx.db, 1, k)

      const result = await ingestAt(ctx.db, 'HOJEONG', [depositRow(`홍길동${k}`)])

      expect(result).toMatchObject({ new: 1, matched: 0, unmatched: 1 })
      const app = await appOf('user-1')
      expect(app.status).toBe('PENDING_PAYMENT')
      expect((await plotOf(k)).status).toBe('HELD')
      const [row] = await bankRows()
      expect(row).toMatchObject({
        matchStatus: 'WRONG_ACCOUNT',
        matchReason: null,
        applicationId: app.id,
        matchedBy: null,
      })
      expect(await confirmLogs()).toHaveLength(0)
    })

    it('금액이 다르면 확정하지 않고 후보를 남긴다', async () => {
      await applyAs(ctx.db, 1, h)

      await ingestAt(ctx.db, 'HOJEONG', [
        depositRow(`홍길동${h}`, { amountKrw: 10_000 }),
      ])

      const app = await appOf('user-1')
      expect(app.status).toBe('PENDING_PAYMENT')
      const [row] = await bankRows()
      expect(row).toMatchObject({
        matchStatus: 'UNMATCHED',
        matchReason: 'AMOUNT_MISMATCH',
        applicationId: app.id,
      })
    })

    it('맞는 신청이 없는 입금은 미매칭으로 저장한다', async () => {
      await applyAs(ctx.db, 1, h)

      await ingestAt(ctx.db, 'HOJEONG', [
        depositRow('퇴비대금', { amountKrw: 35_000, bankMemo: null }),
      ])

      const [row] = await bankRows()
      expect(row).toMatchObject({
        matchStatus: 'UNMATCHED',
        matchReason: 'NO_CANDIDATE',
        applicationId: null,
        bankMemo: null,
      })
      expect((await appOf('user-1')).status).toBe('PENDING_PAYMENT')
    })

    it('이름이 같은 신청이 둘이면 확정하지 않는다', async () => {
      await applyAs(ctx.db, 1, h)
      await applyAs(ctx.db, 2, h2)

      await ingestAt(ctx.db, 'HOJEONG', [depositRow('홍길동')])

      const [row] = await bankRows()
      expect(row).toMatchObject({ matchStatus: 'UNMATCHED', matchReason: 'AMBIGUOUS' })
      expect((await appOf('user-1')).status).toBe('PENDING_PAYMENT')
      expect((await appOf('user-2')).status).toBe('PENDING_PAYMENT')
    })
  })

  describe('다시 대조', () => {
    it('입금이 먼저 들어오고 실제 입금자명을 나중에 적으면 다음 반영 때 확정된다', async () => {
      await applyAs(ctx.db, 1, h)
      await ingestAt(ctx.db, 'HOJEONG', [depositRow('김영희')])
      expect((await bankRows())[0].matchReason).toBe('NO_CANDIDATE')

      await setAltDepositorName(ctx.db, 'user-1', '김영희', NIGHT_1)
      const result = await ingestAt(ctx.db, 'HOJEONG', [], NIGHT_3)

      expect(result).toEqual({
        received: 0,
        new: 0,
        matched: 0,
        unmatched: 0,
        rematched: 1,
        done: true,
      })
      const app = await appOf('user-1')
      expect(app.status).toBe('CONFIRMED')
      expect(app.confirmedAt).toEqual(NIGHT_3)
      expect((await bankRows())[0]).toMatchObject({
        matchStatus: 'MATCHED',
        matchReason: null,
        applicationId: app.id,
        matchedBy: 'AUTO',
      })
    })

    it('다른 계좌의 반영 때도 다시 대조한다', async () => {
      await applyAs(ctx.db, 1, h)
      await ingestAt(ctx.db, 'HOJEONG', [depositRow('김영희')])
      await setAltDepositorName(ctx.db, 'user-1', '김영희', NIGHT_1)

      const result = await ingestAt(ctx.db, 'KJFARM', [], NIGHT_3)

      expect(result.rematched).toBe(1)
      expect((await appOf('user-1')).status).toBe('CONFIRMED')
    })

    it('이름이 같던 신청 하나가 취소되면 남은 신청으로 확정된다', async () => {
      await applyAs(ctx.db, 1, h)
      await applyAs(ctx.db, 2, h2)
      await ingestAt(ctx.db, 'HOJEONG', [depositRow('홍길동')])

      await cancelOwnApplication(ctx.db, 'user-2', NIGHT_1)
      const result = await ingestAt(ctx.db, 'HOJEONG', [], NIGHT_3)

      expect(result.rematched).toBe(1)
      expect((await appOf('user-1')).status).toBe('CONFIRMED')
    })

    it('여전히 못 맞추면 그대로 둔다', async () => {
      await ingestAt(ctx.db, 'HOJEONG', [depositRow('박철수')])

      const result = await ingestAt(ctx.db, 'HOJEONG', [], NIGHT_3)

      expect(result.rematched).toBe(0)
      expect((await bankRows())[0]).toMatchObject({
        matchStatus: 'UNMATCHED',
        matchReason: 'NO_CANDIDATE',
      })
    })
  })

  describe('반영 기록', () => {
    it('0건이어도 성공 기록을 남긴다', async () => {
      await ingestAt(ctx.db, 'KJFARM', [])

      const [sync] = await syncs()
      expect(sync).toMatchObject({
        corp: 'KJFARM',
        status: 'OK',
        source: 'AUTO_FETCH',
        received: 0,
        newCount: 0,
        matched: 0,
        unmatched: 0,
        reason: null,
      })
      expect(sync.fetchedAt).toEqual(NIGHT_1)
    })

    it('건수를 함께 남긴다', async () => {
      await applyAs(ctx.db, 1, h)

      await ingestAt(ctx.db, 'HOJEONG', [
        depositRow(`홍길동${h}`),
        depositRow('퇴비대금'),
      ])

      expect((await syncs())[0]).toMatchObject({
        received: 2,
        newCount: 2,
        matched: 1,
        unmatched: 1,
      })
    })

    it('실패 보고는 사유와 함께 남기고 입금은 넣지 않는다', async () => {
      const result = await ingestAt(
        ctx.db,
        'HOJEONG',
        [depositRow('홍길동')],
        NIGHT_1,
        { status: 'FAILED', reason: '조회 결과 표를 찾지 못함' }
      )

      expect(result).toEqual({
        received: 0,
        new: 0,
        matched: 0,
        unmatched: 0,
        rematched: 0,
        done: true,
      })
      expect(await bankRows()).toHaveLength(0)
      expect((await syncs())[0]).toMatchObject({
        corp: 'HOJEONG',
        status: 'FAILED',
        reason: '조회 결과 표를 찾지 못함',
      })
    })

    it('조회 시각이 서버 시각보다 앞서 있으면 서버 시각으로 적는다', async () => {
      await ingestDeposits(
        ctx.db,
        {
          corp: 'HOJEONG',
          source: 'AUTO_FETCH',
          status: 'OK',
          fetchedAt: NIGHT_3,
          rows: [],
        },
        NIGHT_1
      )

      expect((await syncs())[0].fetchedAt).toEqual(NIGHT_1)
    })
  })

  describe('시간이 모자랄 때', () => {
    it('처리한 데까지만 하고 done: false 를 준다. 다시 보내면 이어서 한다', async () => {
      await applyAs(ctx.db, 1, h, '홍길동')
      await applyAs(ctx.db, 2, h2, '김영희')
      await applyAs(ctx.db, 3, k, '박철수')
      const rows = [
        depositRow(`홍길동${h}`),
        depositRow(`김영희${h2}`),
        depositRow('퇴비대금'),
      ]
      const send = () =>
        ingestDeposits(
          ctx.db,
          {
            corp: 'HOJEONG',
            source: 'AUTO_FETCH',
            status: 'OK',
            fetchedAt: NIGHT_1,
            rows,
          },
          NIGHT_1,
          { budgetMs: 0 }
        )

      // 시간이 없어도 한 건은 처리한다
      expect(await send()).toMatchObject({ new: 1, done: false })
      expect(await syncs()).toHaveLength(0)

      expect(await send()).toMatchObject({ new: 1, done: false })
      expect(await send()).toMatchObject({ received: 3, new: 1, done: true })

      expect(await bankRows()).toHaveLength(3)
      expect((await appOf('user-1')).status).toBe('CONFIRMED')
      expect((await appOf('user-2')).status).toBe('CONFIRMED')
      // 반영 기록은 다 끝났을 때 한 번만 남는다
      expect(await syncs()).toHaveLength(1)
    })
  })
})
