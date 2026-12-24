import { describe, expect, it } from 'vitest'
import * as XLSX from 'xlsx'

import {
  parseBankFile,
  parseBankGrid,
  readGrid,
  resolveCorp,
  toIngestRows,
  type Grid,
} from '@/lib/bank/excel'
import { rowKeyOf } from '@/lib/bank/row-key'
import { DomainError } from '@/lib/errors'

/** 농협 파일을 흉내 낸 표. 머리글 위에 계좌 정보가 몇 줄 있다 */
const HEADING: Grid = [
  ['거래내역조회'],
  ['계좌번호', '351-1404-1415-83', '예금주', '농업회사법인 유한회사 호정'],
  ['조회기간', '2027/01/26 ~ 2027/02/01'],
  [],
]
const HEADER = [
  '순번',
  '거래일시',
  '출금금액',
  '입금금액',
  '거래후잔액',
  '거래내용',
  '거래기록사항',
  '거래점',
]

function grid(...rows: Grid): Grid {
  return [...HEADING, HEADER, ...rows]
}

function codeOf(fn: () => unknown): string {
  try {
    fn()
  } catch (error) {
    return error instanceof DomainError ? error.code : `다른 오류: ${String(error)}`
  }
  return '성공'
}

/** 엑셀 날짜 번호 (1900 기준). 벽시계 시각을 그대로 담는다 */
function serial(y: number, m: number, d: number, hh = 0, mm = 0, ss = 0): number {
  return 25569 + Date.UTC(y, m - 1, d, hh, mm, ss) / 86_400_000
}

function workbookBytes(rows: Grid, bookType: 'xlsx' | 'biff8'): Uint8Array {
  const workbook = XLSX.utils.book_new()
  XLSX.utils.book_append_sheet(workbook, XLSX.utils.aoa_to_sheet(rows), '거래내역')
  return new Uint8Array(XLSX.write(workbook, { bookType, type: 'buffer' }))
}

function hexBytes(hex: string): Uint8Array {
  return new Uint8Array(hex.match(/../g)?.map((pair) => parseInt(pair, 16)) ?? [])
}

