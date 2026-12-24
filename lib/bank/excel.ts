/**
 * 농협 거래내역 엑셀 읽기 (파일 올리기용, 예비 수단).
 *
 * 원본 파일(myexcel.xls)을 아직 보지 못했다. 그래서 열 위치를 정해 두지 않고
 * 머리글 이름으로 찾는다. 파일 형식도 정해 두지 않는다: xls, xlsx, 그리고 이름만
 * xls 인 HTML 표나 CSV 를 모두 받는다. 원본을 받으면 열 이름과 형식을 확정한다.
 *
 * 입금 줄만 읽는다. 출금 줄과 합계 줄은 버린다. 잔액은 지문을 만들 때만 쓴다.
 *
 * 참고: docs/02-design/features/site-renewal-2027.design.md 7.3
 */
import * as XLSX from 'xlsx'

import type { IngestRow } from '@/lib/bank/ingest'
import { rowKeyOf } from '@/lib/bank/row-key'
import { CORP_KEYS, CORPS, type CorpKey } from '@/lib/corps'
import { DomainError } from '@/lib/errors'

export type Cell = string | number | boolean | Date | null | undefined
export type Grid = Cell[][]

export interface ParsedDeposit {
  txAt: Date
  amountKrw: number
  /** 거래기록사항 */
  depositor: string
  /** 거래내용 */
  bankMemo: string | null
  /** 거래 후 잔액. 지문에만 쓴다 */
  balanceKrw: number
}

export interface ParsedBankFile {
  /** 파일에서 찾은 계좌의 법인. 못 찾았으면 null */
  corp: CorpKey | null
  deposits: ParsedDeposit[]
  /** 입금 줄인데 일시나 잔액을 읽지 못해 버린 줄 수 */
  skipped: number
}

/** 머리글 이름. 공백과 '(원)'을 지운 뒤 비교한다 */
const HEADER_ALIASES = {
  dateTime: ['거래일시'],
  date: ['거래일자', '거래일'],
  time: ['거래시간', '거래시각'],
  deposit: ['입금금액', '입금액'],
  balance: ['거래후잔액', '잔액'],
  depositor: ['거래기록사항', '기록사항'],
  memo: ['거래내용'],
} as const

type Column = keyof typeof HEADER_ALIASES
type Columns = Partial<Record<Column, number>>

/** 머리글은 파일 앞쪽에 있다 */
const HEADER_SEARCH_ROWS = 40

const NOT_A_STATEMENT =
  '거래내역 표를 찾지 못했습니다. 거래일시, 입금금액, 거래기록사항 머리글이 있는 농협 거래내역 파일인지 확인해 주세요.'
const NO_BALANCE =
  "'거래 후 잔액' 열을 찾지 못했습니다. 잔액이 들어 있는 거래내역 파일을 올려 주세요."
const NO_READABLE_ROW =
  '입금 줄의 거래 일시나 잔액을 읽지 못했습니다. 농협에서 내려받은 파일을 그대로 올려 주세요.'

/* ─────────────────────────────────────────────────────────
 * 파일 → 줄·칸 배열
 * ─────────────────────────────────────────────────────── */

/** 엑셀 파일은 ZIP(PK)이나 OLE(D0 CF)로 시작한다. 아니면 글자로 된 파일이다 */
function isBinaryWorkbook(bytes: Uint8Array): boolean {
  return (
    (bytes[0] === 0x50 && bytes[1] === 0x4b) ||
    (bytes[0] === 0xd0 && bytes[1] === 0xcf)
  )
}

/** HTML 표나 CSV 의 글자를 푼다. UTF-8 이 아니면 EUC-KR 로 본다 */
function decodeText(bytes: Uint8Array): string {
  if (bytes[0] === 0xff && bytes[1] === 0xfe) {
    return new TextDecoder('utf-16le').decode(bytes)
  }
  try {
    return new TextDecoder('utf-8', { fatal: true }).decode(bytes)
  } catch {
    return new TextDecoder('euc-kr').decode(bytes)
  }
}

