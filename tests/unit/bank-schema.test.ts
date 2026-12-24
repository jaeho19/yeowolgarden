import { describe, expect, it } from 'vitest'

import {
  ingestBodySchema,
  linkBodySchema,
  releaseBodySchema,
} from '@/lib/schemas/bank'

const KEY = 'a'.repeat(64)

function row(over: Record<string, unknown> = {}) {
  return {
    txAt: '2027-02-01T12:34:39+09:00',
    amountKrw: 100000,
    depositor: ' 홍길동27 ',
    bankMemo: '타행이체',
    rowKey: KEY,
    ...over,
  }
}

function body(over: Record<string, unknown> = {}): Record<string, unknown> {
  return {
    account: 'HOJEONG',
    status: 'OK',
    fetchedAt: '2027-02-01T21:00:41+09:00',
    rows: [row()],
    ...over,
  }
}

const ok = (value: unknown) => ingestBodySchema.safeParse(value).success

describe('ingestBodySchema', () => {
  it('설계서 7.1의 본문을 받아 시각을 Date 로 바꾼다', () => {
    const parsed = ingestBodySchema.parse(body())

    expect(parsed.account).toBe('HOJEONG')
    expect(parsed.fetchedAt.toISOString()).toBe('2027-02-01T12:00:41.000Z')
    expect(parsed.rows[0].txAt.toISOString()).toBe('2027-02-01T03:34:39.000Z')
    expect(parsed.rows[0].depositor).toBe('홍길동27')
    expect(parsed.rows[0].bankMemo).toBe('타행이체')
  })

  it('0건이어도 받는다. rows 가 없으면 빈 목록으로 본다', () => {
    expect(ingestBodySchema.parse(body({ rows: [] })).rows).toEqual([])

    const withoutRows = body()
    delete withoutRows.rows
    expect(ingestBodySchema.parse(withoutRows).rows).toEqual([])
  })

  it('실패 보고는 사유를 담는다', () => {
    const parsed = ingestBodySchema.parse(
      body({ status: 'FAILED', reason: '조회 결과 표를 찾지 못함', rows: [] })
    )
    expect(parsed.status).toBe('FAILED')
    expect(parsed.reason).toBe('조회 결과 표를 찾지 못함')
  })

  it('거래내용이 없으면 null 로 둔다', () => {
    expect(
      ingestBodySchema.parse(body({ rows: [row({ bankMemo: undefined })] })).rows[0]
        .bankMemo
    ).toBeNull()
    expect(
      ingestBodySchema.parse(body({ rows: [row({ bankMemo: '  ' })] })).rows[0].bankMemo
    ).toBeNull()
  })

  it('입금자명이 비어 있어도 받는다 (이자 입금 등)', () => {
    expect(ingestBodySchema.parse(body({ rows: [row({ depositor: '' })] })).rows[0].depositor).toBe('')
  })

  it.each([
    ['모르는 계좌', body({ account: 'OTHER' })],
    ['시간대가 없는 시각', body({ fetchedAt: '2027-02-01T21:00:41' })],
    ['없는 날짜', body({ fetchedAt: '2027-13-41T21:00:41+09:00' })],
    ['지문이 64자 16진수가 아니다', body({ rows: [row({ rowKey: 'xyz' })] })],
    ['금액이 0', body({ rows: [row({ amountKrw: 0 })] })],
    ['금액이 소수', body({ rows: [row({ amountKrw: 1000.5 })] })],
    ['입금자명이 60자를 넘는다', body({ rows: [row({ depositor: '가'.repeat(61) })] })],
    ['행이 500개를 넘는다', body({ rows: Array.from({ length: 501 }, () => row()) })],
    ['사유가 200자를 넘는다', body({ status: 'FAILED', reason: '가'.repeat(201) })],
  ])('받지 않는다: %s', (_name, value) => {
    expect(ok(value)).toBe(false)
  })
})

describe('어드민 본문', () => {
  it('신청 연결은 신청 ID 하나를 받는다', () => {
    expect(linkBodySchema.parse({ applicationId: 'app-1' })).toEqual({
      applicationId: 'app-1',
    })
    expect(linkBodySchema.safeParse({ applicationId: '' }).success).toBe(false)
    expect(linkBodySchema.safeParse({}).success).toBe(false)
  })

  it('일괄 해제는 신청 ID를 1개 이상 200개까지 받는다', () => {
    expect(releaseBodySchema.parse({ applicationIds: ['a', 'b'] })).toEqual({
      applicationIds: ['a', 'b'],
    })
    expect(releaseBodySchema.safeParse({ applicationIds: [] }).success).toBe(false)
    expect(
      releaseBodySchema.safeParse({
        applicationIds: Array.from({ length: 201 }, (_, i) => `a${i}`),
      }).success
    ).toBe(false)
  })
})
