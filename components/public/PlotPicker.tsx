'use client'

/**
 * 자리 고르기. 지도와 목록을 오가며 구획을 고르고, 아래 패널의 버튼으로 신청하러 간다.
 * 구획 상태는 20초마다, 그리고 화면으로 돌아올 때 다시 받는다.
 *
 * 참고: docs/02-design/features/site-renewal-2027.design.md 6.1, 6.5, 9.2
 */
import { useCallback, useEffect, useMemo, useState } from 'react'

import { LinkButton } from '@/components/public/LinkButton'
import { PlotLegend } from '@/components/public/PlotLegend'
import { PlotList } from '@/components/public/PlotList'
import { SiteMap } from '@/components/public/SiteMap'
import { Button } from '@/components/ui/button'
import { PLOT_SIZES, formatKrw, formatManwon, priceOf } from '@/lib/pricing'
import { recruitmentNotice } from '@/lib/recruitment'
import type {
  PlotStatusCode,
  PlotStatusResponse,
} from '@/lib/schemas/application'
import { SITE_ZONES, plotPyeongOf } from '@/lib/site-data'

const REFRESH_MS = 20_000

/** '3평은 밭 1·3·4' 처럼 크기별 밭 번호 */
const ZONES_BY_SIZE = PLOT_SIZES.map((size) => ({
  size,
  zones: SITE_ZONES.filter((zone) => zone.pyeong === size).map((zone) => zone.zone),
}))

/** 고를 수 없는 구획을 눌렀을 때의 설명 */
const TAKEN_MESSAGE: Record<Exclude<PlotStatusCode, 'A'>, string> = {
  H: '다른 분이 신청해 입금을 기다리는 자리입니다.',
  C: '신청이 끝난 자리입니다.',
  B: '준비 중인 자리입니다.',
}

interface PlotPickerProps {
  initial: PlotStatusResponse
  /** 접수 전이거나 닫혀 있을 때의 안내. 접수 중이면 null */
  initialNotice: string | null
  initialSelected: number | null
  /** 굵은 테두리로 표시할 가까운 빈 구획 */
  highlighted: number[]
}

function samePlots(a: PlotStatusResponse, b: PlotStatusResponse): boolean {
  return (
    a.open === b.open &&
    a.opensAt === b.opensAt &&
    a.plots.length === b.plots.length &&
    a.plots.every((p, i) => p.n === b.plots[i].n && p.s === b.plots[i].s)
  )
}

