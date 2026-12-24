'use client'

/**
 * 구획 목록. 밭 구역별로 구획 번호 버튼을 나열한다.
 * 지도를 띄우지 못할 때, 그리고 지도보다 목록이 편한 사람이 쓴다.
 *
 * 참고: docs/02-design/features/site-renewal-2027.design.md 9.2
 */
import type { CSSProperties } from 'react'

import { HATCH_CSS, PLOT_COLOR } from '@/components/public/PlotLegend'
import { PLOT_CODE_LABEL, type PlotStatusCode } from '@/lib/schemas/application'
import { SITE_PLOTS, SITE_ZONES } from '@/lib/site-data'
import { cn } from '@/lib/utils'

interface PlotListProps {
  statuses: Record<number, PlotStatusCode>
  selected: number | null
  highlighted?: number[]
  onSelect: (plotNumber: number) => void
  /** 어드민 구획 현황: 상태와 관계없이 모든 구획을 고를 수 있다 */
  allSelectable?: boolean
}

/** 칸 안에 적는 짧은 상태 이름. 선택 가능한 칸에는 번호만 적는다 */
const SHORT: Record<PlotStatusCode, string> = {
  A: '',
  H: '대기',
  C: '확정',
  B: '준비',
}

function cellStyle(code: PlotStatusCode, isSelected: boolean): CSSProperties {
  if (code === 'A') return isSelected ? {} : { borderColor: PLOT_COLOR.A }
  if (code === 'B') return { background: HATCH_CSS }
  return { background: `${PLOT_COLOR[code]}${code === 'H' ? '80' : '66'}` }
}

export function PlotList({
  statuses,
  selected,
  highlighted = [],
  onSelect,
  allSelectable = false,
}: PlotListProps) {
  return (
    <div className="space-y-8">
      {SITE_ZONES.map((zone) => (
        <section key={zone.zone} aria-labelledby={`plot-zone-${zone.zone}`}>
          <h3
            id={`plot-zone-${zone.zone}`}
            className="text-base font-semibold text-foreground"
          >
            밭 {zone.zone}
            <span className="font-normal text-muted-foreground">
              {' '}
              · {zone.name} · {zone.pyeong}평
            </span>
          </h3>
          <ul className="mt-3 grid grid-cols-5 gap-2 sm:grid-cols-8 lg:grid-cols-12">
            {SITE_PLOTS.filter((p) => p.zone === zone.zone).map((p) => {
              const code = statuses[p.plotNumber] ?? 'B'
              const isSelected = selected === p.plotNumber
              return (
                <li key={p.plotNumber}>
                  <button
                    type="button"
                    disabled={!allSelectable && code !== 'A'}
                    aria-pressed={isSelected}
                    aria-label={`${p.plotNumber}번 구획, ${p.pyeong}평, ${PLOT_CODE_LABEL[code]}`}
                    onClick={() => onSelect(p.plotNumber)}
                    style={cellStyle(code, isSelected)}
                    className={cn(
                      'flex h-14 w-full flex-col items-center justify-center rounded-md border-2 border-transparent text-foreground outline-none transition-colors',
                      'focus-visible:ring-3 focus-visible:ring-ring/50 disabled:cursor-not-allowed',
                      code === 'A' && 'bg-card hover:bg-brand-50',
                      code !== 'A' && 'text-foreground/70',
                      code !== 'A' && allSelectable && 'hover:border-foreground/40',
                      isSelected &&
                        'border-primary bg-primary text-primary-foreground hover:bg-primary',
                      highlighted.includes(p.plotNumber) &&
                        !isSelected &&
                        'ring-3 ring-soil-600'
                    )}
                  >
                    <span className="text-lg leading-none font-semibold tabular-nums">
                      {p.plotNumber}
                    </span>
                    {SHORT[code] && (
                      <span className="mt-1 text-xs leading-none">
                        {SHORT[code]}
                      </span>
                    )}
                  </button>
                </li>
              )
            })}
          </ul>
        </section>
      ))}
    </div>
  )
}
