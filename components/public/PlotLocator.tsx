/**
 * 구획 위치 약도. 지도 엔진 없이 SVG로 그린다 (인쇄해도 그대로 나온다).
 * 위쪽이 북쪽이다.
 */
import {
  SITE,
  SITE_BOUNDS,
  SITE_PLOTS,
  plotCenter,
  sitePlot,
  type LngLat,
} from '@/lib/site-data'
import { cn } from '@/lib/utils'

const [[WEST, SOUTH], [EAST, NORTH]] = SITE_BOUNDS
/** 위도 1도를 그림의 몇 단위로 볼지. 1단위가 약 1.1m다 */
const SCALE = 100_000
const COS = Math.cos((((SOUTH + NORTH) / 2) * Math.PI) / 180)
const PAD = 10
const WIDTH = (EAST - WEST) * COS * SCALE + PAD * 2
const HEIGHT = (NORTH - SOUTH) * SCALE + PAD * 2

function project([lng, lat]: LngLat): [number, number] {
  return [(lng - WEST) * COS * SCALE + PAD, (NORTH - lat) * SCALE + PAD]
}

function pathOf(ring: LngLat[]): string {
  const points = ring.map((p) => {
    const [x, y] = project(p)
    return `${x.toFixed(1)},${y.toFixed(1)}`
  })
  return `M${points.join('L')}Z`
}

function pathsOf(kind: 'parcel' | 'structure'): string {
  return SITE.features
    .filter((f) => f.properties.kind === kind)
    .map((f) => pathOf(f.geometry.coordinates[0]))
    .join('')
}

const PARCELS = pathsOf('parcel')
const STRUCTURES = pathsOf('structure')
const PLOTS = SITE_PLOTS.map((p) => pathOf(p.ring)).join('')

export function PlotLocator({
  plotNumber,
  className,
}: {
  plotNumber: number
  className?: string
}) {
  const plot = sitePlot(plotNumber)
  if (!plot) return null
  const [cx, cy] = project(plotCenter(plot))

  return (
    <svg
      viewBox={`0 0 ${WIDTH.toFixed(1)} ${HEIGHT.toFixed(1)}`}
      role="img"
      aria-label={`농장 약도. ${plotNumber}번 구획의 위치`}
      className={cn('h-auto', className)}
    >
      <path d={PARCELS} className="fill-secondary stroke-border" strokeWidth={0.8} />
      <path d={STRUCTURES} className="fill-[#d9d6cf]" />
      <path d={PLOTS} className="fill-brand-200 stroke-background" strokeWidth={0.4} />
      <path d={pathOf(plot.ring)} className="fill-brand-700" />
      <circle
        cx={cx}
        cy={cy}
        r={9}
        className="fill-none stroke-soil-600"
        strokeWidth={1.8}
      />
    </svg>
  )
}