export function PlotPicker({
  initial,
  initialNotice,
  initialSelected,
  highlighted,
}: PlotPickerProps) {
  const [data, setData] = useState(initial)
  const [notice, setNotice] = useState(initialNotice)
  const [selected, setSelected] = useState(initialSelected)
  const [view, setView] = useState<'map' | 'list'>('map')
  const [mapFailed, setMapFailed] = useState(false)

  useEffect(() => {
    let stopped = false

    async function refresh() {
      if (document.visibilityState !== 'visible') return
      try {
        const res = await fetch('/api/plots/status', { cache: 'no-store' })
        if (!res.ok) return
        const next = (await res.json()) as PlotStatusResponse
        if (stopped) return
        setData((prev) => (samePlots(prev, next) ? prev : next))
        setNotice(recruitmentNotice(next, new Date()))
      } catch {
        // 다음 차례에 다시 받는다
      }
    }

    const timer = setInterval(refresh, REFRESH_MS)
    document.addEventListener('visibilitychange', refresh)
    window.addEventListener('pageshow', refresh)
    return () => {
      stopped = true
      clearInterval(timer)
      document.removeEventListener('visibilitychange', refresh)
      window.removeEventListener('pageshow', refresh)
    }
  }, [])

  const statuses = useMemo(() => {
    const map: Record<number, PlotStatusCode> = {}
    for (const plot of data.plots) map[plot.n] = plot.s
    return map
  }, [data])

  const available = data.plots.filter((p) => p.s === 'A').length
  const showMap = view === 'map' && !mapFailed
  const onMapUnavailable = useCallback(() => setMapFailed(true), [])

  const bigButton = 'h-11 px-4 text-base'

  return (
    <div>
      {notice && (
        <p className="mb-4 rounded-md border border-border bg-secondary p-3 text-sm leading-relaxed text-foreground sm:p-4 sm:text-base">
          {notice} 자리는 미리 둘러볼 수 있습니다.
        </p>
      )}
      {highlighted.length > 0 && (
        <p
          role="status"
          className="mb-4 rounded-md border border-border bg-secondary p-3 text-sm leading-relaxed text-foreground sm:p-4 sm:text-base"
        >
          고르신 자리는 다른 분이 먼저 신청했습니다. 가까운 빈 구획{' '}
          {highlighted.map((n) => `${n}번`).join(', ')}을 굵은 테두리로
          표시했습니다.
        </p>
      )}

      <div className="flex flex-wrap items-center justify-between gap-3">
        <PlotLegend />
        {!mapFailed && (
          <div className="flex gap-2" role="group" aria-label="보기 방식">
            <Button
              type="button"
              variant={view === 'map' ? 'default' : 'outline'}
              aria-pressed={view === 'map'}
              onClick={() => setView('map')}
              className={bigButton}
            >
              지도로 보기
            </Button>
            <Button
              type="button"
              variant={view === 'list' ? 'default' : 'outline'}
              aria-pressed={view === 'list'}
              onClick={() => setView('list')}
              className={bigButton}
            >
              목록으로 보기
            </Button>
          </div>
        )}
      </div>

      <SizeNote />

      {mapFailed && (
        <p className="mt-4 text-sm text-muted-foreground">
          지도를 불러오지 못해 목록으로 보여 드립니다.
        </p>
      )}

      <div className="mt-4">
        {showMap ? (
          <>
            {/* 누르기 전에 읽도록 지도 위에 둔다 (8단계 사용성 점검) */}
            <p className="mb-2 text-base text-foreground">
              원하는 곳을 한 번 누르면 크게 보입니다. 그다음 구획을 누르면 아래에
              번호가 나옵니다.
            </p>
            <SiteMap
              statuses={statuses}
              selected={selected}
              highlighted={highlighted}
              onSelect={setSelected}
              onUnavailable={onMapUnavailable}
              className="h-[64svh] max-h-[760px] min-h-[420px]"
            />
          </>
        ) : (
          <PlotList
            statuses={statuses}
            selected={selected}
            highlighted={highlighted}
            onSelect={setSelected}
          />
        )}
      </div>

      <div
        data-testid="plot-panel"
        aria-live="polite"
        className="sticky bottom-0 z-20 -mx-4 mt-6 border-t border-border bg-background px-4 pt-4 pb-[calc(env(safe-area-inset-bottom)+1rem)] sm:mx-0 sm:rounded-md sm:border sm:px-6 sm:pb-4"
      >
        <SelectionPanel
          selected={selected}
          status={selected === null ? undefined : (statuses[selected] ?? 'B')}
          available={available}
          notice={notice}
        />
      </div>
    </div>
  )
}

function SelectionPanel({
  selected,
  status,
  available,
  notice,
}: {
  selected: number | null
  status: PlotStatusCode | undefined
  available: number
  notice: string | null
}) {
  if (selected === null || status === undefined) {
    return (
      <p className="text-base leading-relaxed text-foreground">
        {available > 0 ? (
          <>
            초록색 구획을 눌러 자리를 골라 주세요. 남은 구획은{' '}
            <strong className="font-semibold tabular-nums">{available}개</strong>
            입니다.
          </>
        ) : (
          '남은 구획이 없습니다. 취소된 자리가 생기면 다시 열립니다.'
        )}
      </p>
    )
  }

  const pyeong = plotPyeongOf(selected)

  if (status !== 'A') {
    return (
      <p className="text-base leading-relaxed text-foreground">
        <strong className="font-semibold tabular-nums">{selected}번 구획</strong>{' '}
        · {TAKEN_MESSAGE[status]}
      </p>
    )
  }

  return (
    <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
      <p className="text-lg text-foreground">
        <strong className="font-semibold tabular-nums">{selected}번 구획</strong>
        {pyeong !== null && (
          <>
            {' '}
            · {pyeong}평 ·{' '}
            <strong className="font-semibold tabular-nums">{formatKrw(priceOf(pyeong))}</strong>
          </>
        )}
      </p>
      {notice ? (
        <p className="text-base text-muted-foreground">{notice}</p>
      ) : (
        <LinkButton href={`/apply/${selected}`} className="h-12 px-6 text-lg">
          이 자리 신청
        </LinkButton>
      )}
    </div>
  )
}

/** 구획 크기와 체험비. 지도와 목록 어느 쪽이든 고르기 전에 읽는다 */
function SizeNote() {
  return (
    <p className="mt-4 text-base leading-relaxed text-foreground">
      구획은 두 가지 크기입니다.{' '}
      {ZONES_BY_SIZE.map(({ size, zones }, i) => (
        <span key={size}>
          {i > 0 && ', '}
          <strong className="font-semibold">
            {size}평 {formatManwon(priceOf(size))}
          </strong>
          {zones.length > 0 && ` (밭 ${zones.join('·')})`}
        </span>
      ))}
      .
    </p>
  )
}
