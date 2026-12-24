/**
 * 입금 대조 테스트의 공통 준비.
 * 구획과 설정을 넣고 접수를 연다. 회원 8명(user-1 ~ user-8)을 만든다.
 * 시나리오의 구획은 5평만 쓴다(케이제이팜 땅은 모두 5평). 입금액은 5평 비용(PLOT_PRICE)이다.
 */
import { eq } from 'drizzle-orm'

import { plots, settings, users } from '@/db/schema'
import type { AppDb } from '@/db/types'
import {
  ingestDeposits,
  type IngestInput,
  type IngestRow,
} from '@/lib/bank/ingest'
import { claimPlot } from '@/lib/claims'
import type { CorpKey } from '@/lib/corps'
import { DomainError } from '@/lib/errors'
import { seedPlots, seedSettings } from '@/lib/plot-seed'
import { PRICE_BY_PYEONG } from '@/lib/pricing'
import { plotPyeongOf } from '@/lib/site-data'

/** 시나리오 구획(5평)의 비용 */
export const PLOT_PRICE = PRICE_BY_PYEONG[5]

/** 접수 시작(2/1 오전 10시) 5분 뒤. 이때 신청하면 기한은 2/3 밤 12시다 */
export const APPLIED_AT = new Date('2027-02-01T10:05:00+09:00')
export const DUE_AT = new Date('2027-02-03T23:59:59.999+09:00')
/** 기한 전의 밤 9시 */
export const NIGHT_1 = new Date('2027-02-02T21:00:00+09:00')
/** 기한이 지난 뒤의 밤 9시 */
export const NIGHT_3 = new Date('2027-02-04T21:00:00+09:00')
export const NIGHT_4 = new Date('2027-02-05T21:00:00+09:00')

export interface Scenario {
  /** 호정의 5평 구획 번호들 (오름차순) */
  hojeong: number[]
  /** 케이제이팜의 5평 구획 번호들 (오름차순) */
  kjfarm: number[]
}

export async function seedScenario(db: AppDb): Promise<Scenario> {
  await seedPlots(db)
  await seedSettings(db)
  await db
    .update(settings)
    .set({ value: 'true' })
    .where(eq(settings.key, 'RECRUITMENT_OPEN'))
  await db.insert(users).values(
    Array.from({ length: 8 }, (_, i) => ({
      id: `user-${i + 1}`,
      provider: 'kakao' as const,
      providerAccountId: `k-${i + 1}`,
    }))
  )
  const rows = await db
    .select({ n: plots.plotNumber, corp: plots.corp })
    .from(plots)
    .orderBy(plots.plotNumber)
    .all()
  const fivePyeong = rows.filter((r) => plotPyeongOf(r.n) === 5)
  return {
    hojeong: fivePyeong.filter((r) => r.corp === 'HOJEONG').map((r) => r.n),
    kjfarm: fivePyeong.filter((r) => r.corp === 'KJFARM').map((r) => r.n),
  }
}

/** n번 회원이 구획을 신청한다. 회원마다 휴대폰 번호가 다르다 */
export function applyAs(
  db: AppDb,
  n: number,
  plotNumber: number,
  name = '홍길동',
  at: Date = APPLIED_AT
) {
  return claimPlot(
    db,
    {
      userId: `user-${n}`,
      plotNumber,
      name,
      phone: `0101000${String(n).padStart(4, '0')}`,
    },
    at
  )
}

let keySeq = 0

/** 시험용 입금 한 줄. 지문은 부를 때마다 다르다 */
export function depositRow(
  depositor: string,
  over: Partial<IngestRow> = {}
): IngestRow {
  keySeq += 1
  return {
    txAt: new Date('2027-02-02T12:00:00+09:00'),
    amountKrw: PLOT_PRICE,
    depositor,
    bankMemo: '타행이체',
    rowKey: keySeq.toString(16).padStart(64, '0'),
    ...over,
  }
}

/** 자동 조회분을 넣는다. 조회한 시각과 처리한 시각이 모두 at 이다 */
export function ingestAt(
  db: AppDb,
  corp: CorpKey,
  rows: IngestRow[],
  at: Date = NIGHT_1,
  over: Partial<IngestInput> = {}
) {
  return ingestDeposits(
    db,
    { corp, source: 'AUTO_FETCH', status: 'OK', fetchedAt: at, rows, ...over },
    at
  )
}

/** 두 계좌를 모두 0건으로 반영한다 (일괄 해제의 조건을 만든다) */
export async function syncBoth(db: AppDb, at: Date): Promise<void> {
  await ingestAt(db, 'HOJEONG', [], at)
  await ingestAt(db, 'KJFARM', [], at)
}

/** 던진 오류의 코드. 성공하면 '성공' */
export async function codeOf(promise: Promise<unknown>): Promise<string> {
  try {
    await promise
  } catch (error) {
    return error instanceof DomainError ? error.code : `다른 오류: ${String(error)}`
  }
  return '성공'
}
