import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { eq } from 'drizzle-orm'

import { applications, auditLogs, bankTransactions, plots } from '@/db/schema'
import {
  ignoreTransaction,
  linkTransaction,
  releaseOverdue,
  reviveApplication,
} from '@/lib/bank/reconcile'
import { countMissedClaims } from '@/lib/claims'
import {
  NIGHT_1,
  NIGHT_3,
  NIGHT_4,
  applyAs,
  codeOf,
  depositRow,
  ingestAt,
  seedScenario,
  syncBoth,
} from '@/tests/helpers/bank-scenario'
import { createTestDb } from '@/tests/helpers/test-db'

type Ctx = Awaited<ReturnType<typeof createTestDb>>

describe('운영자의 입금 대조 처리', () => {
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

  const appById = async (id: string) => {
    const row = await ctx.db
      .select()
      .from(applications)
      .where(eq(applications.id, id))
      .get()
    if (!row) throw new Error(`신청 ${id} 없음`)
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
    ctx.db.select().from(bankTransactions).orderBy(bankTransactions.createdAt).all()
  const logsOf = (action: string) =>
    ctx.db.select().from(auditLogs).where(eq(auditLogs.action, action)).all()

  /** n번 회원이 신청한 뒤 기한을 넘겨 해제된다 */
  async function applyAndRelease(n: number, plotNumber: number): Promise<string> {
    const { applicationId } = await applyAs(ctx.db, n, plotNumber)
    await syncBoth(ctx.db, NIGHT_3)
    await releaseOverdue(ctx.db, [applicationId], NIGHT_4)
    return applicationId
  }

  describe('releaseOverdue (일괄 해제)', () => {
    it('거래내역이 반영되기 전에는 해제되지 않는다', async () => {
      const { applicationId } = await applyAs(ctx.db, 1, h)

      const result = await releaseOverdue(ctx.db, [applicationId], NIGHT_3)

      expect(result).toEqual({ released: [], skipped: 1 })
      expect((await appById(applicationId)).status).toBe('PENDING_PAYMENT')
      expect((await plotOf(h)).status).toBe('HELD')
    })

    it('한 계좌만 반영됐으면 해제되지 않는다', async () => {
      const { applicationId } = await applyAs(ctx.db, 1, h)
      await ingestAt(ctx.db, 'HOJEONG', [], NIGHT_3)

      const result = await releaseOverdue(ctx.db, [applicationId], NIGHT_4)

      expect(result.released).toEqual([])
      expect((await appById(applicationId)).status).toBe('PENDING_PAYMENT')
    })

    it('두 계좌의 반영이 모두 기한 전의 것이면 해제되지 않는다', async () => {
      const { applicationId } = await applyAs(ctx.db, 1, h)
      await syncBoth(ctx.db, NIGHT_1)

      const result = await releaseOverdue(ctx.db, [applicationId], NIGHT_3)

      expect(result.released).toEqual([])
    })

    it('한 계좌가 실패 보고만 했으면 해제되지 않는다', async () => {
      const { applicationId } = await applyAs(ctx.db, 1, h)
      await ingestAt(ctx.db, 'HOJEONG', [], NIGHT_3)
      await ingestAt(ctx.db, 'KJFARM', [], NIGHT_3, {
        status: 'FAILED',
        reason: '조회 결과 표를 찾지 못함',
      })

      const result = await releaseOverdue(ctx.db, [applicationId], NIGHT_4)

      expect(result.released).toEqual([])
    })

    it('두 계좌가 모두 기한 뒤에 반영되면 해제되고 구획이 풀린다', async () => {
      const { applicationId } = await applyAs(ctx.db, 1, h)
      await syncBoth(ctx.db, NIGHT_3)

      const result = await releaseOverdue(ctx.db, [applicationId], NIGHT_4)

      expect(result).toEqual({ released: [h], skipped: 0 })
      const app = await appById(applicationId)
      expect(app.status).toBe('RELEASED')
      expect(app.releasedAt).toEqual(NIGHT_4)
      const plot = await plotOf(h)
      expect(plot.status).toBe('AVAILABLE')
      expect(plot.applicationId).toBeNull()

      const [log] = await logsOf('RELEASE_OVERDUE')
      expect(log).toMatchObject({ targetId: applicationId, actor: 'admin' })
      expect(JSON.parse(log.payload ?? '{}')).toEqual({ plotNumber: h })
    })

    it('해제되면 놓친 횟수가 하나 올라가고, 자리는 다른 사람이 바로 신청할 수 있다', async () => {
      await applyAndRelease(1, h)

      expect(await countMissedClaims(ctx.db, 'user-1', 2027)).toBe(1)
      const next = await applyAs(ctx.db, 2, h, '김영희', NIGHT_4)
      expect(next.plotNumber).toBe(h)
    })

    it('기한이 지나지 않은 신청은 해제되지 않는다', async () => {
      const { applicationId } = await applyAs(ctx.db, 1, h)
      await syncBoth(ctx.db, NIGHT_1)

      const result = await releaseOverdue(ctx.db, [applicationId], NIGHT_1)

      expect(result).toEqual({ released: [], skipped: 1 })
    })

    it('고르지 않은 신청은 건드리지 않는다', async () => {
      const first = await applyAs(ctx.db, 1, h)
      const second = await applyAs(ctx.db, 2, h2, '김영희')
      await syncBoth(ctx.db, NIGHT_3)

      const result = await releaseOverdue(ctx.db, [first.applicationId], NIGHT_4)

      expect(result.released).toEqual([h])
      expect((await appById(second.applicationId)).status).toBe('PENDING_PAYMENT')
    })

    it('확정된 신청과 없는 신청은 건너뛴다', async () => {
      const { applicationId } = await applyAs(ctx.db, 1, h)
      await ingestAt(ctx.db, 'HOJEONG', [depositRow(`홍길동${h}`)], NIGHT_3)
      await ingestAt(ctx.db, 'KJFARM', [], NIGHT_3)

      const result = await releaseOverdue(ctx.db, [applicationId, 'none'], NIGHT_4)

      expect(result).toEqual({ released: [], skipped: 2 })
      expect((await appById(applicationId)).status).toBe('CONFIRMED')
    })

    it('처리 안 된 입금의 후보인 신청은 그 입금을 처리할 때까지 해제되지 않는다', async () => {
      const { applicationId } = await applyAs(ctx.db, 1, h)
      // 금액이 달라 못 맞춘 입금
      await ingestAt(
        ctx.db,
        'HOJEONG',
        [depositRow(`홍길동${h}`, { amountKrw: 10_000 })],
        NIGHT_3
      )
      await ingestAt(ctx.db, 'KJFARM', [], NIGHT_3)

      const held = await releaseOverdue(ctx.db, [applicationId], NIGHT_4)
      expect(held).toEqual({ released: [], skipped: 1 })

      const [row] = await bankRows()
      await ignoreTransaction(ctx.db, row.id, NIGHT_4)
      const freed = await releaseOverdue(ctx.db, [applicationId], NIGHT_4)
      expect(freed.released).toEqual([h])
    })

    it('다른 계좌로 들어온 입금이 확인되지 않은 신청도 해제되지 않는다', async () => {
      const { applicationId } = await applyAs(ctx.db, 1, k)
      await ingestAt(ctx.db, 'HOJEONG', [depositRow(`홍길동${k}`)], NIGHT_3)
      await ingestAt(ctx.db, 'KJFARM', [], NIGHT_3)

      const result = await releaseOverdue(ctx.db, [applicationId], NIGHT_4)

      expect(result.released).toEqual([])
      expect((await appById(applicationId)).status).toBe('PENDING_PAYMENT')
    })
  })

  describe('reviveApplication (되살리기)', () => {
    it('해제된 신청을 되살리면 신청과 구획이 확정된다', async () => {
      const id = await applyAndRelease(1, h)

      const result = await reviveApplication(ctx.db, id, NIGHT_4)

      expect(result).toEqual({ plotNumber: h })
      const app = await appById(id)
      expect(app.status).toBe('CONFIRMED')
      expect(app.confirmedAt).toEqual(NIGHT_4)
      const plot = await plotOf(h)
      expect(plot.status).toBe('CONFIRMED')
      expect(plot.applicationId).toBe(id)

      const [log] = await logsOf('REVIVE_APPLICATION')
      expect(log).toMatchObject({ targetId: id, actor: 'admin' })
      expect(JSON.parse(log.payload ?? '{}')).toEqual({
        plotNumber: h,
        bankTransactionId: null,
      })
    })

    it('되살리면 놓친 횟수에서 빠진다', async () => {
      const id = await applyAndRelease(1, h)
      expect(await countMissedClaims(ctx.db, 'user-1', 2027)).toBe(1)

      await reviveApplication(ctx.db, id, NIGHT_4)

      expect(await countMissedClaims(ctx.db, 'user-1', 2027)).toBe(0)
    })

    it('그 구획을 다른 사람이 잡았으면 되살릴 수 없다', async () => {
      const id = await applyAndRelease(1, h)
      const other = await applyAs(ctx.db, 2, h, '김영희', NIGHT_4)

      expect(await codeOf(reviveApplication(ctx.db, id, NIGHT_4))).toBe(
        'PLOT_NOT_AVAILABLE'
      )
      expect((await appById(id)).status).toBe('RELEASED')
      expect((await plotOf(h)).applicationId).toBe(other.applicationId)
    })

    it('신청자가 그새 다른 구획을 신청했으면 되살릴 수 없고 구획도 그대로 비어 있다', async () => {
      const id = await applyAndRelease(1, h)
      await applyAs(ctx.db, 1, h2, '홍길동', NIGHT_4)

      expect(await codeOf(reviveApplication(ctx.db, id, NIGHT_4))).toBe(
        'APPLICANT_HAS_ACTIVE'
      )
      expect((await appById(id)).status).toBe('RELEASED')
      const plot = await plotOf(h)
      expect(plot.status).toBe('AVAILABLE')
      expect(plot.applicationId).toBeNull()
    })

    it('해제된 신청이 아니면 되살릴 수 없다', async () => {
      const { applicationId } = await applyAs(ctx.db, 1, h)

      expect(await codeOf(reviveApplication(ctx.db, applicationId, NIGHT_4))).toBe(
        'NOT_RELEASED'
      )
      expect(await codeOf(reviveApplication(ctx.db, 'none', NIGHT_4))).toBe(
        'NOT_FOUND'
      )
    })
  })

  describe('linkTransaction (신청 연결)', () => {
    it('미매칭 입금을 입금 대기 신청에 연결하면 확정된다', async () => {
      const { applicationId } = await applyAs(ctx.db, 1, h)
      await ingestAt(ctx.db, 'HOJEONG', [depositRow('박철수')])
      const [row] = await bankRows()

      const result = await linkTransaction(
        ctx.db,
        { transactionId: row.id, applicationId },
        NIGHT_3
      )

      expect(result).toEqual({ plotNumber: h, revived: false })
      expect((await appById(applicationId)).status).toBe('CONFIRMED')
      expect((await plotOf(h)).status).toBe('CONFIRMED')
      expect((await bankRows())[0]).toMatchObject({
        matchStatus: 'MATCHED',
        matchReason: null,
        applicationId,
        matchedBy: 'ADMIN',
      })

      const [log] = await logsOf('CONFIRM_PAYMENT')
      expect(log.actor).toBe('admin')
      expect(JSON.parse(log.payload ?? '{}')).toEqual({
        plotNumber: h,
        bankTransactionId: row.id,
        by: 'ADMIN',
      })
    })

    it('다른 계좌 입금을 확인하고 확정한다', async () => {
      const { applicationId } = await applyAs(ctx.db, 1, k)
      await ingestAt(ctx.db, 'HOJEONG', [depositRow(`홍길동${k}`)])
      const [row] = await bankRows()
      expect(row.matchStatus).toBe('WRONG_ACCOUNT')

      await linkTransaction(ctx.db, { transactionId: row.id, applicationId }, NIGHT_3)

      expect((await appById(applicationId)).status).toBe('CONFIRMED')
      expect((await bankRows())[0].matchStatus).toBe('MATCHED')
    })

    it('금액이 달라도 운영자가 연결하면 확정된다', async () => {
      const { applicationId } = await applyAs(ctx.db, 1, h)
      await ingestAt(ctx.db, 'HOJEONG', [
        depositRow(`홍길동${h}`, { amountKrw: 99_000 }),
      ])
      const [row] = await bankRows()

      await linkTransaction(ctx.db, { transactionId: row.id, applicationId }, NIGHT_3)

      expect((await appById(applicationId)).status).toBe('CONFIRMED')
    })

    it('해제된 뒤 늦게 들어온 입금을 그 신청에 연결하면 되살린다', async () => {
      const id = await applyAndRelease(1, h)
      await ingestAt(ctx.db, 'HOJEONG', [depositRow(`홍길동${h}`)], NIGHT_4)
      const [row] = await bankRows()
      expect(row).toMatchObject({
        matchStatus: 'UNMATCHED',
        matchReason: 'ALREADY_RELEASED',
        applicationId: id,
      })

      const result = await linkTransaction(
        ctx.db,
        { transactionId: row.id, applicationId: id },
        NIGHT_4
      )

      expect(result).toEqual({ plotNumber: h, revived: true })
      expect((await appById(id)).status).toBe('CONFIRMED')
      expect((await plotOf(h)).status).toBe('CONFIRMED')
      expect((await bankRows())[0]).toMatchObject({
        matchStatus: 'MATCHED',
        matchedBy: 'ADMIN',
      })
      const [log] = await logsOf('REVIVE_APPLICATION')
      expect(JSON.parse(log.payload ?? '{}')).toEqual({
        plotNumber: h,
        bankTransactionId: row.id,
      })
    })

    it('되살릴 수 없으면 입금도 미매칭으로 남는다', async () => {
      const id = await applyAndRelease(1, h)
      await applyAs(ctx.db, 2, h, '김영희', NIGHT_4)
      await ingestAt(ctx.db, 'HOJEONG', [depositRow(`홍길동${h}`)], NIGHT_4)
      const [row] = await bankRows()

      expect(
        await codeOf(
          linkTransaction(ctx.db, { transactionId: row.id, applicationId: id }, NIGHT_4)
        )
      ).toBe('PLOT_NOT_AVAILABLE')
      expect((await bankRows())[0].matchStatus).toBe('UNMATCHED')
    })

    it('이미 처리한 입금은 다시 연결할 수 없다', async () => {
      const { applicationId } = await applyAs(ctx.db, 1, h)
      const other = await applyAs(ctx.db, 2, h2, '김영희')
      await ingestAt(ctx.db, 'HOJEONG', [depositRow(`홍길동${h}`)])
      const [row] = await bankRows()
      expect(row.applicationId).toBe(applicationId)

      expect(
        await codeOf(
          linkTransaction(
            ctx.db,
            { transactionId: row.id, applicationId: other.applicationId },
            NIGHT_3
          )
        )
      ).toBe('TX_ALREADY_HANDLED')
      expect((await appById(other.applicationId)).status).toBe('PENDING_PAYMENT')
    })

    it('확정된 신청에는 연결할 수 없다', async () => {
      const { applicationId } = await applyAs(ctx.db, 1, h)
      await ingestAt(ctx.db, 'HOJEONG', [
        depositRow(`홍길동${h}`, { txAt: new Date('2027-02-02T09:00:00+09:00') }),
        depositRow(`홍길동${h}`, { txAt: new Date('2027-02-02T09:00:10+09:00') }),
      ])
      const second = (await bankRows()).find((r) => r.matchStatus === 'UNMATCHED')
      if (!second) throw new Error('미매칭 입금 없음')

      expect(
        await codeOf(
          linkTransaction(
            ctx.db,
            { transactionId: second.id, applicationId },
            NIGHT_3
          )
        )
      ).toBe('NOT_LINKABLE')
    })

    it('없는 입금, 없는 신청은 NOT_FOUND', async () => {
      const { applicationId } = await applyAs(ctx.db, 1, h)
      await ingestAt(ctx.db, 'HOJEONG', [depositRow('박철수')])
      const [row] = await bankRows()

      expect(
        await codeOf(
          linkTransaction(ctx.db, { transactionId: 'none', applicationId }, NIGHT_3)
        )
      ).toBe('NOT_FOUND')
      expect(
        await codeOf(
          linkTransaction(
            ctx.db,
            { transactionId: row.id, applicationId: 'none' },
            NIGHT_3
          )
        )
      ).toBe('NOT_FOUND')
    })
  })

  describe('ignoreTransaction (무관한 입금)', () => {
    it('무관한 입금으로 표시하면 다시 대조하지 않는다', async () => {
      await ingestAt(ctx.db, 'HOJEONG', [depositRow('홍길동')])
      const [row] = await bankRows()

      await ignoreTransaction(ctx.db, row.id, NIGHT_1)
      const { applicationId } = await applyAs(ctx.db, 1, h)
      const result = await ingestAt(ctx.db, 'HOJEONG', [], NIGHT_3)

      expect(result.rematched).toBe(0)
      expect((await appById(applicationId)).status).toBe('PENDING_PAYMENT')
      expect((await bankRows())[0]).toMatchObject({
        matchStatus: 'IGNORED',
        matchReason: null,
        applicationId: null,
        matchedBy: 'ADMIN',
      })
      const [log] = await logsOf('IGNORE_BANK_TX')
      expect(log).toMatchObject({
        targetType: 'BankTransaction',
        targetId: row.id,
        actor: 'admin',
      })
    })

    it('두 번 표시할 수 없고, 없는 입금은 NOT_FOUND', async () => {
      await ingestAt(ctx.db, 'HOJEONG', [depositRow('퇴비대금')])
      const [row] = await bankRows()
      await ignoreTransaction(ctx.db, row.id, NIGHT_1)

      expect(await codeOf(ignoreTransaction(ctx.db, row.id, NIGHT_1))).toBe(
        'TX_ALREADY_HANDLED'
      )
      expect(await codeOf(ignoreTransaction(ctx.db, 'none', NIGHT_1))).toBe(
        'NOT_FOUND'
      )
    })
  })
})
