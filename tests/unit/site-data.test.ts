import { describe, expect, it } from 'vitest'

import { corpOfParcel } from '@/lib/corps'
import {
  SITE,
  SITE_PLOTS,
  SITE_PLOT_COUNT_BY_PYEONG,
  SITE_SEASON_YEAR,
  SITE_ZONES,
  plotPyeongOf,
  type LngLat,
} from '@/lib/site-data'

/** 농장 근처에서 쓰는 평면 근사 면적(㎡) */
function areaM2(ring: LngLat[]): number {
  const lat0 = 37.5138
  const mx = 111320 * Math.cos((lat0 * Math.PI) / 180)
  const my = 110574
  let sum = 0
  for (let i = 0; i < ring.length - 1; i++) {
    const [x1, y1] = [ring[i][0] * mx, ring[i][1] * my]
    const [x2, y2] = [ring[i + 1][0] * mx, ring[i + 1][1] * my]
    sum += x1 * y2 - x2 * y1
  }
  return Math.abs(sum) / 2
}

describe('site-data', () => {
  it('2027 시즌 구획이 125개이고 번호가 1부터 125까지 하나씩 있다', () => {
    expect(SITE_SEASON_YEAR).toBe(2027)
    expect(SITE_PLOTS).toHaveLength(125)
    expect(SITE_PLOTS.map((p) => p.plotNumber)).toEqual(
      Array.from({ length: 125 }, (_, i) => i + 1)
    )
  })

  it('호정 땅에 87개, KJ팜 땅에 38개다', () => {
    expect(SITE_PLOTS.filter((p) => p.corp === 'HOJEONG')).toHaveLength(87)
    expect(SITE_PLOTS.filter((p) => p.corp === 'KJFARM')).toHaveLength(38)
  })

  it('3평 46개(밭 1·3·4), 5평 79개다. 5평이 더 많다 (운영자 2026-12-08)', () => {
    expect(SITE_PLOT_COUNT_BY_PYEONG).toEqual({ 3: 46, 5: 79 })
    expect(SITE_ZONES.filter((z) => z.pyeong === 3).map((z) => z.zone)).toEqual([1, 3, 4])
    for (const p of SITE_PLOTS) {
      expect(SITE_ZONES.find((z) => z.zone === p.zone)?.pyeong).toBe(p.pyeong)
    }
    expect(plotPyeongOf(1)).toBe(3)
    expect(plotPyeongOf(27)).toBe(5)
    expect(plotPyeongOf(126)).toBeNull()
  })

  it('구획의 법인이 지번에서 정해지는 법인과 같다', () => {
    for (const p of SITE_PLOTS) {
      expect(p.corp).toBe(corpOfParcel(p.parcel))
    }
  })

  it('구획은 닫힌 사각형이고 면적이 크기에 맞다 (3평 9.9㎡, 5평 16.5㎡ 안팎)', () => {
    const range = { 3: [9.4, 10.4], 5: [15.5, 17.5] } as const
    for (const p of SITE_PLOTS) {
      expect(p.ring).toHaveLength(5)
      expect(p.ring[0]).toEqual(p.ring[4])
      const area = areaM2(p.ring)
      const [low, high] = range[p.pyeong]
      expect(area, `${p.plotNumber}번 (${p.pyeong}평)`).toBeGreaterThan(low)
      expect(area, `${p.plotNumber}번 (${p.pyeong}평)`).toBeLessThan(high)
      // 평으로 바꿔 반올림하면 이름 그대로다
      expect(Math.round(area / 3.3058)).toBe(p.pyeong)
    }
  })

  it('모든 좌표가 농장 주변에 있다', () => {
    for (const f of SITE.features) {
      for (const [lng, lat] of f.geometry.coordinates[0]) {
        expect(lng).toBeGreaterThan(126.79)
        expect(lng).toBeLessThan(126.797)
        expect(lat).toBeGreaterThan(37.511)
        expect(lat).toBeLessThan(37.517)
      }
    }
  })

  it('밭은 8개, 필지는 6개 지번이다', () => {
    const zones = SITE.features.filter((f) => f.properties.kind === 'zone')
    expect(zones).toHaveLength(8)
    const parcels = new Set(
      SITE.features
        .filter((f) => f.properties.kind === 'parcel')
        .map((f) => f.properties.parcel)
    )
    expect(parcels.size).toBe(6)
  })
})
