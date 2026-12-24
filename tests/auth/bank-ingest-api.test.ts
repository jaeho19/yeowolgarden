import { randomBytes } from 'node:crypto'

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { eq } from 'drizzle-orm'

const h = vi.hoisted(() => ({ db: undefined as unknown }))

// 앱의 DB 대신 테스트마다 새로 만든 임시 DB를 쓴다
vi.mock('@/lib/db', () => ({
  get db() {
    return h.db
  },
}))

import { POST } from '@/app/api/bank/ingest/route'
import { applications, bankSyncs, bankTransactions } from '@/db/schema'
import { isIngestAuthorized } from '@/lib/bank/ingest-auth'
import { PLOT_PRICE, applyAs, seedScenario } from '@/tests/helpers/bank-scenario'
import {
  ADMIN_SESSION_COOKIE,
  MEMBER_SESSION_COOKIE,
  sessionCookie,
} from '@/tests/helpers/session-cookie'
import { createTestDb } from '@/tests/helpers/test-db'

type Ctx = Awaited<ReturnType<typeof createTestDb>>

// 실행할 때마다 새로 만든다 (저장소에 값이 남지 않는다)
const TOKEN = randomBytes(24).toString('hex')
const KEY = 'b'.repeat(64)

function payload(over: Record<string, unknown> = {}) {
  return {
    account: 'HOJEONG',
    status: 'OK',
    fetchedAt: '2027-02-01T21:00:41+09:00',
    rows: [],
    ...over,
  }
}

function post(body: unknown, headers: Record<string, string> = {}): Request {
  return new Request('http://localhost:3000/api/bank/ingest', {
    method: 'POST',
    headers: { 'content-type': 'application/json', ...headers },
    body: typeof body === 'string' ? body : JSON.stringify(body),
  })
}

const withToken = (body: unknown) => post(body, { authorization: `Bearer ${TOKEN}` })

describe('isIngestAuthorized', () => {
  it('Bearer 뒤의 값이 열쇠와 같을 때만 통과한다', () => {
    expect(isIngestAuthorized(`Bearer ${TOKEN}`, TOKEN)).toBe(true)
    expect(isIngestAuthorized(`Bearer ${TOKEN}x`, TOKEN)).toBe(false)
    expect(isIngestAuthorized(`Bearer ${TOKEN.slice(0, -1)}`, TOKEN)).toBe(false)
    expect(isIngestAuthorized(`bearer ${TOKEN}`, TOKEN)).toBe(false)
    expect(isIngestAuthorized(`Basic ${TOKEN}`, TOKEN)).toBe(false)
    expect(isIngestAuthorized(TOKEN, TOKEN)).toBe(false)
    expect(isIngestAuthorized(null, TOKEN)).toBe(false)
  })

  it('서버에 열쇠가 없거나 짧으면 무엇을 보내도 통과하지 못한다', () => {
    expect(isIngestAuthorized('Bearer ', undefined)).toBe(false)
    expect(isIngestAuthorized('Bearer undefined', undefined)).toBe(false)
    expect(isIngestAuthorized('Bearer ', '')).toBe(false)
    expect(isIngestAuthorized('Bearer short', 'short')).toBe(false)
  })
})