describe('parseBankGrid', () => {
  it('머리글 이름으로 열을 찾아 입금 줄을 읽는다', () => {
    const parsed = parseBankGrid(
      grid([1, '2027/02/01 12:34:39', '', '100,000', '1,234,567', '타행이체', '홍길동27', '부천'])
    )

    expect(parsed.corp).toBe('HOJEONG')
    expect(parsed.skipped).toBe(0)
    expect(parsed.deposits).toEqual([
      {
        txAt: new Date('2027-02-01T12:34:39+09:00'),
        amountKrw: 100_000,
        depositor: '홍길동27',
        bankMemo: '타행이체',
        balanceKrw: 1_234_567,
      },
    ])
  })

  it('열 순서가 달라도 읽는다', () => {
    const parsed = parseBankGrid([
      ['거래기록사항', '잔액', '입금액', '거래일시'],
      ['김영희88', 500000, 100000, '2027-02-02 09:00:05'],
    ])

    expect(parsed.corp).toBeNull()
    expect(parsed.deposits).toEqual([
      {
        txAt: new Date('2027-02-02T09:00:05+09:00'),
        amountKrw: 100_000,
        depositor: '김영희88',
        bankMemo: null,
        balanceKrw: 500_000,
      },
    ])
  })

  it('머리글의 (원)과 공백은 무시한다', () => {
    const parsed = parseBankGrid([
      ['거래 일시', '출금금액(원)', '입금금액(원)', '거래 후 잔액(원)', '거래내용', '거래기록사항'],
      ['2027.02.01 12:34:39', '', '100,000원', '1,234,567원', '', '홍길동27'],
    ])

    expect(parsed.deposits).toHaveLength(1)
    expect(parsed.deposits[0].amountKrw).toBe(100_000)
    expect(parsed.deposits[0].balanceKrw).toBe(1_234_567)
    expect(parsed.deposits[0].bankMemo).toBeNull()
  })

  it('거래일자와 거래시간이 따로 있어도 읽는다', () => {
    const parsed = parseBankGrid([
      ['거래일자', '입금금액', '거래후잔액', '거래기록사항', '거래시간'],
      ['2027/02/01', 100000, 200000, '홍길동27', '12:34:39'],
      ['20270202', 100000, 300000, '김영희28', '08:05'],
    ])

    expect(parsed.deposits.map((d) => d.txAt.toISOString())).toEqual([
      '2027-02-01T03:34:39.000Z',
      '2027-02-01T23:05:00.000Z',
    ])
  })

  it("'거래일자' 칸에 날짜와 시각이 함께 있어도 읽는다 (빠른조회 화면의 표가 이렇다)", () => {
    const parsed = parseBankGrid([
      ['구분', '거래일자', '출금금액(원)', '입금금액(원)', '거래후잔액(원)', '거래내용', '거래기록사항', '거래점'],
      [1, '2027/02/01 12:34:39', '', '100,000', '1,234,567', '타행이체', '홍길동27', '부천'],
      [2, serial(2027, 2, 2, 8, 5, 0), '', 100000, 1334567, '타행이체', '김영희28', '부천'],
    ])

    expect(parsed.skipped).toBe(0)
    expect(parsed.deposits.map((d) => d.txAt.toISOString())).toEqual([
      '2027-02-01T03:34:39.000Z',
      '2027-02-01T23:05:00.000Z',
    ])
  })

  it('날짜만 있고 시각이 어디에도 없는 줄은 읽지 못한 것으로 센다', () => {
    const parsed = parseBankGrid([
      ['거래일자', '입금금액', '거래후잔액', '거래기록사항'],
      ['2027/02/01 12:34:39', 100000, 200000, '홍길동27'],
      [serial(2027, 2, 2), 100000, 300000, '김영희28'],
      ['2027/02/03', 100000, 400000, '박철수29'],
    ])

    expect(parsed.deposits.map((d) => d.depositor)).toEqual(['홍길동27'])
    expect(parsed.skipped).toBe(2)
  })

  it('엑셀 날짜 번호로 된 칸을 읽는다', () => {
    const parsed = parseBankGrid([
      ['거래일시', '입금금액', '거래후잔액', '거래기록사항'],
      [serial(2027, 2, 1, 12, 34, 39), 100000, 200000, '홍길동27'],
    ])
    expect(parsed.deposits[0].txAt).toEqual(new Date('2027-02-01T12:34:39+09:00'))

    const split = parseBankGrid([
      ['거래일자', '거래시간', '입금금액', '거래후잔액', '거래기록사항'],
      [serial(2027, 2, 1), 45279 / 86400, 100000, 200000, '홍길동27'],
    ])
    expect(split.deposits[0].txAt).toEqual(new Date('2027-02-01T12:34:39+09:00'))
  })

  it('출금 줄, 합계 줄, 빈 줄은 건너뛴다', () => {
    const parsed = parseBankGrid(
      grid(
        [1, '2027/02/01 09:00:00', '50,000', '', '900,000', '인터넷뱅킹', '비료구입', '부천'],
        [2, '2027/02/01 12:34:39', '', '100,000', '1,000,000', '타행이체', '홍길동27', '부천'],
        [3, '2027/02/01 13:00:00', '', '0', '1,000,000', '', '', ''],
        [],
        ['합계', '', '50,000', '100,000', '', '', '', '']
      )
    )

    expect(parsed.deposits.map((d) => d.depositor)).toEqual(['홍길동27'])
    expect(parsed.skipped).toBe(0)
  })

  it('입금자명이 비어 있는 입금도 읽는다 (이자 등)', () => {
    const parsed = parseBankGrid(
      grid([1, '2027/02/01 03:00:00', '', '12', '1,000,012', '예금이자', '', ''])
    )

    expect(parsed.deposits).toHaveLength(1)
    expect(parsed.deposits[0].depositor).toBe('')
    expect(parsed.deposits[0].amountKrw).toBe(12)
  })

  it('시각이나 잔액을 읽지 못한 입금 줄은 세어 둔다', () => {
    const parsed = parseBankGrid(
      grid(
        [1, '2027/02/01 12:34:39', '', '100,000', '1,000,000', '타행이체', '홍길동27', ''],
        [2, '2027/02/01', '', '100,000', '1,100,000', '타행이체', '김영희28', ''],
        [3, '2027/02/01 15:00:00', '', '100,000', '?', '타행이체', '박철수29', '']
      )
    )

    expect(parsed.deposits.map((d) => d.depositor)).toEqual(['홍길동27'])
    expect(parsed.skipped).toBe(2)
  })

  it('입금이 없는 파일은 0건이다', () => {
    expect(parseBankGrid(grid())).toEqual({ corp: 'HOJEONG', deposits: [], skipped: 0 })
  })

  describe('계좌 찾기', () => {
    const body: Grid = [
      ['거래일시', '입금금액', '거래후잔액', '거래기록사항'],
      ['2027/02/01 12:34:39', 100000, 200000, '홍길동27'],
    ]

    it('머리글 위쪽의 계좌번호로 법인을 안다', () => {
      expect(parseBankGrid([['계좌번호 : 351-1404-1545-73'], ...body]).corp).toBe('KJFARM')
      expect(parseBankGrid([['계좌', '3511404141583'], ...body]).corp).toBe('HOJEONG')
    })

    it('계좌번호가 없거나 가려져 있으면 null', () => {
      expect(parseBankGrid(body).corp).toBeNull()
      expect(parseBankGrid([['계좌번호', '351-****-1415-83'], ...body]).corp).toBeNull()
    })

    it('입금 줄에 적힌 숫자는 계좌번호로 보지 않는다', () => {
      const parsed = parseBankGrid([
        ['거래일시', '입금금액', '거래후잔액', '거래기록사항'],
        ['2027/02/01 12:34:39', 100000, 200000, '3511404154573'],
      ])
      expect(parsed.corp).toBeNull()
    })
  })

  describe('읽지 못하는 파일', () => {
    it('머리글을 찾지 못하면 BAD_FILE', () => {
      expect(codeOf(() => parseBankGrid([]))).toBe('BAD_FILE')
      expect(codeOf(() => parseBankGrid([['이름', '금액'], ['홍길동', 100000]]))).toBe(
        'BAD_FILE'
      )
    })

    it('잔액 열이 없으면 BAD_FILE (지문을 만들 수 없다)', () => {
      expect(
        codeOf(() =>
          parseBankGrid([
            ['거래일시', '입금금액', '거래기록사항'],
            ['2027/02/01 12:34:39', 100000, '홍길동27'],
          ])
        )
      ).toBe('BAD_FILE')
    })

    it('입금 줄을 하나도 읽지 못하면 BAD_FILE', () => {
      expect(
        codeOf(() =>
          parseBankGrid([
            ['거래일자', '입금금액', '거래후잔액', '거래기록사항'],
            ['2027/02/01', 100000, 200000, '홍길동27'],
          ])
        )
      ).toBe('BAD_FILE')
    })
  })
})

