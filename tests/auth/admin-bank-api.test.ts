import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { eq } from 'drizzle-orm'
import * as XLSX from 'xlsx'

const h = vi.hoisted(() => ({ cookie: '', db: undefined as unknown }))

vi.mock('next/headers', () => ({
  headers: async () =>
    new Headers({
      cookie: h.cookie,
      host: 'localhost:3000',
      'x-forwarded-proto': 'http',
    }),
  cookies: async () => {
    throw new Error('이 테스트에서는 쓰지 않는다')
  },
}))

// 앱의 DB 대신 테스트마다 새로 만든 임시 DB를 쓴다
vi.mock('@/lib/db', () => ({
  get db() {
    return h.db
  },
}))

import { POST as reviveRoute } from '@/app/api/admin/applications/[id]/revive/route'
import { POST as releaseRoute } from '@/app/api/admin/applications/release-overdue/route'
import { POST as ignoreRoute } from '@/app/api/admin/bank/transactions/[id]/ignore/route'
import { POST as linkRoute } from '@/app/api/admin/bank/transactions/[id]/link/route'
import { POST as uploadRoute } from '@/app/api/admin/bank/upload/route'
import { applications, bankSyncs, bankTransactions, plots, settings } from '@/db/schema'
import {
  PLOT_PRICE,
  applyAs,
  depositRow,
  ingestAt,
  seedScenario,
  syncBoth,
} from '@/tests/helpers/bank-scenario'
import {
  ADMIN_SESSION_COOKIE,
  MEMBER_SESSION_COOKIE,
  sessionCookie,
} from '@/tests/helpers/session-cookie'
import { createTestDb } from '@/tests/helpers/test-db'

type Ctx = Awaited<ReturnType<typeof createTestDb>>

const DAY_MS = 24 * 60 * 60 * 1000
const BASE = 'http://localhost:3000'

function post(path: string, body?: unknown): Request {
  return new Request(`${BASE}${path}`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: body === undefined ? undefined : JSON.stringify(body),
  })
}

const idOf = (id: string) => ({ params: Promise.resolve({ id }) })

/** 농협 파일을 흉내 낸 엑셀. account 가 있으면 머리글 위에 계좌번호를 적는다 */
function statement(
  rows: (string | number)[][],
  account: string | null = '351-1404-1415-83'
): Uint8Array {
  const sheet = XLSX.utils.aoa_to_sheet([
    ['거래내역조회'],
    account ? ['계좌번호', account] : ['계좌번호', '351-****-****-**'],
    ['거래일시', '출금금액', '입금금액', '거래후잔액', '거래내용', '거래기록사항'],
    ...rows,
  ])
  const workbook = XLSX.utils.book_new()
  XLSX.utils.book_append_sheet(workbook, sheet, '거래내역')
  return new Uint8Array(XLSX.write(workbook, { bookType: 'biff8', type: 'buffer' }))
}

function upload(bytes: Uint8Array | null, corp = ''): Request {
  const form = new FormData()
  if (bytes) form.set('file', new File([new Uint8Array(bytes)], 'myexcel.xls'))
  form.set('corp', corp)
  return new Request(`${BASE}/api/admin/bank/upload`, { method: 'POST', body: form })
}

