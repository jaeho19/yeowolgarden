/**
 * 홈 '역에서 걸어오는 길' 영상의 자막과 약도 자료. 운영자가 정한 자리: 첫 화면 바로 아래(2026-12-24).
 *
 * 영상은 3D 시안(docs/02-design/mockups/2026-12-24-home-prototypes/a-map-src.zip)을 찍은 것이다.
 * 글자는 영상에 굽지 않고 여기서 읽어 영상 아래에 둔다. 길의 모양은 lib/walk-map.ts 에 있다. 영상을 다시 만들면 아래 시각(초)도 함께 맞춘다.
 * 걷는 거리와 시간은 넣지 않는다. 그 안내는 '오시는 길'에만 둔다.
 */
export const WALK_FILM_SECONDS = 59

export const WALK_FILM = {
  /** 넓은 화면 16:9 */
  wide: { video: '/film/walk-2027-wide.mp4', poster: '/film/walk-2027-wide.webp', width: 1280, height: 720 },
  /** 휴대폰 4:5 */
  tall: { video: '/film/walk-2027-tall.mp4', poster: '/film/walk-2027-tall.webp', width: 640, height: 800 },
} as const

export interface WalkCaption {
  /** 보이기 시작하는 시각(초). 다음 자막이 나올 때까지 남는다 */
  from: number
  title: string
  text: string
}

/** 걸어오는 순서. 오시는 길 페이지도 이 순서를 글로 보여 준다 */
export const WALK_STEPS: readonly WalkCaption[] = [
  { from: 0, title: '부천종합운동장역', text: '지하철 7호선과 서해선이 서는 역입니다' },
  { from: 5, title: '5번 출구', text: '나와서 소사로 인도를 따라 곧장 걷습니다' },
  { from: 10.4, title: '소사로', text: '횡단보도 하나를 건너 계속 직진합니다' },
  { from: 20.4, title: '사거리에서 왼쪽', text: '소사로593번길로 들어섭니다' },
  { from: 26.6, title: '소사로593번길', text: '언덕 사이로 난 흙길을 따라 걷습니다' },
  { from: 37.4, title: '농장 어귀', text: '노란 표지판이 보이면 다 왔습니다' },
  { from: 43.8, title: '여월농장', text: '언덕과 숲에 둘러싸인 치유 텃밭입니다' },
]

export const WALK_CAPTIONS: readonly WalkCaption[] = [
  ...WALK_STEPS,
  { from: 50.4, title: '5월', text: '흙을 만지고 모종을 심습니다' },
  { from: 52.8, title: '6월', text: '물을 주고 풀을 뽑으며 돌봅니다' },
  { from: 55.2, title: '7월', text: '기른 상추와 고추를 거둡니다' },
]

/** 그 시각에 보일 자막의 번호 */
export function captionAt(seconds: number): number {
  return Math.max(0, WALK_CAPTIONS.filter((caption) => seconds >= caption.from).length - 1)
}

/** [시각(초), 걸어온 거리의 비율]. 영상 속 걸음과 맞춘 값 */
const PROGRESS: readonly (readonly [number, number])[] = [
  [4.5, 0],
  [6.4, 0.022],
  [8.4, 0.027],
  [9.8, 0.055],
  [16.2, 0.275],
  [18, 0.316],
  [20.6, 0.403],
  [23.2, 0.448],
  [25.4, 0.487],
  [27.2, 0.54],
  [32.8, 0.706],
  [36.6, 0.831],
  [38.4, 0.88],
  [41.6, 0.943],
  [44, 1],
]

/** 그 시각에 길을 얼마나 왔는지 (0 = 5번 출구, 1 = 농장) */
export function walkedAt(seconds: number): number {
  const next = PROGRESS.findIndex(([at]) => at > seconds)
  if (next === 0) return 0
  if (next === -1) return 1
  const [fromAt, from] = PROGRESS[next - 1]
  const [toAt, to] = PROGRESS[next]
  return from + ((to - from) * (seconds - fromAt)) / (toAt - fromAt)
}
