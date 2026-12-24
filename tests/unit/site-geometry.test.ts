import { describe, expect, it } from 'vitest'

import {
  SITE,
  SITE_BOUNDS,
  SITE_CENTER,
  SITE_PLOTS,
  SITE_ZONES,
  nearestPlotNumbers,
  parsePlotListParam,
  parsePlotParam,
  plotCenter,
  sitePlot,
  type LngLat,
} from '@/lib/site-data'

/** 농장 근처에서 쓰는 평면 근사 거리(m) */
function meters(a: LngLat, b: LngLat): number {
  const dx = (a[0] - b[0]) * 111320 * Math.cos((37.5138 * Math.PI) / 180)
  const dy = (a[1] - b[1]) * 110574
  return Math.hypot(dx, dy)
}

const centerOf = (n: number) => plotCenter(sitePlot(n) as NonNullable<ReturnType<typeof sitePlot>>)

describe('밭 구역과 부지 범위', () => {
  it('밭 구역 8개에 이름이 있다', () => {
    expect(SITE_ZONES.map((z) => z.zone)).toEqual([1, 2, 3, 4, 5, 6, 7, 8])
    for (const zone of SITE_ZONES) {
      expect(zone.name.length).toBeGreaterThan(0)
      expect(zone.parcel).toMatch(/^11[12](-[12])?$/)
    }
  })

  it('부지 범위가 모든 도형을 감싼다', () => {
    const [[west, south], [east, north]] = SITE_BOUNDS
    for (const feature of SITE.features) {
      for (const [lng, lat] of feature.geometry.coordinates[0]) {
        expect(lng).toBeGreaterThanOrEqual(west)
        expect(lng).toBeLessThanOrEqual(east)
        expect(lat).toBeGreaterThanOrEqual(south)
        expect(lat).toBeLessThanOrEqual(north)
      }
    }
    expect(SITE_CENTER).toEqual([(west + east) / 2, (south + north) / 2])
  })
})

describe('구획 중심점', () => {
  it('구획 안에 있다 (모서리에서 4m 안쪽)', () => {
    for (const plot of SITE_PLOTS) {
      const center = plotCenter(plot)
      for (const corner of plot.ring) {
        expect(meters(center, corner)).toBeLessThan(4)
      }
    }
  })

  it('번호로 구획을 찾는다', () => {
    expect(sitePlot(27)?.plotNumber).toBe(27)
    expect(sitePlot(0)).toBeUndefined()
    expect(sitePlot(126)).toBeUndefined()
  })
})

describe('nearestPlotNumbers', () => {
  const all = SITE_PLOTS.map((p) => p.plotNumber)

  it('가까운 순으로 고르고 자기 자신은 뺀다', () => {
    const near = nearestPlotNumbers(27, all, 3)

    expect(near).toHaveLength(3)
    expect(near).not.toContain(27)
    const distances = near.map((n) => meters(centerOf(27), centerOf(n)))
    expect(distances).toEqual([...distances].sort((a, b) => a - b))
    // 바로 옆 구획이다 (구획 3×5.5m, 사이 0.5~1m)
    expect(distances[0]).toBeLessThan(8)
  })

  it('고른 것보다 가까운 후보는 없다', () => {
    const near = nearestPlotNumbers(60, all, 3)
    const farthest = Math.max(...near.map((n) => meters(centerOf(60), centerOf(n))))
    for (const n of all) {
      if (n === 60 || near.includes(n)) continue
      expect(meters(centerOf(60), centerOf(n))).toBeGreaterThanOrEqual(farthest)
    }
  })

  it('후보 안에서만 고른다', () => {
    expect(nearestPlotNumbers(1, [100, 101, 102], 3).sort()).toEqual([100, 101, 102])
    expect(nearestPlotNumbers(1, [50], 3)).toEqual([50])
    expect(nearestPlotNumbers(1, [], 3)).toEqual([])
  })

  it('없는 구획에서 찾으면 빈 목록', () => {
    expect(nearestPlotNumbers(999, all, 3)).toEqual([])
    expect(nearestPlotNumbers(1, [999, 2], 3)).toEqual([2])
  })
})

describe('주소 인자 읽기', () => {
  it('?plot=27 을 구획 번호로 읽는다', () => {
    expect(parsePlotParam('27')).toBe(27)
    expect(parsePlotParam('102')).toBe(102)
  })

  it('없는 구획, 숫자가 아닌 값은 null', () => {
    expect(parsePlotParam('0')).toBeNull()
    expect(parsePlotParam('126')).toBeNull()
    expect(parsePlotParam('27a')).toBeNull()
    expect(parsePlotParam('-1')).toBeNull()
    expect(parsePlotParam(undefined)).toBeNull()
    expect(parsePlotParam(['27', '28'])).toBeNull()
  })

  it('?near=28,31,45 를 목록으로 읽는다 (최대 3개, 겹치면 하나)', () => {
    expect(parsePlotListParam('28,31,45')).toEqual([28, 31, 45])
    expect(parsePlotListParam('28,28,999,x,31,45,46')).toEqual([28, 31, 45])
    expect(parsePlotListParam('')).toEqual([])
    expect(parsePlotListParam(undefined)).toEqual([])
  })
})