describe('POST /api/bank/ingest', () => {
  let ctx: Ctx
  let plot: number

  beforeEach(async () => {
    ctx = await createTestDb()
    h.db = ctx.db
    process.env.BANK_INGEST_TOKEN = TOKEN
    plot = (await seedScenario(ctx.db)).hojeong[0]
    vi.spyOn(console, 'error').mockImplementation(() => {})
  })

  afterEach(() => {
    delete process.env.BANK_INGEST_TOKEN
    vi.restoreAllMocks()
    ctx.close()
  })

  const bankRows = () => ctx.db.select().from(bankTransactions).all()
  const syncs = () => ctx.db.select().from(bankSyncs).all()

  describe('열쇠가 없으면 401', () => {
    it.each([
      ['열쇠 없음', {}],
      ['틀린 열쇠', { authorization: `Bearer ${'0'.repeat(48)}` }],
      ['Bearer 가 아님', { authorization: `Basic ${TOKEN}` }],
    ])('%s', async (_name, headers) => {
      const res = await POST(post(payload(), headers as Record<string, string>))

      expect(res.status).toBe(401)
      expect((await res.json()).error.code).toBe('UNAUTHORIZED')
      expect(await syncs()).toHaveLength(0)
    })

    it('어드민 쿠키나 회원 쿠키로는 들어오지 못한다', async () => {
      const admin = await sessionCookie(ADMIN_SESSION_COOKIE, { role: 'admin' })
      const member = await sessionCookie(MEMBER_SESSION_COOKIE, {
        role: 'member',
        userId: 'user-1',
      })

      expect((await POST(post(payload(), { cookie: admin }))).status).toBe(401)
      expect((await POST(post(payload(), { cookie: member }))).status).toBe(401)
    })

    it('서버에 열쇠가 설정되지 않았으면 모두 401', async () => {
      delete process.env.BANK_INGEST_TOKEN

      expect((await POST(withToken(payload()))).status).toBe(401)
      expect(
        (await POST(post(payload(), { authorization: 'Bearer ' }))).status
      ).toBe(401)
      expect(
        (await POST(post(payload(), { authorization: 'Bearer undefined' }))).status
      ).toBe(401)
    })
  })

  it('맞는 열쇠로 보내면 입금을 넣고 신청을 확정한다', async () => {
    const { applicationId } = await applyAs(ctx.db, 1, plot)

    const res = await POST(
      withToken(
        payload({
          rows: [
            {
              txAt: '2027-02-01T12:34:39+09:00',
              amountKrw: PLOT_PRICE,
              depositor: `홍길동${plot}`,
              bankMemo: '타행이체',
              rowKey: KEY,
            },
          ],
        })
      )
    )

    expect(res.status).toBe(200)
    expect(await res.json()).toEqual({
      received: 1,
      new: 1,
      matched: 1,
      unmatched: 0,
      rematched: 0,
      done: true,
    })
    const app = await ctx.db
      .select()
      .from(applications)
      .where(eq(applications.id, applicationId))
      .get()
    expect(app?.status).toBe('CONFIRMED')
    const [row] = await bankRows()
    expect(row.source).toBe('AUTO_FETCH')
    expect(row.txAt.toISOString()).toBe('2027-02-01T03:34:39.000Z')
  })

  it('같은 내용을 두 번 보내도 한 번만 넣는다', async () => {
    const body = payload({
      rows: [
        {
          txAt: '2027-02-01T12:34:39+09:00',
          amountKrw: 35000,
          depositor: '퇴비대금',
          rowKey: KEY,
        },
      ],
    })

    await POST(withToken(body))
    const again = await POST(withToken(body))

    expect((await again.json()).new).toBe(0)
    expect(await bankRows()).toHaveLength(1)
  })

  it('0건이어도 반영 기록을 남긴다', async () => {
    const res = await POST(withToken(payload({ account: 'KJFARM' })))

    expect(res.status).toBe(200)
    expect((await syncs())[0]).toMatchObject({ corp: 'KJFARM', status: 'OK' })
  })

  it('실패 보고를 받아 사유와 함께 남긴다', async () => {
    const res = await POST(
      withToken(payload({ status: 'FAILED', reason: '조회 결과 표를 찾지 못함' }))
    )

    expect(res.status).toBe(200)
    expect((await syncs())[0]).toMatchObject({
      status: 'FAILED',
      reason: '조회 결과 표를 찾지 못함',
    })
  })

  it('본문이 JSON이 아니거나 모양이 틀리면 400', async () => {
    const notJson = await POST(withToken('account=HOJEONG'))
    expect(notJson.status).toBe(400)

    const badKey = await POST(
      withToken(
        payload({
          rows: [
            {
              txAt: '2027-02-01T12:34:39+09:00',
              amountKrw: 100000,
              depositor: '홍길동',
              rowKey: 'xyz',
            },
          ],
        })
      )
    )
    expect(badKey.status).toBe(400)
    expect((await badKey.json()).error.code).toBe('VALIDATION_FAILED')
    expect(await bankRows()).toHaveLength(0)
    expect(await syncs()).toHaveLength(0)
  })

  it('본문이 너무 크면 413', async () => {
    const res = await POST(withToken(payload({ reason: '가'.repeat(100_000) })))

    expect(res.status).toBe(413)
    expect((await res.json()).error.code).toBe('PAYLOAD_TOO_LARGE')
  })
})
