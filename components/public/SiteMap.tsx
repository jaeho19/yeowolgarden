'use client'

/**
 * 부지 지도. 브이월드 항공사진 위에 필지 경계, 시설, 구획을 그린다.
 *
 * - 지도 엔진(MapLibre)은 이 컴포넌트가 화면에 들어올 때 불러온다
 * - 띄우지 못하면(키 없음, WebGL2 없음, 타일이 안 옴, 20초 안에 안 뜸) onUnavailable 을
 *   부른다. 부르는 쪽이 목록 화면으로 바꾼다
 * - 구획 상태는 GeoJSON 속성(s)으로 넣고, 바뀌면 통째로 갈아 끼운다 (125개라 가볍다).
 *   빗금 무늬와 필터는 feature-state 를 읽지 못한다
 *
 * 참고: docs/02-design/features/site-renewal-2027.design.md 9.2
 */
import { useEffect, useRef, useState } from 'react'
import type {
  FilterSpecification,
  GeoJSONSource,
  Map as MapLibreMap,
} from 'maplibre-gl'

import 'maplibre-gl/dist/maplibre-gl.css'

import { HATCH_LINE, PLOT_COLOR } from '@/components/public/PlotLegend'
import { Button } from '@/components/ui/button'
import type { PlotStatusCode } from '@/lib/schemas/application'
import {
  SITE,
  SITE_BOUNDS,
  SITE_CENTER,
  SITE_PLOTS,
  plotCenter,
  type LngLat,
} from '@/lib/site-data'
import { cn } from '@/lib/utils'

type Statuses = Record<number, PlotStatusCode>

export interface SiteMapProps {
  /** 구획 번호 → 상태 글자 */
  statuses: Statuses
  selected: number | null
  /** 굵은 테두리로 표시할 구획 (가까운 빈 구획 안내) */
  highlighted?: number[]
  onSelect: (plotNumber: number) => void
  /** 지도를 띄우지 못했을 때 */
  onUnavailable: () => void
  className?: string
}

const LOAD_TIMEOUT_MS = 20_000
/** 누른 자리에서 이만큼(px) 안의 구획까지 잡는다. 작은 구획도 손가락으로 누를 수 있게 */
const TAP_PAD = 14
/** 구획 번호가 보이기 시작하는 확대 단계 */
const LABEL_MIN_ZOOM = 18.2
const NO_PLOTS: number[] = []
const CENTERS = new Map(SITE_PLOTS.map((p) => [p.plotNumber, plotCenter(p)]))
/**
 * 구획이 화면에서 이보다 작게(짧은 변, px) 보이면, 눌렀을 때 고르지 않고 누른 곳을 먼저 확대한다.
 * 부지 전체가 보이는 첫 화면에서는 구획이 휴대폰에서 7px 안팎이라 손가락 하나에 여러 구획이 걸린다
 * (8단계 사용성 점검).
 */
const MIN_TAP_PLOT_PX = 24
/** 그렇게 확대하면 구획의 짧은 변이 이만큼 보인다 */
const ZOOMED_PLOT_PX = 34
/** 누른 곳을 크게 보여 주는 시간(ms) */
const ZOOM_MS = 450
/** 커지기 시작한 뒤 이 시간(ms) 안에 또 누르면 두 번 연달아 누른 것으로 본다 */
const DOUBLE_TAP_MS = 600
/** 가장 짧은 구획 변의 두 끝점. 지금 화면에서 구획이 몇 px 로 보이는지 잴 때 쓴다 */
const SHORTEST_EDGE: [LngLat, LngLat] = (() => {
  let best: [LngLat, LngLat] = [SITE_PLOTS[0].ring[0], SITE_PLOTS[0].ring[1]]
  let bestLength = Infinity
  for (const plot of SITE_PLOTS) {
    for (let i = 1; i < plot.ring.length; i++) {
      const a = plot.ring[i - 1]
      const b = plot.ring[i]
      // 몇 미터 거리라 평면으로 본다. 경도 차이는 위도에 맞춰 줄인다
      const dx = (b[0] - a[0]) * Math.cos((a[1] * Math.PI) / 180)
      const length = Math.hypot(dx, b[1] - a[1])
      if (length > 1e-7 && length < bestLength) {
        bestLength = length
        best = [a, b]
      }
    }
  }
  return best
})()

/** 지금 화면에서 가장 작은 구획의 짧은 변 (px) */
function plotSizePx(map: MapLibreMap): number {
  const a = map.project(SHORTEST_EDGE[0])
  const b = map.project(SHORTEST_EDGE[1])
  return Math.hypot(a.x - b.x, a.y - b.y)
}