/** 첫 시트를 줄·칸 배열로 읽는다. 숫자 칸은 숫자로, 글자 칸은 글자로 온다 */
export function readGrid(bytes: Uint8Array): Grid {
  let workbook: XLSX.WorkBook
  try {
    workbook = isBinaryWorkbook(bytes)
      ? XLSX.read(bytes, { type: 'array' })
      : // raw: 글자를 날짜나 숫자로 바꾸지 않고 그대로 둔다
        XLSX.read(decodeText(bytes), { type: 'string', raw: true })
  } catch {
    throw new DomainError('BAD_FILE')
  }
  const sheet = workbook.Sheets[workbook.SheetNames[0]]
  if (!sheet) throw new DomainError('BAD_FILE')
  return XLSX.utils.sheet_to_json<Cell[]>(sheet, {
    header: 1,
    raw: true,
    defval: '',
  })
}

/* ─────────────────────────────────────────────────────────
 * 줄·칸 배열 → 입금 줄
 * ─────────────────────────────────────────────────────── */

function textOf(cell: Cell): string {
  return cell === null || cell === undefined ? '' : String(cell).trim()
}

function headerKey(cell: Cell): string {
  return textOf(cell)
    .normalize('NFKC')
    .replace(/\(.*?\)/g, '')
    .replace(/\s+/g, '')
}

function findHeader(grid: Grid): { rowIndex: number; columns: Columns } | null {
  const limit = Math.min(grid.length, HEADER_SEARCH_ROWS)
  for (let rowIndex = 0; rowIndex < limit; rowIndex++) {
    const keys = (grid[rowIndex] ?? []).map(headerKey)
    const columns: Columns = {}
    for (const name of Object.keys(HEADER_ALIASES) as Column[]) {
      const aliases: readonly string[] = HEADER_ALIASES[name]
      const at = keys.findIndex((key) => aliases.includes(key))
      if (at >= 0) columns[name] = at
    }
    const hasWhen = columns.dateTime !== undefined || columns.date !== undefined
    if (hasWhen && columns.deposit !== undefined && columns.depositor !== undefined) {
      return { rowIndex, columns }
    }
  }
  return null
}

/** 머리글 위쪽(계좌 정보가 적힌 곳)에서 계좌번호를 찾는다. 둘 다 있거나 없으면 null */
function corpOf(heading: Grid): CorpKey | null {
  const found = new Set<CorpKey>()
  for (const row of heading) {
    for (const cell of row) {
      const digits = textOf(cell).replace(/\D/g, '')
      for (const key of CORP_KEYS) {
        if (digits.includes(CORPS[key].account.replace(/\D/g, ''))) found.add(key)
      }
    }
  }
  return found.size === 1 ? [...found][0] : null
}

function amountOf(cell: Cell): number | null {
  if (typeof cell === 'number') return Number.isFinite(cell) ? Math.round(cell) : null
  const text = textOf(cell).replace(/[,\s원]/g, '')
  return /^-?\d+$/.test(text) ? Number(text) : null
}

const pad = (value: string | number) => String(value).padStart(2, '0')

/**
 * 엑셀 날짜 번호(1900 기준)를 벽시계 시각으로 푼다.
 * 정수 부분이 날짜, 소수 부분이 하루 중의 시각이다. 초 단위로 맞춘다.
 */
function serialParts(serial: number): { ymd: string; hms: string } {
  const seconds = Math.round((serial - 25569) * 86_400)
  const iso = new Date(seconds * 1000).toISOString()
  return { ymd: iso.slice(0, 10), hms: iso.slice(11, 19) }
}

/** 'YYYY-MM-DD'. 읽지 못하면 null */
function ymdOf(cell: Cell): string | null {
  if (typeof cell === 'number') return cell >= 1 ? serialParts(cell).ymd : null
  const text = textOf(cell)
  const match =
    /(\d{4})\s*[./-]\s*(\d{1,2})\s*[./-]\s*(\d{1,2})/.exec(text) ??
    /^(\d{4})(\d{2})(\d{2})(?!\d)/.exec(text)
  return match ? `${match[1]}-${pad(match[2])}-${pad(match[3])}` : null
}

