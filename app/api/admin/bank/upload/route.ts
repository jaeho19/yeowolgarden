/**
 * POST /api/admin/bank/upload — 농협 거래내역 엑셀 파일 올리기 (어드민)
 * multipart/form-data: file(파일 1개), corp('' | 'HOJEONG' | 'KJFARM')
 *
 * 자동 조회가 멈춘 날의 예비 수단이다. 자동 조회와 같은 대조를 탄다.
 * 계좌는 파일에서 찾고, 못 찾으면 화면에서 고른 것을 쓴다.
 * 올린 시각까지 반영된 것으로 본다 (방금 내려받은 파일을 올린다).
 *
 * 200 { corp, skipped, received, new, matched, unmatched, rematched, done }
 * done 이 false 면 같은 파일을 다시 올린다 (이미 넣은 입금은 건너뛴다).
 */
import { NextResponse } from 'next/server'

import { requireAdmin } from '@/lib/admin-guard'
import { errorJson, errorResponse } from '@/lib/api'
import { parseBankFile, resolveCorp, toIngestRows } from '@/lib/bank/excel'
import { ingestDeposits } from '@/lib/bank/ingest'
import { CORP_KEYS } from '@/lib/corps'
import { db } from '@/lib/db'

export const dynamic = 'force-dynamic'

const MAX_FILE_BYTES = 5 * 1024 * 1024

export async function POST(req: Request) {
  const guard = await requireAdmin()
  if (guard instanceof NextResponse) return guard

  let form: FormData
  try {
    form = await req.formData()
  } catch {
    return errorJson('VALIDATION_FAILED', '잘못된 요청 형식입니다.')
  }
  const file = form.get('file')
  if (!(file instanceof File) || file.size === 0) {
    return errorJson('BAD_FILE', '파일을 골라 주세요.')
  }
  if (file.size > MAX_FILE_BYTES) {
    return errorJson('PAYLOAD_TOO_LARGE', '파일이 너무 큽니다. 5MB까지 올릴 수 있습니다.')
  }
  const chosen = CORP_KEYS.find((key) => key === form.get('corp')) ?? null

  try {
    const parsed = parseBankFile(new Uint8Array(await file.arrayBuffer()))
    const corp = resolveCorp(parsed.corp, chosen)
    const result = await ingestDeposits(db, {
      corp,
      source: 'FILE_UPLOAD',
      status: 'OK',
      fetchedAt: new Date(),
      rows: toIngestRows(corp, parsed.deposits),
    })
    return NextResponse.json({ corp, skipped: parsed.skipped, ...result })
  } catch (error) {
    return errorResponse(error)
  }
}
