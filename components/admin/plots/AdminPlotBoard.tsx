'use client'

/**
 * 어드민 구획 현황: 지도(또는 목록)에서 구획을 누르면 아래에 그 구획의 신청과 버튼이 나온다.
 * 공개 화면과 달리 모든 구획을 고를 수 있다.
 *
 * 참고: docs/02-design/features/site-renewal-2027.design.md 10.2, 10.3
 */
import { useCallback, useMemo, useState } from 'react'

import { PlotDetailPanel } from '@/components/admin/plots/PlotDetailPanel'
import { PlotLegend } from '@/components/public/PlotLegend'
import { PlotList } from '@/components/public/PlotList'
import { SiteMap } from '@/components/public/SiteMap'
import { Button } from '@/components/ui/button'
import type { AdminPlotView } from '@/lib/admin-plots'
import {
  PLOT_STATUS_CODE,
  PLOT_STATUS_LABEL,
  type PlotStatus,
  type PlotStatusCode,
} from '@/lib/schemas/application'

const ORDER: PlotStatus[] = ['AVAILABLE', 'HELD', 'CONFIRMED', 'BLOCKED']
const BIG = 'h-11 px-4 text-base'

export function AdminPlotBoard({
  plots,
  initialSelected,
}: {
  plots: AdminPlotView[]
  initialSelected: number | null
}) {
  const [selected, setSelected] = useState<number | null>(initialSelected)
  const [view, setView] = useState<'map' | 'list'>('map')
  const [mapFailed, setMapFailed] = useState(false)
  const onMapUnavailable = useCallback(() => setMapFailed(true), [])

  const statuses = useMemo(() => {
    const map: Record<number, PlotStatusCode> = {}
    for (const plot of plots) map[plot.plotNumber] = PLOT_STATUS_CODE[plot.status]
    return map
  }, [plots])

  const counts = useMemo(() => {
    const out: Record<PlotStatus, number> = { AVAILABLE: 0, HELD: 0, CONFIRMED: 0, BLOCKED: 0 }
    for (const plot of plots) out[plot.status] += 1
    return out
  }, [plots])

  const current = plots.find((plot) => plot.plotNumber === selected) ?? null
  const showMap = view === 'map' && !mapFailed

  return (
    <div>
      <ul aria-label="구획 수" className="flex flex-wrap gap-x-6 gap-y-2 text-base text-foreground">
        <li>
          {'전체 '}
          <strong className="font-semibold tabular-nums">{plots.length}</strong>
        </li>
        {ORDER.map((status) => (
          <li key={status}>
            {`${PLOT_STATUS_LABEL[status]} `}
            <strong className="font-semibold tabular-nums">{counts[status]}</strong>
          </li>
        ))}
      </ul>

      <div className="mt-4 flex flex-wrap items-center justify-between gap-3">
        <PlotLegend />
        {!mapFailed && (
          <div className="flex gap-2" role="group" aria-label="보기 방식">
            <Button
              type="button"
              variant={view === 'map' ? 'default' : 'outline'}
              aria-pressed={view === 'map'}
              onClick={() => setView('map')}
              className={BIG}
            >
              지도로 보기
            </Button>
            <Button
              type="button"
              variant={view === 'list' ? 'default' : 'outline'}
              aria-pressed={view === 'list'}
              onClick={() => setView('list')}
              className={BIG}
            >
              목록으로 보기
            </Button>
          </div>
        )}
      </div>

      {mapFailed && (
        <p className="mt-4 text-sm text-muted-foreground">
          지도를 불러오지 못해 목록으로 보여 드립니다.
        </p>
      )}

      <div className="mt-4">
        {showMap ? (
          <SiteMap
            statuses={statuses}
            selected={selected}
            onSelect={setSelected}
            onUnavailable={onMapUnavailable}
            className="h-[60svh] max-h-[720px] min-h-[400px]"
          />
        ) : (
          <PlotList
            statuses={statuses}
            selected={selected}
            onSelect={setSelected}
            allSelectable
          />
        )}
      </div>

      <div
        data-testid="admin-plot-panel"
        aria-live="polite"
        className="sticky bottom-0 z-20 -mx-4 mt-6 border-t border-border bg-background px-4 pt-4 pb-[calc(env(safe-area-inset-bottom)+1rem)] sm:mx-0 sm:rounded-md sm:border sm:px-6 sm:pb-4"
      >
        {current ? (
          <PlotDetailPanel key={current.id} plot={current} />
        ) : (
          <p className="text-base text-foreground">
            구획을 누르면 신청한 분과 잠그기·메모 버튼이 나옵니다.
          </p>
        )}
      </div>
    </div>
  )
}
