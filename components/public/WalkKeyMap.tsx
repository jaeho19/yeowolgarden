import type { Ref } from 'react'

import { cn } from '@/lib/utils'
import { FIELDS, HILLS, ROADS, WALK_PATH, WALK_START } from '@/lib/walk-map'

/** 역에서 농장까지만 잘라 낸 범위. 1이 1m 이고 위가 북쪽이다 (lib/walk-map.ts) */
const VIEW = '196 34 640 1150'

interface WalkKeyMapProps {
  /** 걸어온 만큼 진해지는 길 */
  walkedRef: Ref<SVGPathElement>
  /** 지금 있는 자리와 바라보는 쪽 */
  meRef: Ref<SVGGElement>
  className?: string
}

/**
 * 영상 오른쪽 위의 키맵(운영자, 2026-12-24). 지금 보는 장면이 길의 어디쯤이고 어느 쪽을 보고 있는지 알린다.
 * 길 이름과 자료 출처는 옆의 약도(WalkMap)에 있어서 여기에는 역과 농장만 적는다.
 */
export function WalkKeyMap({ walkedRef, meRef, className }: WalkKeyMapProps) {
  return (
    <div
      aria-hidden
      data-testid="walk-key-map"
      className={cn(
        'pointer-events-none overflow-hidden rounded-lg border-2 border-background bg-[oklch(0.982_0.007_100)]',
        className
      )}
    >
      <svg viewBox={VIEW} className="block h-auto w-full" fill="none" strokeLinecap="round" strokeLinejoin="round">
        <path d={HILLS[0]} className="fill-[oklch(0.925_0.036_128)]" />
        <path d={HILLS[1]} className="fill-[oklch(0.87_0.056_130)]" />
        <path d={ROADS} className="fill-[oklch(0.8_0.004_110)] stroke-[oklch(0.8_0.004_110)]" strokeWidth={8} />
        <path d={FIELDS} className="fill-soil-300 stroke-soil-300" strokeWidth={14} />
        <path d={WALK_PATH} className="stroke-background" strokeWidth={38} />
        <path d={WALK_PATH} className="stroke-brand-300" strokeWidth={24} />
        <path
          ref={walkedRef}
          d={WALK_PATH}
          className="stroke-brand-700"
          strokeWidth={24}
          strokeDasharray="0 3000"
        />
        <rect x={596} y={1070} width={198} height={40} rx={20} transform="rotate(-11 695 1090)" className="fill-brand-900" />

        <g
          className="fill-foreground stroke-[oklch(0.982_0.007_100)] font-bold [paint-order:stroke]"
          fontSize={88}
          strokeWidth={20}
        >
          <text x={372} y={152}>
            여월농장
          </text>
          <text x={572} y={1098} textAnchor="end">
            5번 출구
          </text>
        </g>

        <g ref={meRef} transform={`translate(${WALK_START.x} ${WALK_START.y}) rotate(-90)`}>
          <path d="M0 0L142 -82A164 164 0 0 1 142 82Z" className="fill-brand-700" fillOpacity={0.32} />
          <circle r={34} className="fill-brand-700 stroke-background" strokeWidth={14} />
        </g>
      </svg>
    </div>
  )
}
