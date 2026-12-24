/**
 * 구획 시드. 도형 파일(data/site/)의 구획을 plots 테이블에 넣는다.
 * 다시 돌려도 이미 있는 구획의 상태는 건드리지 않는다.
 */
import { createId } from '@paralleldrive/cuid2'
import { eq, sql } from 'drizzle-orm'

import { plots, settings } from '@/db/schema'
import type { AppDb } from '@/db/types'
import { SITE_PLOTS, SITE_SEASON_YEAR } from '@/lib/site-data'

async function countPlots(db: AppDb, seasonYear: number): Promise<number> {
  const row = await db
    .select({ cnt: sql<number>`count(*)` })
    .from(plots)
    .where(eq(plots.seasonYear, seasonYear))
    .get()
  return Number(row?.cnt ?? 0)
}

export async function seedPlots(
  db: AppDb,
  seasonYear: number = SITE_SEASON_YEAR
): Promise<{ total: number; inserted: number }> {
  const before = await countPlots(db, seasonYear)
  const rows = SITE_PLOTS.map((p) => ({
    id: createId(),
    seasonYear,
    plotNumber: p.plotNumber,
    zone: p.zone,
    parcel: p.parcel,
    corp: p.corp,
  }))
  await db
    .insert(plots)
    .values(rows)
    .onConflictDoNothing({ target: [plots.seasonYear, plots.plotNumber] })
  const after = await countPlots(db, seasonYear)
  return { total: after, inserted: after - before }
}

/**
 * 시즌 날짜의 기본값 (운영자 2026-12-08, 가이드라인 1·2·4장).
 * 2월 1일 오전 10시 접수 시작, 3월 31일까지 환불, 4월 2일 개장.
 * 해마다 바뀌면 어드민 설정에서 고친다.
 */
export function defaultSeasonSettings(seasonYear: number) {
  return {
    RECRUITMENT_OPENS_AT: `${seasonYear}-02-01T10:00:00+09:00`,
    REFUND_DEADLINE_DATE: `${seasonYear}-03-31`,
    SEASON_OPEN_DATE: `${seasonYear}-04-02`,
  }
}

/** 접수는 꺼진 상태로 시작한다. 이미 있는 값은 바꾸지 않는다. */
export async function seedSettings(
  db: AppDb,
  seasonYear: number = SITE_SEASON_YEAR
): Promise<void> {
  const dates = defaultSeasonSettings(seasonYear)
  await db
    .insert(settings)
    .values([
      { key: 'CURRENT_SEASON_YEAR', value: String(seasonYear) },
      { key: 'RECRUITMENT_OPEN', value: 'false' },
      ...Object.entries(dates).map(([key, value]) => ({ key, value })),
    ])
    .onConflictDoNothing({ target: settings.key })
}