function supportsWebgl2(): boolean {
  try {
    return document.createElement('canvas').getContext('webgl2') !== null
  } catch {
    return false
  }
}

function satelliteTiles(key: string): string {
  return `https://api.vworld.kr/req/wmts/1.0.0/${key}/Satellite/{z}/{y}/{x}.jpeg`
}

/**
 * 농장 한가운데의 타일 한 장을 그림으로 받아 본다.
 * 키가 만료되면 그림 대신 오류 문서가 오므로 여기서 걸러진다.
 */
function probeTile(template: string): Promise<boolean> {
  const z = 17
  const n = 2 ** z
  const [lng, lat] = SITE_CENTER
  const x = Math.floor(((lng + 180) / 360) * n)
  const rad = (lat * Math.PI) / 180
  const y = Math.floor(((1 - Math.asinh(Math.tan(rad)) / Math.PI) / 2) * n)
  const url = template
    .replace('{z}', String(z))
    .replace('{y}', String(y))
    .replace('{x}', String(x))

  return new Promise((resolve) => {
    const image = new Image()
    const timer = setTimeout(() => resolve(false), 8000)
    image.onload = () => {
      clearTimeout(timer)
      resolve(image.naturalWidth > 0)
    }
    image.onerror = () => {
      clearTimeout(timer)
      resolve(false)
    }
    image.src = url
  })
}

function featuresOf(kind: 'parcel' | 'structure') {
  return {
    type: 'FeatureCollection' as const,
    features: SITE.features.filter((f) => f.properties.kind === kind),
  }
}

function plotFeatures(statuses: Statuses) {
  return {
    type: 'FeatureCollection' as const,
    features: SITE_PLOTS.map((p) => ({
      type: 'Feature' as const,
      properties: {
        plotNumber: p.plotNumber,
        // DB에 없는 구획은 고를 수 없는 것으로 그린다
        s: statuses[p.plotNumber] ?? 'B',
      },
      geometry: { type: 'Polygon' as const, coordinates: [p.ring] },
    })),
  }
}

function plotLabelFeatures() {
  return {
    type: 'FeatureCollection' as const,
    features: SITE_PLOTS.map((p) => ({
      type: 'Feature' as const,
      properties: { plotNumber: p.plotNumber },
      geometry: { type: 'Point' as const, coordinates: plotCenter(p) },
    })),
  }
}

function onlyPlot(plotNumber: number | null): FilterSpecification {
  return ['==', ['get', 'plotNumber'], plotNumber ?? -1]
}

function onlyPlots(list: number[]): FilterSpecification {
  return ['in', ['get', 'plotNumber'], ['literal', list]]
}

function context2d(width: number, height: number): CanvasRenderingContext2D {
  const canvas = document.createElement('canvas')
  canvas.width = width
  canvas.height = height
  const ctx = canvas.getContext('2d')
  if (!ctx) throw new Error('canvas 2d 를 쓸 수 없습니다')
  return ctx
}

/** 준비 중 구획에 까는 빗금 무늬 */
function hatchImage(): ImageData {
  const size = 16
  const ctx = context2d(size, size)
  ctx.fillStyle = PLOT_COLOR.B
  ctx.fillRect(0, 0, size, size)
  ctx.strokeStyle = HATCH_LINE
  ctx.lineWidth = 2.5
  for (const offset of [-size, 0, size]) {
    ctx.beginPath()
    ctx.moveTo(offset, size)
    ctx.lineTo(offset + size, 0)
    ctx.stroke()
  }
  return ctx.getImageData(0, 0, size, size)
}

const NUMBER_SCALE = 2
const NUMBER_FONT = `700 ${13 * NUMBER_SCALE}px "Pretendard Variable", Pretendard, system-ui, sans-serif`

/** 구획 번호 그림. 글꼴 서버 없이 번호를 그리려고 그림으로 만든다 */
function numberImage(plotNumber: number): ImageData {
  const scale = NUMBER_SCALE
  const text = String(plotNumber)
  const width = (text.length * 8 + 8) * scale
  const height = 18 * scale
  const ctx = context2d(width, height)
  ctx.font = NUMBER_FONT
  ctx.textAlign = 'center'
  ctx.textBaseline = 'middle'
  ctx.lineJoin = 'round'
  ctx.lineWidth = 3 * scale
  ctx.strokeStyle = 'rgba(24, 30, 18, 0.9)'
  ctx.strokeText(text, width / 2, height / 2 + scale)
  ctx.fillStyle = '#ffffff'
  ctx.fillText(text, width / 2, height / 2 + scale)
  return ctx.getImageData(0, 0, width, height)
}

