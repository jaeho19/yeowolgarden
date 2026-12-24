/**
 * 부지 도형(필지·시설·밭·구획). 원본은 data/site/site-2027.json 이고
 * scripts/site/build-geojson.py 가 만든다. 손으로 고치지 않는다.
 */
import raw from '@/data/site/site-2027.json'

import type { CorpKey } from '@/lib/corps'
import { isPlotPyeong, PLOT_SIZES, type PlotPyeong } from '@/lib/pricing'

/** [경도, 위도] */
export type LngLat = [number, number]

export type SiteFeatureKind = 'parcel' | 'structure' | 'zone' | 'plot'

export interface SiteFeature {
  type: 'Feature'
  properties: {
    kind: SiteFeatureKind
    name?: string
    plotNumber?: number
    zone?: number
    parcel?: string
    corp?: CorpKey
    /** 구획(과 밭)의 크기. 3평이나 5평 */
    pyeong?: number
  }
  geometry: { type: 'Polygon'; coordinates: LngLat[][] }
}

export interface SiteFeatureCollection {
  type: 'FeatureCollection'
  seasonYear: number
  source: string
  features: SiteFeature[]
}

export interface SitePlot {
  plotNumber: number
  zone: number
  parcel: string
  corp: CorpKey
  /** 3평이나 5평. 체험비가 이 값으로 정해진다(lib/pricing.ts) */
  pyeong: PlotPyeong
  /** 닫힌 고리. 첫 점과 끝 점이 같다 */
  ring: LngLat[]
}

export const SITE = raw as unknown as SiteFeatureCollection

export const SITE_SEASON_YEAR: number = SITE.seasonYear

export const SITE_PLOTS: SitePlot[] = SITE.features
  .filter((f) => f.properties.kind === 'plot')
  .map((f) => ({
    plotNumber: f.properties.plotNumber as number,
    zone: f.properties.zone as number,
    parcel: f.properties.parcel as string,
    corp: f.properties.corp as CorpKey,
    pyeong: plotPyeongProperty(f),
    ring: f.geometry.coordinates[0],
  }))
  .sort((a, b) => a.plotNumber - b.plotNumber)

function plotPyeongProperty(f: SiteFeature): PlotPyeong {
  const value = f.properties.pyeong
  if (!isPlotPyeong(value)) {
    throw new Error(`구획 ${f.properties.plotNumber}의 크기(pyeong)가 없거나 3·5가 아닙니다.`)
  }
  return value
}

/** 크기별 구획 수. { 3: 46, 5: 79 } */
export const SITE_PLOT_COUNT_BY_PYEONG: Record<PlotPyeong, number> = Object.fromEntries(
  PLOT_SIZES.map((size) => [size, SITE_PLOTS.filter((p) => p.pyeong === size).length])
) as Record<PlotPyeong, number>

export interface SiteZone {
  zone: number
  name: string
  parcel: string
  pyeong: PlotPyeong
}

/** 밭 구역 1~8 */
export const SITE_ZONES: SiteZone[] = SITE.features
  .filter((f) => f.properties.kind === 'zone')
  .map((f) => ({
    zone: f.properties.zone as number,
    name: f.properties.name ?? '',
    parcel: f.properties.parcel as string,
    pyeong: plotPyeongProperty(f),
  }))
  .sort((a, b) => a.zone - b.zone)

/** 부지 전체를 감싸는 범위 [[서, 남], [동, 북]] */
export const SITE_BOUNDS: [LngLat, LngLat] = (() => {
  let west = Infinity
  let south = Infinity
  let east = -Infinity
  let north = -Infinity
  for (const feature of SITE.features) {
    for (const [lng, lat] of feature.geometry.coordinates[0]) {
      west = Math.min(west, lng)
      east = Math.max(east, lng)
      south = Math.min(south, lat)
      north = Math.max(north, lat)
    }
  }
  return [
    [west, south],
    [east, north],
  ]
})()

export const SITE_CENTER: LngLat = [
  (SITE_BOUNDS[0][0] + SITE_BOUNDS[1][0]) / 2,
  (SITE_BOUNDS[0][1] + SITE_BOUNDS[1][1]) / 2,
]

const PLOT_BY_NUMBER = new Map(SITE_PLOTS.map((p) => [p.plotNumber, p]))

export function sitePlot(plotNumber: number): SitePlot | undefined {
  return PLOT_BY_NUMBER.get(plotNumber)
}

/** 구획의 크기. 없는 구획이면 null */
export function plotPyeongOf(plotNumber: number): PlotPyeong | null {
  return PLOT_BY_NUMBER.get(plotNumber)?.pyeong ?? null
}

/** 구획의 중심점 */
export function plotCenter(plot: SitePlot): LngLat {
  // 닫힌 고리라 끝 점은 첫 점과 같다
  const points = plot.ring.slice(0, -1)
  const lng = points.reduce((sum, p) => sum + p[0], 0) / points.length
  const lat = points.reduce((sum, p) => sum + p[1], 0) / points.length
  return [lng, lat]
}

/** from 구획에서 가까운 순으로 candidates 에서 count 개를 고른다. 자기 자신은 뺀다 */
export function nearestPlotNumbers(
  from: number,
  candidates: readonly number[],
  count: number
): number[] {
  const origin = PLOT_BY_NUMBER.get(from)
  if (!origin) return []
  const [originLng, originLat] = plotCenter(origin)
  const cos = Math.cos((originLat * Math.PI) / 180)

  const ranked: { n: number; distance: number }[] = []
  for (const n of candidates) {
    const plot = PLOT_BY_NUMBER.get(n)
    if (!plot || n === from) continue
    const [lng, lat] = plotCenter(plot)
    ranked.push({ n, distance: ((lng - originLng) * cos) ** 2 + (lat - originLat) ** 2 })
  }
  return ranked
    .sort((a, b) => a.distance - b.distance || a.n - b.n)
    .slice(0, count)
    .map((item) => item.n)
}

/** 주소의 ?plot=27 을 구획 번호로 읽는다. 없는 구획이면 null */
export function parsePlotParam(raw: unknown): number | null {
  if (typeof raw !== 'string' || !/^\d{1,3}$/.test(raw)) return null
  const n = Number(raw)
  return PLOT_BY_NUMBER.has(n) ? n : null
}

/** 주소의 ?near=28,31,45 를 구획 번호 목록으로 읽는다 */
export function parsePlotListParam(raw: unknown, max = 3): number[] {
  if (typeof raw !== 'string') return []
  const out: number[] = []
  for (const part of raw.split(',')) {
    const n = parsePlotParam(part)
    if (n !== null && !out.includes(n)) out.push(n)
    if (out.length >= max) break
  }
  return out
}
