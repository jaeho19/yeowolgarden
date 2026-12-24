/** 홈 첫 화면 '농장 전경' 영상의 시각과 달, 화면에 쓰는 사진 파일 */
import fs from 'node:fs'
import path from 'node:path'

import { describe, expect, it } from 'vitest'

import { FARM_FILM, FILM_MONTHS, FILM_START, FILM_TO, monthAt, secondsAt } from '@/lib/farm-film'
import { FARM_PHOTOS } from '@/lib/photos'

const size = (file: string) => fs.statSync(path.join(process.cwd(), 'public', file)).size

describe('영상 시각과 달', () => {
  it('7월 초에 시작해 11월 30일까지 간 뒤 4월로 이어지고, 끝나면 처음 달로 돌아온다', () => {
    expect(monthAt(0)).toBeCloseTo(FILM_START)
    expect(Math.floor(monthAt(9.8))).toBe(11)
    expect(Math.floor(monthAt(10))).toBe(4)
    expect(monthAt(FARM_FILM.seconds)).toBeCloseTo(FILM_START)
  })

  it('막대에서 고른 달의 장면으로 간다', () => {
    for (const month of FILM_MONTHS) {
      expect(monthAt(secondsAt(month + 0.5))).toBeCloseTo(month + 0.5)
    }
  })

  it('막대의 오른쪽 끝은 4월이 아니라 11월의 마지막 장면이다', () => {
    expect(Math.floor(monthAt(secondsAt(FILM_TO)))).toBe(11)
  })
})

describe('파일', () => {
  it('첫 화면 영상은 넓은 화면용 5MB, 휴대폰용 2.5MB를 넘지 않는다', () => {
    expect(size(FARM_FILM.large)).toBeLessThan(5_000_000)
    expect(size(FARM_FILM.small)).toBeLessThan(2_500_000)
    expect(size(FARM_FILM.poster)).toBeGreaterThan(0)
  })

  it('화면에 쓰는 농장 사진이 모두 있다', () => {
    for (const photo of Object.values(FARM_PHOTOS)) expect(size(photo.src)).toBeGreaterThan(0)
  })
})