function addSiteLayers(map: MapLibreMap, statuses: Statuses): void {
  map.addImage('hatch', hatchImage(), { pixelRatio: 2 })
  for (const p of SITE_PLOTS) {
    map.addImage(`n${p.plotNumber}`, numberImage(p.plotNumber), { pixelRatio: 2 })
  }

  map.addSource('parcels', { type: 'geojson', data: featuresOf('parcel') })
  map.addSource('structures', { type: 'geojson', data: featuresOf('structure') })
  map.addSource('plots', { type: 'geojson', data: plotFeatures(statuses) })
  map.addSource('plot-labels', { type: 'geojson', data: plotLabelFeatures() })

  map.addLayer({
    id: 'parcel-line',
    type: 'line',
    source: 'parcels',
    paint: {
      'line-color': '#ffffff',
      'line-opacity': 0.75,
      'line-width': 1.5,
      'line-dasharray': [3, 2],
    },
  })
  map.addLayer({
    id: 'structure-fill',
    type: 'fill',
    source: 'structures',
    paint: { 'fill-color': '#e3e0d8', 'fill-opacity': 0.55 },
  })
  map.addLayer({
    id: 'plot-fill',
    type: 'fill',
    source: 'plots',
    paint: {
      'fill-color': [
        'match',
        ['get', 's'],
        'A',
        PLOT_COLOR.A,
        'H',
        PLOT_COLOR.H,
        'C',
        PLOT_COLOR.C,
        PLOT_COLOR.B,
      ],
      'fill-opacity': 0.9,
    },
  })
  map.addLayer({
    id: 'plot-hatch',
    type: 'fill',
    source: 'plots',
    filter: ['==', ['get', 's'], 'B'],
    paint: { 'fill-pattern': 'hatch' },
  })
  map.addLayer({
    id: 'plot-line',
    type: 'line',
    source: 'plots',
    paint: {
      'line-color': '#ffffff',
      'line-width': ['interpolate', ['linear'], ['zoom'], 17, 0.6, 20, 2],
    },
  })
  // 가까운 빈 구획 안내: 어두운 테두리 위에 노란 테두리
  map.addLayer({
    id: 'plot-near-casing',
    type: 'line',
    source: 'plots',
    filter: onlyPlots(NO_PLOTS),
    paint: { 'line-color': '#1f2a14', 'line-width': 6 },
  })
  map.addLayer({
    id: 'plot-near',
    type: 'line',
    source: 'plots',
    filter: onlyPlots(NO_PLOTS),
    paint: { 'line-color': '#ffd84d', 'line-width': 3 },
  })
  // 고른 구획: 어두운 테두리 위에 흰 테두리
  map.addLayer({
    id: 'plot-selected-casing',
    type: 'line',
    source: 'plots',
    filter: onlyPlot(null),
    paint: { 'line-color': '#1f2a14', 'line-width': 7 },
  })
  map.addLayer({
    id: 'plot-selected',
    type: 'line',
    source: 'plots',
    filter: onlyPlot(null),
    paint: { 'line-color': '#ffffff', 'line-width': 3.5 },
  })
  // 기울여 볼 때만 켠다
  map.addLayer({
    id: 'structure-3d',
    type: 'fill-extrusion',
    source: 'structures',
    layout: { visibility: 'none' },
    paint: {
      'fill-extrusion-color': '#e3e0d8',
      'fill-extrusion-height': 3.2,
      'fill-extrusion-opacity': 0.92,
    },
  })
  map.addLayer({
    id: 'plot-number',
    type: 'symbol',
    source: 'plot-labels',
    minzoom: LABEL_MIN_ZOOM,
    layout: {
      'icon-image': ['concat', 'n', ['to-string', ['get', 'plotNumber']]],
      'icon-overlap': 'always',
      'icon-size': [
        'interpolate',
        ['linear'],
        ['zoom'],
        LABEL_MIN_ZOOM,
        0.8,
        20,
        1.5,
        21,
        2.2,
      ],
    },
  })
}