describe('어드민 입금 대조 API', () => {
  let ctx: Ctx
  /** 호정 구획 */
  let plot: number

  async function loginAsAdmin() {
    h.cookie = await sessionCookie(ADMIN_SESSION_COOKIE, { role: 'admin' })
  }

  beforeEach(async () => {
    ctx = await createTestDb()
    h.db = ctx.db
    h.cookie = ''
    plot = (await seedScenario(ctx.db)).hojeong[0]
    // 라우트는 지금 시각으로 판정한다. 접수 시작을 지난 때로 둔다
    await ctx.db
      .update(settings)
      .set({ value: '2020-01-01T00:00:00+09:00' })
      .where(eq(settings.key, 'RECRUITMENT_OPENS_AT'))
    vi.spyOn(console, 'error').mockImplementation(() => {})
  })

  afterEach(() => {
    vi.restoreAllMocks()
    ctx.close()
  })

  const appById = async (id: string) => {
    const row = await ctx.db
      .select()
      .from(applications)
      .where(eq(applications.id, id))
      .get()
    if (!row) throw new Error(`신청 ${id} 없음`)
    return row
  }
  const statusOfPlot = async (plotNumber: number) =>
    (await ctx.db.select().from(plots).where(eq(plots.plotNumber, plotNumber)).get())
      ?.status
  const bankRows = () => ctx.db.select().from(bankTransactions).all()

  /** 닷새 전에 신청해 기한이 지난 신청 */
  const applyOverdue = (n = 1, plotNumber = plot, name = '홍길동') =>
    applyAs(ctx.db, n, plotNumber, name, new Date(Date.now() - 5 * DAY_MS))

  describe('어드민이 아니면 401', () => {
    const calls: [string, () => Promise<Response>][] = [
      ['파일 올리기', () => uploadRoute(upload(statement([])))],
      [
        '신청 연결',
        () =>
          linkRoute(
            post('/api/admin/bank/transactions/tx-1/link', { applicationId: 'a' }),
            idOf('tx-1')
          ),
      ],
      [
        '무관한 입금',
        () => ignoreRoute(post('/api/admin/bank/transactions/tx-1/ignore'), idOf('tx-1')),
      ],
      [
        '일괄 해제',
        () =>
          releaseRoute(
            post('/api/admin/applications/release-overdue', { applicationIds: ['a'] })
          ),
      ],
      [
        '되살리기',
        () => reviveRoute(post('/api/admin/applications/a/revive'), idOf('a')),
      ],
    ]

    it.each(calls)('%s: 쿠키가 없으면 401', async (_name, call) => {
      const res = await call()
      expect(res.status).toBe(401)
      expect((await res.json()).error.code).toBe('UNAUTHORIZED')
    })

    it.each(calls)('%s: 회원 쿠키로는 401', async (_name, call) => {
      h.cookie = await sessionCookie(MEMBER_SESSION_COOKIE, {
        role: 'member',
        userId: 'user-1',
      })
      expect((await call()).status).toBe(401)
    })

    it('회원 쿠키로 일괄 해제를 불러도 신청은 그대로다', async () => {
      const { applicationId } = await applyOverdue()
      await syncBoth(ctx.db, new Date())
      h.cookie = await sessionCookie(MEMBER_SESSION_COOKIE, {
        role: 'member',
        userId: 'user-1',
      })

      const res = await releaseRoute(
        post('/api/admin/applications/release-overdue', {
          applicationIds: [applicationId],
        })
      )

      expect(res.status).toBe(401)
      expect((await appById(applicationId)).status).toBe('PENDING_PAYMENT')
    })
  })

  describe('POST /api/admin/bank/upload', () => {
    it('파일의 입금으로 신청을 확정한다', async () => {
      const { applicationId } = await applyOverdue()
      await loginAsAdmin()

      const res = await uploadRoute(
        upload(
          statement([
            ['2027/02/01 09:00:00', 50000, '', 900000, '인터넷뱅킹', '비료구입'],
            ['2027/02/01 12:34:39', '', PLOT_PRICE, 1000000, '타행이체', `홍길동${plot}`],
          ])
        )
      )

      expect(res.status).toBe(200)
      expect(await res.json()).toEqual({
        corp: 'HOJEONG',
        skipped: 0,
        received: 1,
        new: 1,
        matched: 1,
        unmatched: 0,
        rematched: 0,
        done: true,
      })
      expect((await appById(applicationId)).status).toBe('CONFIRMED')
      const [row] = await bankRows()
      expect(row).toMatchObject({ corp: 'HOJEONG', source: 'FILE_UPLOAD' })
      const [sync] = await ctx.db.select().from(bankSyncs).all()
      expect(sync).toMatchObject({ corp: 'HOJEONG', status: 'OK', source: 'FILE_UPLOAD' })
    })

    it('같은 파일을 다시 올려도 이미 처리한 입금은 건너뛴다', async () => {
      await loginAsAdmin()
      const file = statement([
        ['2027/02/01 12:34:39', '', 35000, 1000000, '타행이체', '퇴비대금'],
      ])

      await uploadRoute(upload(file))
      const again = await uploadRoute(upload(file))

      expect((await again.json()).new).toBe(0)
      expect(await bankRows()).toHaveLength(1)
    })

    it('파일에 계좌번호가 없으면 고른 계좌로 넣는다', async () => {
      await loginAsAdmin()
      const file = statement(
        [['2027/02/01 12:34:39', '', 35000, 1000000, '타행이체', '퇴비대금']],
        null
      )

      const missing = await uploadRoute(upload(file))
      expect(missing.status).toBe(400)
      expect((await missing.json()).error.code).toBe('BAD_FILE')

      const chosen = await uploadRoute(upload(file, 'KJFARM'))
      expect(chosen.status).toBe(200)
      expect((await chosen.json()).corp).toBe('KJFARM')
      expect((await bankRows())[0].corp).toBe('KJFARM')
    })

    it('파일의 계좌와 고른 계좌가 다르면 받지 않는다', async () => {
      await loginAsAdmin()

      const res = await uploadRoute(upload(statement([]), 'KJFARM'))

      expect(res.status).toBe(400)
      expect((await res.json()).error.message).toContain('다릅니다')
    })

    it('파일이 없거나 거래내역이 아니면 400', async () => {
      await loginAsAdmin()

      expect((await uploadRoute(upload(null))).status).toBe(400)
      const garbage = await uploadRoute(upload(new TextEncoder().encode('안녕하세요')))
      expect(garbage.status).toBe(400)
      expect((await garbage.json()).error.code).toBe('BAD_FILE')
      expect(await bankRows()).toHaveLength(0)
    })

    it('5MB를 넘는 파일은 413', async () => {
      await loginAsAdmin()

      const res = await uploadRoute(upload(new Uint8Array(5 * 1024 * 1024 + 1)))

      expect(res.status).toBe(413)
    })
  })

  describe('POST /api/admin/bank/transactions/[id]/link, ignore', () => {
    it('미매칭 입금을 신청에 연결하면 확정된다', async () => {
      const { applicationId } = await applyOverdue()
      await ingestAt(ctx.db, 'HOJEONG', [depositRow('박철수')], new Date())
      const [row] = await bankRows()
      await loginAsAdmin()

      const res = await linkRoute(
        post(`/api/admin/bank/transactions/${row.id}/link`, { applicationId }),
        idOf(row.id)
      )

      expect(res.status).toBe(200)
      expect(await res.json()).toEqual({ plotNumber: plot, revived: false })
      expect((await appById(applicationId)).status).toBe('CONFIRMED')
    })

    it('이미 처리한 입금이면 409, 본문이 틀리면 400, 없는 입금이면 404', async () => {
      const { applicationId } = await applyOverdue()
      await ingestAt(ctx.db, 'HOJEONG', [depositRow(`홍길동${plot}`)], new Date())
      const [row] = await bankRows()
      await loginAsAdmin()

      const handled = await linkRoute(
        post(`/api/admin/bank/transactions/${row.id}/link`, { applicationId }),
        idOf(row.id)
      )
      expect(handled.status).toBe(409)
      expect((await handled.json()).error.code).toBe('TX_ALREADY_HANDLED')

      const bad = await linkRoute(
        post(`/api/admin/bank/transactions/${row.id}/link`, {}),
        idOf(row.id)
      )
      expect(bad.status).toBe(400)

      const missing = await linkRoute(
        post('/api/admin/bank/transactions/none/link', { applicationId }),
        idOf('none')
      )
      expect(missing.status).toBe(404)
    })

    it('무관한 입금으로 표시한다', async () => {
      await ingestAt(ctx.db, 'HOJEONG', [depositRow('퇴비대금')], new Date())
      const [row] = await bankRows()
      await loginAsAdmin()

      const res = await ignoreRoute(
        post(`/api/admin/bank/transactions/${row.id}/ignore`),
        idOf(row.id)
      )

      expect(res.status).toBe(200)
      expect(await res.json()).toEqual({ ok: true })
      expect((await bankRows())[0].matchStatus).toBe('IGNORED')

      const again = await ignoreRoute(
        post(`/api/admin/bank/transactions/${row.id}/ignore`),
        idOf(row.id)
      )
      expect(again.status).toBe(409)
    })
  })

  describe('POST /api/admin/applications/release-overdue, [id]/revive', () => {
    it('반영 전에는 해제되지 않고, 두 계좌가 반영된 뒤에 해제된다', async () => {
      const { applicationId } = await applyOverdue()
      await loginAsAdmin()
      const call = () =>
        releaseRoute(
          post('/api/admin/applications/release-overdue', {
            applicationIds: [applicationId],
          })
        )

      const before = await call()
      expect(before.status).toBe(200)
      expect(await before.json()).toEqual({ released: [], skipped: 1 })
      expect(await statusOfPlot(plot)).toBe('HELD')

      await syncBoth(ctx.db, new Date())
      const after = await call()
      expect(await after.json()).toEqual({ released: [plot], skipped: 0 })
      expect((await appById(applicationId)).status).toBe('RELEASED')
      expect(await statusOfPlot(plot)).toBe('AVAILABLE')
    })

    it('신청 ID가 없으면 400', async () => {
      await loginAsAdmin()

      const res = await releaseRoute(
        post('/api/admin/applications/release-overdue', { applicationIds: [] })
      )

      expect(res.status).toBe(400)
    })

    it('해제된 신청을 되살린다', async () => {
      const { applicationId } = await applyOverdue()
      await syncBoth(ctx.db, new Date())
      await loginAsAdmin()
      await releaseRoute(
        post('/api/admin/applications/release-overdue', {
          applicationIds: [applicationId],
        })
      )

      const res = await reviveRoute(
        post(`/api/admin/applications/${applicationId}/revive`),
        idOf(applicationId)
      )

      expect(res.status).toBe(200)
      expect(await res.json()).toEqual({ plotNumber: plot })
      expect((await appById(applicationId)).status).toBe('CONFIRMED')
      expect(await statusOfPlot(plot)).toBe('CONFIRMED')

      const again = await reviveRoute(
        post(`/api/admin/applications/${applicationId}/revive`),
        idOf(applicationId)
      )
      expect(again.status).toBe(409)
      expect((await again.json()).error.code).toBe('NOT_RELEASED')
    })
  })
})