/** 'HH:mm:ss'. 읽지 못하면 null */
function hmsOf(cell: Cell): string | null {
  if (typeof cell === 'number') return serialParts(cell).hms
  const match = /(\d{1,2}):(\d{2})(?::(\d{2}))?/.exec(textOf(cell))
  return match ? `${pad(match[1])}:${match[2]}:${match[3] ?? '00'}` : null
}

/** 날짜 칸에 시각이 함께 들어 있으면 그 시각. 날짜만 있는 날짜 번호(정수)는 시각이 없는 것이다 */
function hmsInDateCell(cell: Cell): string | null {
  if (typeof cell === 'number' && Number.isInteger(cell)) return null
  return hmsOf(cell)
}

/**
 * 날짜와 시각. 한 칸에 함께 있거나(거래일시, 또는 빠른조회 화면처럼 '거래일자' 칸에
 * 시각까지) 두 칸(거래일자, 거래시간)에 나뉘어 있다. 시각 열이 있으면 그것을 먼저 쓴다.
 */
function whenOf(row: Cell[], columns: Columns): { ymd: string | null; hms: string | null } {
  const at = columns.dateTime ?? columns.date
  const cell = at === undefined ? undefined : row[at]
  const ymd = ymdOf(cell)
  const timed = columns.time === undefined ? null : hmsOf(row[columns.time])
  return { ymd, hms: timed ?? hmsInDateCell(cell) }
}

export function parseBankGrid(grid: Grid): ParsedBankFile {
  const header = findHeader(grid)
  if (!header) throw new DomainError('BAD_FILE', NOT_A_STATEMENT)
  const { columns } = header
  if (columns.balance === undefined) throw new DomainError('BAD_FILE', NO_BALANCE)
  const depositAt = columns.deposit as number
  const depositorAt = columns.depositor as number

  const deposits: ParsedDeposit[] = []
  let skipped = 0
  for (const row of grid.slice(header.rowIndex + 1)) {
    const amountKrw = amountOf(row[depositAt])
    // 출금 줄, 빈 줄
    if (amountKrw === null || amountKrw <= 0) continue
    const { ymd, hms } = whenOf(row, columns)
    // 날짜가 없으면 거래 줄이 아니다 (합계 줄 등)
    if (!ymd) continue

    const txAt = hms ? new Date(`${ymd}T${hms}+09:00`) : null
    const balanceKrw = amountOf(row[columns.balance])
    if (!txAt || Number.isNaN(txAt.getTime()) || balanceKrw === null) {
      skipped += 1
      continue
    }
    deposits.push({
      txAt,
      amountKrw,
      depositor: textOf(row[depositorAt]),
      bankMemo:
        columns.memo === undefined ? null : textOf(row[columns.memo]) || null,
      balanceKrw,
    })
  }
  if (deposits.length === 0 && skipped > 0) {
    throw new DomainError('BAD_FILE', NO_READABLE_ROW)
  }

  return { corp: corpOf(grid.slice(0, header.rowIndex)), deposits, skipped }
}

export function parseBankFile(bytes: Uint8Array): ParsedBankFile {
  return parseBankGrid(readGrid(bytes))
}

/** 어느 계좌의 파일인지 정한다. 파일에서 찾은 것과 화면에서 고른 것이 다르면 받지 않는다 */
export function resolveCorp(
  detected: CorpKey | null,
  chosen: CorpKey | null
): CorpKey {
  if (detected && chosen && detected !== chosen) {
    throw new DomainError(
      'BAD_FILE',
      '파일에 적힌 계좌와 고른 계좌가 다릅니다. 계좌를 다시 확인해 주세요.'
    )
  }
  const corp = detected ?? chosen
  if (!corp) {
    throw new DomainError(
      'BAD_FILE',
      '파일에서 계좌번호를 찾지 못했습니다. 어느 계좌의 파일인지 골라 주세요.'
    )
  }
  return corp
}

/** 지문을 만들고 잔액을 버린다. 자동 조회(nightly.py)와 같은 지문이 나온다 */
export function toIngestRows(
  corp: CorpKey,
  deposits: readonly ParsedDeposit[]
): IngestRow[] {
  return deposits.map(({ balanceKrw, ...deposit }) => ({
    ...deposit,
    rowKey: rowKeyOf({ corp, ...deposit, balanceKrw }),
  }))
}
