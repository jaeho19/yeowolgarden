/**
 * 개인정보 처리방침 시행일 (lib/privacy-policy.ts)
 *
 * 시행일은 배포하는 날로 넣는다(운영자, 2026-12-08). 넣지 않았거나 틀리면
 * Netlify 실제 배포가 빌드 전에 멈춘다(scripts/deploy-check.ts).
 */
import { describe, expect, it } from 'vitest'

import {
  PRIVACY_EFFECTIVE_DATE,
  privacyEffectiveLabel,
  privacyEffectiveProblem,
} from '@/lib/privacy-policy'

/** 한국 시각으로 2027-01-20 오전 9시 */
const NOW = new Date('2027-01-20T09:00:00+09:00')

describe('처리방침 시행일', () => {
  it('화면에는 "2027년 1월 20일"처럼 나온다', () => {
    expect(privacyEffectiveLabel('2027-01-20')).toBe('2027년 1월 20일')
  })

  it('넣지 않았으면 화면에 시행일 줄이 없다', () => {
    expect(privacyEffectiveLabel(null)).toBeNull()
  })

  it('배포하는 날이나 그 전 날짜는 통과한다', () => {
    expect(privacyEffectiveProblem('2027-01-20', NOW)).toBeNull()
    expect(privacyEffectiveProblem('2027-01-05', NOW)).toBeNull()
  })

  it('한국 날짜로 판정한다 (UTC로는 아직 전날이어도 한국 날짜가 같으면 통과)', () => {
    // 한국 1월 20일 오전 1시 = UTC 1월 19일 16시
    expect(privacyEffectiveProblem('2027-01-20', new Date('2027-01-19T16:00:00Z'))).toBeNull()
  })

  it('넣지 않았으면 멈춘다', () => {
    expect(privacyEffectiveProblem(null, NOW)).toMatch(/PRIVACY_EFFECTIVE_DATE/)
  })

  it('형식이 틀리거나 없는 날짜면 멈춘다', () => {
    expect(privacyEffectiveProblem('2027-1-20', NOW)).toMatch(/YYYY-MM-DD/)
    expect(privacyEffectiveProblem('2027-02-30', NOW)).toMatch(/YYYY-MM-DD/)
  })

  it('배포하는 날보다 뒤의 날짜면 멈춘다 (잘못 넣은 것)', () => {
    expect(privacyEffectiveProblem('2027-01-21', NOW)).toMatch(/뒤/)
  })

  it('지금 넣어 둔 값은 비었거나 맞는 형식이다', () => {
    if (PRIVACY_EFFECTIVE_DATE !== null) {
      expect(privacyEffectiveLabel(PRIVACY_EFFECTIVE_DATE)).not.toBeNull()
    }
  })
})
