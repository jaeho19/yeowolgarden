/**
 * 구획 상태 조회. 공개 화면과 공개 API가 쓴다.
 * 내보내는 것은 구획 번호와 상태 글자뿐이다 (이름·전화·메모 없음).
 *
 * 참고: docs/02-design/features/site-renewal-2027.design.md 6.5
 */
import { and, eq } from 'drizzle-orm'

import { plots, type Plot } from '@/db/schema'
import type { DbReader } from '@/db/types'
import {
  PLOT_STATUS_CODE,
  type PlotStatusItem,
  type PlotStatusResponse,
} from '@/lib/schemas/application'
import { readSeason } from '@/lib/season'
import { nearestPlotNumbers, plotPyeongOf } from '@/lib/site-data'

export async function listPlotStatus(
  db: DbReader,
  seasonYear: number
): Promise<PlotStatusItem[]> {
  const rows = await db
    .select({ n: plots.plotNumber, status: plots.status })
    .from(plots)
    .where(eq(plots.seasonYear, seasonYear))
    .orderBy(plots.plotNumber)
    .all()
  return rows.map((row) => ({ n: row.n, s: PLOT_STATUS_CODE[row.status] }))
}

/** GET /api/plots/status 의 응답 */
export async function getPlotStatus(
  db: DbReader,
  now: Date = new Date()
): Promise<PlotStatusResponse> {
  const season = await readSeason(db, now)
  return {
    open: season.recruitment.open,
    opensAt: season.recruitment.opensAt,
    plots: await listPlotStatus(db, season.seasonYear),
  }
}

export async function findPlot(
  db: DbReader,
  seasonYear: number,
  plotNumber: number
): Promise<Plot | null> {
  const row = await db
    .select()
    .from(plots)
    .where(and(eq(plots.seasonYear, seasonYear), eq(plots.plotNumber, plotNumber)))
    .get()
  return row ?? null
}

/**
 * plotNumber 에서 가까운 빈 구획. "방금 다른 분이 먼저 신청했습니다" 뒤에 보여 준다.
 * 누르면 바로 신청되므로 같은 크기(같은 체험비)만 고른다.
 */
export async function nearbyAvailablePlots(
  db: DbReader,
  plotNumber: number,
  count = 3
): Promise<number[]> {
  const { seasonYear } = await readSeason(db)
  const list = await listPlotStatus(db, seasonYear)
  const size = plotPyeongOf(plotNumber)
  const available = list
    .filter((p) => p.s === 'A' && plotPyeongOf(p.n) === size)
    .map((p) => p.n)
  return nearestPlotNumbers(plotNumber, available, count)
}
