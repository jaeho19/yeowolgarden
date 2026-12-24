import { PLOT_CODE_LABEL, type PlotStatusCode } from '@/lib/schemas/application'
import { cn } from '@/lib/utils'

/**
 * 지도와 목록이 함께 쓰는 구획 상태 색.
 * 색만으로 구분하지 않도록 범례와 구획 번호를 같이 보여 준다.
 */
export const PLOT_COLOR: Record<PlotStatusCode, string> = {
  A: '#6fb04a',
  H: '#eebf3f',
  C: '#9c9f99',
  B: '#dedbd3',
}

/** 준비 중 구획의 빗금 선 색 */
export const HATCH_LINE = '#8f8c84'

/** 준비 중 구획의 빗금 (CSS 배경) */
export const HATCH_CSS = `repeating-linear-gradient(45deg, ${HATCH_LINE} 0 2px, ${PLOT_COLOR.B} 2px 7px)`

const ORDER: PlotStatusCode[] = ['A', 'H', 'C', 'B']

export function PlotLegend({ className }: { className?: string }) {
  return (
    <ul
      aria-label="구획 색 안내"
      className={cn(
        'flex flex-wrap gap-x-5 gap-y-2 text-sm text-foreground',
        className
      )}
    >
      {ORDER.map((code) => (
        <li key={code} className="flex items-center gap-2">
          <span
            aria-hidden
            className="inline-block size-4 rounded-[3px] border border-foreground/25"
            style={{ background: code === 'B' ? HATCH_CSS : PLOT_COLOR[code] }}
          />
          {PLOT_CODE_LABEL[code]}
        </li>
      ))}
    </ul>
  )
}
