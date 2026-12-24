/** 영상을 저절로 틀지 않을 사람: 움직임을 줄이도록 설정했거나 데이터를 아끼는 중 (브라우저 전용) */
export function prefersStill(): boolean {
  const saveData = (navigator as Navigator & { connection?: { saveData?: boolean } }).connection?.saveData
  return Boolean(saveData) || window.matchMedia('(prefers-reduced-motion: reduce)').matches
}