describe('readGrid', () => {
  const rows = grid([
    1,
    '2027/02/01 12:34:39',
    '',
    100000,
    1234567,
    '타행이체',
    '홍길동27',
    '부천',
  ])
  const expected = {
    corp: 'HOJEONG',
    skipped: 0,
    deposits: [
      {
        txAt: new Date('2027-02-01T12:34:39+09:00'),
        amountKrw: 100_000,
        depositor: '홍길동27',
        bankMemo: '타행이체',
        balanceKrw: 1_234_567,
      },
    ],
  }

  it('xlsx 파일을 읽는다', () => {
    expect(parseBankFile(workbookBytes(rows, 'xlsx'))).toEqual(expected)
  })

  it('xls 파일을 읽는다', () => {
    expect(parseBankFile(workbookBytes(rows, 'biff8'))).toEqual(expected)
  })

  it('날짜 칸이 날짜 번호로 들어 있는 xls 를 읽는다', () => {
    const dated = grid([
      1,
      serial(2027, 2, 1, 12, 34, 39),
      '',
      100000,
      1234567,
      '타행이체',
      '홍길동27',
      '부천',
    ])
    expect(parseBankFile(workbookBytes(dated, 'biff8'))).toEqual(expected)
  })

  it('EUC-KR 로 된 HTML 표(이름만 xls)를 읽는다', () => {
    // <table> 계좌번호 351-1404-1415-83 / 거래일시·입금금액·거래후잔액·거래내용·거래기록사항 /
    // 2027/02/01 12:34:39 · 100,000 · 1,234,567 · 타행이체 · 홍길동27
    const html = hexBytes(
      '3c68746d6c3e3c686561643e3c6d65746120687474702d65717569763d22436f6e74656e742d547970652220636f6e74656e743d22746578742f68746d6c3b20636861727365743d6575632d6b72223e3c2f686561643e3c626f64793e3c7461626c653e3c74723e3c74643eb0e8c1c2b9f8c8a33c2f74643e3c74643e3335312d313430342d313431352d38333c2f74643e3c2f74723e3c74723e3c74643eb0c5b7a1c0cfbdc33c2f74643e3c74643ec0d4b1ddb1ddbed73c2f74643e3c74643eb0c5b7a1c8c4c0dcbed73c2f74643e3c74643eb0c5b7a1b3bbbfeb3c2f74643e3c74643eb0c5b7a1b1e2b7cfbbe7c7d73c2f74643e3c2f74723e3c74723e3c74643e323032372f30322f30312031323a33343a33393c2f74643e3c74643e3130302c3030303c2f74643e3c74643e312c3233342c3536373c2f74643e3c74643ec5b8c7e0c0ccc3bc3c2f74643e3c74643ec8abb1e6b5bf32373c2f74643e3c2f74723e3c2f7461626c653e3c2f626f64793e3c2f68746d6c3e'
    )
    expect(parseBankFile(html)).toEqual(expected)
  })

  it('UTF-8 CSV 를 읽는다', () => {
    const csv = [
      '계좌번호,351-1404-1415-83',
      '거래일시,입금금액,거래후잔액,거래내용,거래기록사항',
      '2027/02/01 12:34:39,"100,000","1,234,567",타행이체,홍길동27',
    ].join('\n')
    expect(parseBankFile(new TextEncoder().encode(csv))).toEqual(expected)
  })

  it('첫 시트를 줄·칸 배열로 돌려준다', () => {
    const read = readGrid(workbookBytes([['가', 1], ['나', 2]], 'xlsx'))
    expect(read).toEqual([
      ['가', 1],
      ['나', 2],
    ])
  })

  it('거래내역이 아닌 파일은 BAD_FILE', () => {
    expect(codeOf(() => parseBankFile(new Uint8Array([1, 2, 3, 4])))).toBe('BAD_FILE')
    expect(codeOf(() => parseBankFile(new Uint8Array([])))).toBe('BAD_FILE')
    expect(codeOf(() => parseBankFile(new TextEncoder().encode('안녕하세요')))).toBe(
      'BAD_FILE'
    )
  })
})

