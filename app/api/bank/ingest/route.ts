/**
 * POST /api/bank/ingest — 자동 조회분 받기 (운영자 PC의 nightly.py 만 부른다)
 * Authorization: Bearer <BANK_INGEST_TOKEN>
 * Body: { account, status, fetchedAt, reason?, rows: [{ txAt, amountKrw, depositor, bankMemo, rowKey }] }
 *
 * 200 { received, new, matched, unmatched, rematched, done }
 * done 이 false 면 같은 내용을 다시 보낸다 (이미 넣은 입금은 건너뛴다).
 * 조회가 실패했으면 status: 'FAILED' 와 reason 을 보낸다. 0건이어도 'OK' 로 보낸다.
 */
import { errorJson, errorResponse } from '@/lib/api'
import { ingestDeposits } from '@/lib/bank/ingest'
import { isIngestAuthorized } from '@/lib/bank/ingest-auth'
import { db } from '@/lib/db'
import { getClientIp, rateLimit } from '@/lib/rate-limit'
import { fieldErrors } from '@/lib/schemas/application'
import { ingestBodySchema } from '@/lib/schemas/bank'

export const dynamic = 'force-dynamic'

/** 500행이 100KB쯤이다 */
const MAX_BODY_BYTES = 256 * 1024

export async function POST(req: Request) {
  const ip = getClientIp(req)
  if (!(await rateLimit(`bank-ingest:${ip}`, { limit: 30, windowSec: 60 }))) {
    return errorJson('RATE_LIMITED')
  }

  const authorized = isIngestAuthorized(
    req.headers.get('authorization'),
    process.env.BANK_INGEST_TOKEN
  )
  if (!authorized) return errorJson('UNAUTHORIZED', '열쇠가 맞지 않습니다.')

  if (Number(req.headers.get('content-length') ?? 0) > MAX_BODY_BYTES) {
    return errorJson('PAYLOAD_TOO_LARGE')
  }
  const text = await req.text()
  if (Buffer.byteLength(text, 'utf8') > MAX_BODY_BYTES) {
    return errorJson('PAYLOAD_TOO_LARGE')
  }

  let raw: unknown
  try {
    raw = JSON.parse(text)
  } catch {
    return errorJson('VALIDATION_FAILED', '잘못된 요청 형식입니다.')
  }
  const parsed = ingestBodySchema.safeParse(raw)
  if (!parsed.success) {
    return errorJson('VALIDATION_FAILED', undefined, {
      fields: fieldErrors(parsed.error.issues),
    })
  }

  try {
    const result = await ingestDeposits(db, {
      corp: parsed.data.account,
      source: 'AUTO_FETCH',
      status: parsed.data.status,
      fetchedAt: parsed.data.fetchedAt,
      reason: parsed.data.reason,
      rows: parsed.data.rows,
    })
    return Response.json(result)
  } catch (error) {
    return errorResponse(error)
  }
}
