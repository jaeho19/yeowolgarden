import type { Ref } from 'react'

import {
  BUILDINGS,
  FIELDS,
  HILLS,
  ROADS,
  WALK_MAP,
  WALK_PATH,
  WALK_START,
} from '@/lib/walk-map'

const HILL_FILL = [
  'fill-[oklch(0.935_0.032_128)]',
  'fill-[oklch(0.9_0.046_129)]',
  'fill-[oklch(0.865_0.058_130)]',
]

/** 언덕이 숲이라는 것을 알리는 나무 표시 [x, y] */
const TREES = [
  [150, 300], [205, 395], [140, 520], [225, 610], [150, 690], [240, 790], [330, 850], [150, 850], [250, 950],
  [430, 220], [520, 300], [560, 170], [640, 260], [600, 390],
  [900, 800], [890, 930], [800, 930],
] as const

/** 걷는 방향을 알리는 화살표 [x, y, 각도] */
const ARROWS = [
  [711, 824, -81],
  [750, 634, -73],
  [650, 516, -180],
  [450, 413, -134],
  [342, 298, -118],
] as const

/** 원미로를 건너는 횡단보도의 줄. 도로 안쪽만 보인다 */
const CROSSWALK = [-36, -24, -12, 0, 12, 24]

const LEGEND = [
  { label: '걷는 길', swatch: 'h-1.5 w-6 rounded-full bg-brand-700' },
  { label: '도로', swatch: 'h-3 w-6 rounded-sm border border-[oklch(0.64_0.005_110)] bg-[oklch(0.81_0.004_110)]' },
  { label: '언덕과 숲', swatch: 'size-4 rounded-sm bg-[oklch(0.865_0.058_130)]' },
  { label: '건물', swatch: 'size-4 rounded-sm border border-[oklch(0.76_0.02_80)] bg-[oklch(0.88_0.014_80)]' },
  { label: '농장의 밭', swatch: 'size-4 rounded-sm bg-soil-300' },
] as const

interface WalkMapProps {
  /** 걸어온 만큼 진하게 그릴 선과 지금 있는 자리. 홈 영상이 움직인다. 없으면 길 전체를 진하게 그린다 */
  walkedRef?: Ref<SVGPathElement>
  meRef?: Ref<SVGCircleElement>
  className?: string
}

