import { describe, expect, it } from 'vitest'

import { CORP_KEYS, CORPS, corpLine, corpOfParcel, PRIVACY_OFFICER } from '@/lib/corps'

describe('corps', () => {
  it('112 계열 지번은 호정, 111 계열 지번은 KJ팜이다', () => {
    expect(corpOfParcel('112')).toBe('HOJEONG')
    expect(corpOfParcel('112-1')).toBe('HOJEONG')
    expect(corpOfParcel('112-2')).toBe('HOJEONG')
    expect(corpOfParcel('111')).toBe('KJFARM')
    expect(corpOfParcel('111-1')).toBe('KJFARM')
    expect(corpOfParcel('111-2')).toBe('KJFARM')
  })

  it('모르는 지번은 오류를 낸다', () => {
    expect(() => corpOfParcel('113')).toThrow('113')
  })

  it('한 지번이 두 법인에 속하지 않는다', () => {
    const all = CORP_KEYS.flatMap((k) => CORPS[k].parcels)
    expect(new Set(all).size).toBe(all.length)
    expect(all).toHaveLength(6)
  })

  it('두 법인 모두 대표자명과 사업자등록번호(000-00-00000)가 있다', () => {
    for (const k of CORP_KEYS) {
      expect(CORPS[k].ceo).toMatch(/^\S{2,}$/)
      expect(CORPS[k].bizNo).toMatch(/^\d{3}-\d{2}-\d{5}$/)
    }
    expect(CORPS.HOJEONG.bizNo).not.toBe(CORPS.KJFARM.bizNo)
  })

  it('사업자 정보 한 줄에 이름·대표·사업자등록번호가 들어간다', () => {
    const line = corpLine(CORPS.HOJEONG)
    expect(line).toContain(CORPS.HOJEONG.name)
    expect(line).toContain(`대표 ${CORPS.HOJEONG.ceo}`)
    expect(line).toContain(`사업자등록번호 ${CORPS.HOJEONG.bizNo}`)
  })

  it('개인정보 보호책임자는 호정 대표다 (두 법인 공통)', () => {
    expect(PRIVACY_OFFICER?.name).toBe(CORPS.HOJEONG.ceo)
    expect(PRIVACY_OFFICER?.title).toContain(CORPS.HOJEONG.name)
  })

  it('두 법인의 계좌가 서로 다르다', () => {
    expect(CORPS.HOJEONG.account).not.toBe(CORPS.KJFARM.account)
    for (const k of CORP_KEYS) {
      expect(CORPS[k].account).toMatch(/^\d{3}-\d{4}-\d{4}-\d{2}$/)
    }
  })
})
