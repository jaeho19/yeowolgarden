/**
 * 농장 사진 (2026년 5월 16일, 운영자 제공). 원본은 사진/ 폴더에 있다.
 *
 * 화면에 쓰는 것은 원본을 또렷하게 키우고 그늘을 밝힌 뒤 어수선한 가장자리를 잘라 낸 것이다.
 * 없는 것을 그려 넣거나 있는 것을 지우지 않았다. 정문 사진 두 장은 쓰지 않는다.
 */
export interface FarmPhoto {
  src: string
  alt: string
  width: number
  height: number
}

const photo = (name: string, alt: string, width: number, height: number): FarmPhoto => ({
  src: `/photos/2026-05-${name}.webp`,
  alt,
  width,
  height,
})

export const FARM_PHOTOS = {
  lettuceRows: photo('lettuce-rows', '줄지어 심은 상추와 열무', 1800, 963),
  forestPath: photo('forest-path', '숲을 낀 텃밭 흙길', 1440, 1920),
  wateringCan: photo('watering-can', '파란 물뿌리개가 놓인 텃밭과 채소 이랑', 1260, 1680),
  plot26: photo('plot-26', '당근과 상추가 자라는 26번 구획', 1720, 1200),
  sign26: photo('sign-26', '26번 팻말이 선 구획에서 자라는 상추와 당근', 1120, 1260),
  forestWide: photo('forest-wide', '숲 아래로 구획이 줄지어 선 여월농장 텃밭', 1800, 1337),
  tub: photo('tub', '물통이 놓인 텃밭 어귀와 큰 나무', 1440, 1797),
  fieldMorning: photo('field-morning', '갈아 놓은 밭과 비닐하우스, 뒤로 이어지는 숲', 1800, 1097),
  fieldRows: photo('field-rows', '이랑을 낸 밭과 멀리 보이는 비닐하우스', 1800, 1200),
} as const
