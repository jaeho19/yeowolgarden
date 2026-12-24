/** 홈 '역에서 걸어오는 길' 영상의 자막·약도 자료 */
import fs from 'node:fs'
import path from 'node:path'

import { describe, expect, it } from 'vitest'

import {
  WALK_CAPTIONS,
  WALK_FILM,
  WALK_FILM_SECONDS,
  WALK_STEPS,
  captionAt,
  walkedAt,
} from '@/lib/walk-film'

describe('자막', () => {
  it('시간 순서대로 나오고, 다음 자막이 나올 때까지 남는다', () => {
    WALK_CAPTIONS.forEach((caption, i) => {
      if (i > 0) expect(caption.from).toBeGreaterThan(WALK_CAPTIONS[i - 1].from)
    })
    expect(WALK_CAPTIONS[0].from).toBe(0)
    expect(captionAt(-1)).toBe(0)
    expect(captionAt(WALK_FILM_SECONDS)).toBe(WALK_CAPTIONS.length - 1)
  })

  it('역에서 시작해 5번 출구, 농장 순서로 나온다', () => {
    expect(WALK_CAPTIONS[captionAt(0)].title).toBe('부천종합운동장역')
    expect(WALK_CAPTIONS[captionAt(7)].title).toBe('5번 출구')
    expect(WALK_CAPTIONS[captionAt(18)].title).toBe('소사로')
    expect(WALK_CAPTIONS[captionAt(45)].title).toBe('여월농장')
  })

  it("오시는 길에 보일 순서는 역에서 농장까지다. 달 이름은 넣지 않는다", () => {
    expect(WALK_STEPS[0].title).toBe('부천종합운동장역')
    expect(WALK_STEPS.at(-1)?.title).toBe('여월농장')
  })

  it("거리와 걷는 시간은 적지 않는다. 그 안내는 '오시는 길'에만 둔다", () => {
    for (const { title, text } of WALK_CAPTIONS) {
      expect(`${title} ${text}`).not.toMatch(/\d\s*(m|km|미터|킬로미터|분)/)
    }
  })
})

describe('약도', () => {
  it('0에서 1까지 뒤로 가지 않는다', () => {
    let last = 0
    for (let seconds = 0; seconds <= WALK_FILM_SECONDS; seconds += 0.25) {
      const walked = walkedAt(seconds)
      expect(walked).toBeGreaterThanOrEqual(last)
      expect(walked).toBeLessThanOrEqual(1)
      last = walked
    }
    expect(walkedAt(0)).toBe(0)
    expect(walkedAt(43.6)).toBeGreaterThan(0.95)
    expect(last).toBe(1)
  })
})

describe('파일', () => {
  it('영상과 첫 장면 그림이 있고, 휴대폰용 영상은 4MB, 넓은 화면용은 7MB를 넘지 않는다', () => {
    const size = (file: string) => fs.statSync(path.join(process.cwd(), 'public', file)).size
    expect(size(WALK_FILM.tall.video)).toBeLessThan(4_000_000)
    expect(size(WALK_FILM.wide.video)).toBeLessThan(7_000_000)
    expect(size(WALK_FILM.tall.poster)).toBeGreaterThan(0)
    expect(size(WALK_FILM.wide.poster)).toBeGreaterThan(0)
  })
})
