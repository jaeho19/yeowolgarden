/**
 * 구획 크기와 체험비. 화면과 서버가 이 값만 쓴다.
 * 구획마다의 크기는 도형 파일(data/site/)에 있고 lib/site-data.ts 가 읽는다.
 *
 * 3평 10만 원, 5평 15만 원 (운영자 2026-12-08, 가이드라인 3장)
 */
export const PLOT_SIZES = [3, 5] as const
export type PlotPyeong = (typeof PLOT_SIZES)[number]

export const PRICE_BY_PYEONG: Record<PlotPyeong, number> = {
  3: 100_000,
  5: 150_000,
}

export function isPlotPyeong(value: unknown): value is PlotPyeong {
  return PLOT_SIZES.includes(value as PlotPyeong)
}

export function priceOf(pyeong: PlotPyeong): number {
  return PRICE_BY_PYEONG[pyeong]
}

export function formatKrw(amount: number): string {
  return `${amount.toLocaleString('ko-KR')}원`
}

/** 100000 → '10만 원' (안내 문장용) */
export function formatManwon(amount: number): string {
  return `${(amount / 10_000).toLocaleString('ko-KR')}만 원`
}

/** '3평 100,000원 · 5평 150,000원' */
export const PRICE_SUMMARY = PLOT_SIZES.map(
  (pyeong) => `${pyeong}평 ${formatKrw(PRICE_BY_PYEONG[pyeong])}`
).join(' · ')

/** '3평은 10만 원, 5평은 15만 원' (가이드라인 3장의 문장) */
export const PRICE_SENTENCE = PLOT_SIZES.map(
  (pyeong) => `${pyeong}평은 ${formatManwon(PRICE_BY_PYEONG[pyeong])}`
).join(', ')
