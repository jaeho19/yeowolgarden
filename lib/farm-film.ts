/**
 * 홈 첫 화면의 '농장 전경' 영상(운영자 요청, 2026-12-24). 숲에 둘러싸인 농장이 4월부터 11월까지 바뀌는 모습이다.
 *
 * 구획과 시설은 신청 지도(data/site)와 같은 자리이고 언덕은 높이 자료를 따른다. 나무, 풀, 흙은 실물을 스캔한 무료 자료(Poly Haven, CC0),
 * 하늘은 실제 하늘 사진이고 Blender 로 그렸다(앞서 Three.js 로 그린 것이 인위적으로 보여 바꿨다. 운영자, 2026-12-24).
 * 작물은 지켜야 할 재배 규칙을 따른다(덩굴 작물, 키 큰 작물, 비닐 멀칭 없음).
 * 영상은 7월 초에서 시작해 11월 30일까지 간 뒤 4월로 이어지고 다시 7월 초로 돌아온다. 끝과 처음이 맞닿는다.
 * 만드는 법은 docs/02-design/mockups/2026-12-24-home-redesign/README.md 에 있다.
 * 영상을 바꾸면 파일 이름도 바꾼다(1년 캐시).
 */
export const FARM_FILM = {
  seconds: 16,
  poster: '/film/farm-2027-natural.webp',
  /** 넓은 화면 */
  large: '/film/farm-2027-natural-1440.mp4',
  /** 휴대폰 */
  small: '/film/farm-2027-natural-960.mp4',
} as const

/** 막대의 처음과 끝. 4 는 4월 1일, 12 는 11월 30일이 끝나는 때 */
export const FILM_FROM = 4
export const FILM_TO = 12

/** 영상이 시작하는 때(7월 초) */
export const FILM_START = 7.05

const SPAN = FILM_TO - FILM_FROM

export const FILM_MONTHS: readonly number[] = Array.from({ length: SPAN }, (_, i) => FILM_FROM + i)

/** 영상 시각(초) → 달. 7.5 는 7월 중순 */
export function monthAt(seconds: number): number {
  return FILM_FROM + ((FILM_START - FILM_FROM + (SPAN * seconds) / FARM_FILM.seconds) % SPAN)
}

/** 달 → 영상 시각(초). 막대의 오른쪽 끝(12)은 11월의 마지막 장면이다 */
export function secondsAt(month: number): number {
  const m = Math.min(Math.max(month, FILM_FROM), FILM_TO - 0.02)
  return (((m - FILM_START + SPAN) % SPAN) / SPAN) * FARM_FILM.seconds
}