describe('resolveCorp', () => {
  it('파일에서 찾은 계좌를 쓴다', () => {
    expect(resolveCorp('HOJEONG', null)).toBe('HOJEONG')
    expect(resolveCorp('KJFARM', 'KJFARM')).toBe('KJFARM')
  })

  it('파일에 없으면 고른 계좌를 쓴다', () => {
    expect(resolveCorp(null, 'KJFARM')).toBe('KJFARM')
  })

  it('둘이 다르거나 둘 다 없으면 BAD_FILE', () => {
    expect(codeOf(() => resolveCorp('HOJEONG', 'KJFARM'))).toBe('BAD_FILE')
    expect(codeOf(() => resolveCorp(null, null))).toBe('BAD_FILE')
  })
})

describe('toIngestRows', () => {
  it('지문을 만들고 잔액은 버린다', () => {
    const deposit = {
      txAt: new Date('2027-02-01T12:34:39+09:00'),
      amountKrw: 100_000,
      depositor: '홍길동27',
      bankMemo: '타행이체',
      balanceKrw: 1_234_567,
    }

    const [row] = toIngestRows('HOJEONG', [deposit])

    expect(row).toEqual({
      txAt: deposit.txAt,
      amountKrw: 100_000,
      depositor: '홍길동27',
      bankMemo: '타행이체',
      rowKey: rowKeyOf({ corp: 'HOJEONG', ...deposit }),
    })
    expect(row).not.toHaveProperty('balanceKrw')
    // 자동 조회가 만든 지문과 같다 (scripts/bank-check/row-key-vectors.json 의 첫 줄)
    expect(row.rowKey).toBe(
      '915104c4457e04e89147f032aaf715895de209a2fa1ff60c08976b88a9dace78'
    )
  })
})