/** 누른 자리의 구획. 정확히 누르지 못했으면 주변에서 가장 가까운 구획 */
function pickPlot(map: MapLibreMap, x: number, y: number): number | null {
  const exact = map.queryRenderedFeatures([x, y], { layers: ['plot-fill'] })
  if (exact.length > 0) return Number(exact[0].properties.plotNumber)

  const around = map.queryRenderedFeatures(
    [
      [x - TAP_PAD, y - TAP_PAD],
      [x + TAP_PAD, y + TAP_PAD],
    ],
    { layers: ['plot-fill'] }
  )
  let best: number | null = null
  let bestDistance = Infinity
  for (const feature of around) {
    const plotNumber = Number(feature.properties.plotNumber)
    const center = CENTERS.get(plotNumber)
    if (!center) continue
    const point = map.project(center)
    const distance = (point.x - x) ** 2 + (point.y - y) ** 2
    if (distance < bestDistance) {
      best = plotNumber
      bestDistance = distance
    }
  }
  return best
}

export function SiteMap({
  statuses,
  selected,
  highlighted = NO_PLOTS,
  onSelect,
  onUnavailable,
  className,
}: SiteMapProps) {
  const containerRef = useRef<HTMLDivElement>(null)
  const mapRef = useRef<MapLibreMap | null>(null)
  const [ready, setReady] = useState(false)
  const [tilted, setTilted] = useState(false)

  // 지도 이벤트 안에서 최신 값을 쓰기 위해 담아 둔다
  const latest = useRef({ statuses, onSelect, onUnavailable })
  useEffect(() => {
    latest.current = { statuses, onSelect, onUnavailable }
  })

  useEffect(() => {
    const container = containerRef.current
    if (!container) return
    let cancelled = false
    let map: MapLibreMap | null = null
    let timer: ReturnType<typeof setTimeout> | undefined

    const fail = () => {
      if (!cancelled) latest.current.onUnavailable()
    }

    async function start(target: HTMLDivElement) {
      try {
        const key = process.env.NEXT_PUBLIC_VWORLD_KEY
        if (!key || !supportsWebgl2()) return fail()
        const tiles = satelliteTiles(key)
        if (!(await probeTile(tiles))) return fail()

        // 번호는 그림으로 한 번만 그리므로, 숫자 글꼴 조각이 와 있어야 한다. 못 받으면 기본 글꼴로 그린다
        const [ml] = await Promise.all([
          import('maplibre-gl'),
          document.fonts.load(NUMBER_FONT, '0123456789').catch(() => []),
        ])
        if (cancelled) return
        // 번들러에서는 워커 파일의 주소를 직접 알려 줘야 한다
        ml.setWorkerUrl(
          new URL('maplibre-gl/dist/maplibre-gl-worker.mjs', import.meta.url).href
        )

        const [[west, south], [east, north]] = SITE_BOUNDS
        const created = new ml.Map({
          container: target,
          style: {
            version: 8,
            sources: {
              satellite: {
                type: 'raster',
                tiles: [tiles],
                tileSize: 256,
                minzoom: 6,
                maxzoom: 19,
                attribution: '항공사진 © 브이월드',
              },
            },
            layers: [{ id: 'satellite', type: 'raster', source: 'satellite' }],
          },
          bounds: SITE_BOUNDS,
          fitBoundsOptions: { padding: 28 },
          maxBounds: [
            [west - 0.003, south - 0.002],
            [east + 0.003, north + 0.002],
          ],
          minZoom: 15,
          maxZoom: 21,
          dragRotate: false,
          touchPitch: false,
          pitchWithRotate: false,
          // 한 손가락으로 밀면 페이지가 움직이고, 두 손가락으로 지도를 움직인다
          cooperativeGestures: true,
          // 두 번 연달아 누르면 아래의 '누른 곳 크게 보기'가 도중에 끊긴다. 확대는 누르기와 단추로 한다
          doubleClickZoom: false,
          attributionControl: { compact: true },
          locale: {
            'CooperativeGesturesHandler.WindowsHelpText':
              'Ctrl 키를 누른 채 스크롤하면 지도가 확대됩니다',
            'CooperativeGesturesHandler.MacHelpText':
              '⌘ 키를 누른 채 스크롤하면 지도가 확대됩니다',
            'CooperativeGesturesHandler.MobileHelpText':
              '두 손가락으로 지도를 움직입니다',
            'NavigationControl.ZoomIn': '확대',
            'NavigationControl.ZoomOut': '축소',
          },
        })
        map = created
        mapRef.current = created
        created.touchZoomRotate.disableRotation()
        created.addControl(
          new ml.NavigationControl({ showCompass: false }),
          'top-right'
        )

        timer = setTimeout(fail, LOAD_TIMEOUT_MS)
        created.on('load', () => {
          clearTimeout(timer)
          if (cancelled) return
          try {
            addSiteLayers(created, latest.current.statuses)
          } catch {
            return fail()
          }
          setReady(true)
        })
        let zooming: { center: LngLat; zoom: number; until: number } | null = null
        created.on('click', (event: {
          point: { x: number; y: number }
          originalEvent: { timeStamp: number }
        }) => {
          const { x, y } = event.point
          // 실제로 누른 시각. 느린 휴대폰에서 처리가 밀려도 두 번 누른 간격이 달라지지 않는다
          const tappedAt = event.originalEvent.timeStamp
          // 두 번 연달아 누르면 두 번째 손이 닿을 때 지도가 멈춘다. 처음 누른 곳으로 마저 간다
          if (zooming && tappedAt < zooming.until) {
            created.easeTo({ center: zooming.center, zoom: zooming.zoom, duration: ZOOM_MS })
            return
          }
          // 구획이 손가락보다 훨씬 작게 보이면 누른 곳을 먼저 크게 보여 준다. 고르는 것은 다음에 누를 때
          const size = plotSizePx(created)
          if (size < MIN_TAP_PLOT_PX) {
            const { lng, lat } = created.unproject([x, y])
            zooming = {
              center: [lng, lat],
              zoom: Math.min(
                created.getMaxZoom(),
                created.getZoom() + Math.log2(ZOOMED_PLOT_PX / size)
              ),
              until: tappedAt + DOUBLE_TAP_MS,
            }
            created.easeTo({ center: zooming.center, zoom: zooming.zoom, duration: ZOOM_MS })
            return
          }
          const plotNumber = pickPlot(created, x, y)
          if (plotNumber !== null) latest.current.onSelect(plotNumber)
        })
        created.on('mousemove', (event: { point: { x: number; y: number } }) => {
          const over = created.queryRenderedFeatures(
            [event.point.x, event.point.y],
            { layers: ['plot-fill'] }
          )
          created.getCanvas().style.cursor = over.length > 0 ? 'pointer' : ''
        })
      } catch {
        fail()
      }
    }

    // 화면에 들어올 때 지도 엔진을 불러온다
    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((entry) => entry.isIntersecting)) {
          observer.disconnect()
          void start(container)
        }
      },
      { rootMargin: '200px' }
    )
    observer.observe(container)

    return () => {
      cancelled = true
      observer.disconnect()
      clearTimeout(timer)
      map?.remove()
      mapRef.current = null
    }
  }, [])

  useEffect(() => {
    const map = mapRef.current
    if (!ready || !map) return
    void map.getSource<GeoJSONSource>('plots')?.setData(plotFeatures(statuses))
  }, [ready, statuses])

  useEffect(() => {
    const map = mapRef.current
    if (!ready || !map) return
    map.setFilter('plot-selected-casing', onlyPlot(selected))
    map.setFilter('plot-selected', onlyPlot(selected))
  }, [ready, selected])

  useEffect(() => {
    const map = mapRef.current
    if (!ready || !map) return
    map.setFilter('plot-near-casing', onlyPlots(highlighted))
    map.setFilter('plot-near', onlyPlots(highlighted))
  }, [ready, highlighted])

  useEffect(() => {
    const map = mapRef.current
    if (!ready || !map) return
    map.setLayoutProperty('structure-3d', 'visibility', tilted ? 'visible' : 'none')
    map.setLayoutProperty('structure-fill', 'visibility', tilted ? 'none' : 'visible')
    map.easeTo({ pitch: tilted ? 55 : 0, bearing: tilted ? -20 : 0, duration: 500 })
  }, [ready, tilted])

  return (
    <div
      data-map-ready={ready}
      className={cn(
        'relative overflow-hidden rounded-md border border-border bg-secondary',
        className
      )}
    >
      {/* MapLibre 가 이 요소를 position: relative 로 바꾼다. 크기는 높이·너비로 준다 */}
      <div
        ref={containerRef}
        className="h-full w-full"
        aria-label="농장 지도. 구획을 눌러 고릅니다"
      />
      {!ready && (
        <p className="absolute inset-0 flex items-center justify-center text-base text-muted-foreground">
          지도를 불러오는 중입니다…
        </p>
      )}
      {ready && (
        <Button
          type="button"
          variant="outline"
          aria-pressed={tilted}
          onClick={() => setTilted((value) => !value)}
          className="absolute top-3 left-3 h-11 bg-background px-3 text-sm"
        >
          {tilted ? '평면으로 보기' : '기울여 보기'}
        </Button>
      )}
    </div>
  )
}