/** 부천종합운동장역 5번 출구에서 여월농장까지의 약도. 홈과 오시는 길이 함께 쓴다 */
export function WalkMap({ walkedRef, meRef, className }: WalkMapProps) {
  return (
    <figure className={className}>
      <svg
        viewBox={`${WALK_MAP.x} ${WALK_MAP.y} ${WALK_MAP.width} ${WALK_MAP.height}`}
        role="img"
        aria-label="부천종합운동장역 5번 출구에서 소사로를 따라 걷다가 사거리에서 왼쪽 소사로593번길로 들어서 여월농장까지 가는 약도"
        className="block h-auto w-full rounded-xl bg-[oklch(0.982_0.007_100)]"
        fill="none"
        strokeLinecap="round"
        strokeLinejoin="round"
      >
        {HILLS.map((d, i) => (
          <path key={HILL_FILL[i]} d={d} className={HILL_FILL[i]} />
        ))}
        <g className="fill-brand-300">
          {TREES.map(([x, y]) => (
            <path key={`${x}-${y}`} d={`M${x} ${y - 26}l15 25h-11v9h-8v-9h-11Z`} />
          ))}
        </g>
        <path
          d={BUILDINGS}
          className="fill-[oklch(0.88_0.014_80)] stroke-[oklch(0.76_0.02_80)]"
          strokeWidth={2}
        />
        <path
          d={ROADS}
          className="fill-[oklch(0.81_0.004_110)] stroke-[oklch(0.64_0.005_110)]"
          strokeWidth={3}
        />
        <path d={FIELDS} className="fill-soil-300 stroke-soil-600" strokeWidth={2} />
        <clipPath id="walk-map-roads">
          <path d={ROADS} />
        </clipPath>
        <g clipPath="url(#walk-map-roads)" className="stroke-background" strokeWidth={6} strokeLinecap="butt">
          {CROSSWALK.map((y) => (
            <path key={y} d={`M676 ${718 + y}L722 ${726 + y}`} />
          ))}
        </g>

        <path d={WALK_PATH} className="stroke-background" strokeWidth={27} />
        {walkedRef && <path d={WALK_PATH} className="stroke-brand-300" strokeWidth={16} />}
        <path
          ref={walkedRef}
          d={WALK_PATH}
          className="stroke-brand-700"
          strokeWidth={16}
          strokeDasharray={walkedRef ? '0 3000' : undefined}
        />
        <g className="stroke-background" strokeWidth={4.5}>
          {ARROWS.map(([x, y, angle]) => (
            <path key={`${x}-${y}`} d="M-3 -5L3 0L-3 5" transform={`translate(${x} ${y}) rotate(${angle})`} />
          ))}
        </g>

        {/* 역. 두 노선의 표시는 실제 노선 색이다 */}
        <g>
          <rect x={478} y={1062} width={452} height={64} rx={32} className="fill-foreground" />
          <circle cx={511} cy={1094} r={22} fill="#747f00" />
          <rect x={540} y={1072} width={74} height={44} rx={22} fill="#5d8a12" />
          <g className="fill-background font-bold" textAnchor="middle">
            <text x={511} y={1106} fontSize={34}>
              7
            </text>
            <text x={577} y={1105} fontSize={31}>
              서해
            </text>
            <text x={768} y={1108} fontSize={39}>
              부천종합운동장역
            </text>
          </g>
        </g>

        {/* 5번 출구 */}
        <rect x={476} y={976} width={176} height={60} rx={12} className="fill-background stroke-foreground" strokeWidth={3} />
        <circle cx={WALK_START.x} cy={WALK_START.y} r={27} fill="#ffd400" className="stroke-foreground" strokeWidth={4} />
        <g className="fill-foreground font-bold" textAnchor="middle">
          <text x={564} y={1020} fontSize={40}>
            5번 출구
          </text>
          <text x={WALK_START.x} y={WALK_START.y + 13} fontSize={36}>
            5
          </text>
        </g>

        {/* 농장 */}
        <path d="M352 142L372 126V158Z" className="fill-brand-700" />
        <rect x={370} y={100} width={250} height={84} rx={14} className="fill-brand-700" />
        <text x={495} y={161} fontSize={54} textAnchor="middle" className="fill-background font-heading font-bold">
          여월농장
        </text>

        <g
          className="fill-foreground stroke-[oklch(0.982_0.007_100)] font-semibold [paint-order:stroke]"
          fontSize={40}
          strokeWidth={9}
        >
          <text x={738} y={614} textAnchor="end" className="font-bold">
            사거리에서 왼쪽
          </text>
          <text x={458} y={482} textAnchor="end">
            소사로593번길
          </text>
          <text x={672} y={682} textAnchor="end" fontSize={38}>
            횡단보도
          </text>
          <text x={762} y={860}>
            소사로
          </text>
          <text x={372} y={1126} textAnchor="middle" transform="rotate(-13 372 1126)" fontSize={38}>
            길주로
          </text>
          <g className="fill-muted-foreground" fontSize={38}>
            <text x={895} y={704} textAnchor="middle">
              아파트
            </text>
            <text x={862} y={128} textAnchor="end">
              오정경찰서
            </text>
          </g>
        </g>

        {meRef && (
          <circle
            ref={meRef}
            cx={WALK_START.x}
            cy={WALK_START.y}
            r={19}
            className="fill-background stroke-brand-700"
            strokeWidth={11}
          />
        )}
      </svg>
      <figcaption className="mt-3">
        <ul className="flex flex-wrap gap-x-5 gap-y-1.5 text-sm text-foreground">
          {LEGEND.map((item) => (
            <li key={item.label} className="flex items-center gap-2">
              <span aria-hidden className={item.swatch} />
              {item.label}
            </li>
          ))}
        </ul>
        <span className="mt-2 block text-xs text-muted-foreground">지도 자료 © OpenStreetMap 기여자</span>
      </figcaption>
    </figure>
  )
}
