import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { rateLimit } from '@/lib/rate-limit'

const MIN = 60_000
const HOUR = { limit: 5, windowSec: 60 * 60 }

describe('rateLimit', () => {
  let start: number

  beforeEach(() => {
    vi.useFakeTimers()
    // 모듈이 읽힌 때보다 하루 뒤에서 시작한다 (첫 호출에서 정리가 돈다)
    start = Date.now() + 24 * 60 * MIN
    vi.setSystemTime(start)
  })

  afterEach(() => {
    vi.useRealTimers()
  })

  it('창 안에서 정한 횟수까지만 통과시킨다', async () => {
    for (let i = 0; i < 5; i++) expect(await rateLimit('t1', HOUR)).toBe(true)
    expect(await rateLimit('t1', HOUR)).toBe(false)
    expect(await rateLimit('t1-other', HOUR)).toBe(true)
  })

  it('한 시간 창은 몇 분 쉬어도 풀리지 않는다 (메모리 정리가 창 안의 기록을 지우지 않는다)', async () => {
    for (let i = 0; i < 5; i++) await rateLimit('t2', HOUR)

    // 10분 뒤: 다른 키 호출이 메모리 정리를 돌린다
    vi.setSystemTime(start + 10 * MIN)
    await rateLimit('t2-sweep', HOUR)
    expect(await rateLimit('t2', HOUR)).toBe(false)

    // 한 시간이 지나면 다시 받는다
    vi.setSystemTime(start + 61 * MIN)
    expect(await rateLimit('t2', HOUR)).toBe(true)
  })

  it('1분 창은 1분 뒤 풀린다', async () => {
    const minute = { limit: 2, windowSec: 60 }
    await rateLimit('t3', minute)
    await rateLimit('t3', minute)
    expect(await rateLimit('t3', minute)).toBe(false)

    vi.setSystemTime(start + 61_000)
    expect(await rateLimit('t3', minute)).toBe(true)
  })
})
