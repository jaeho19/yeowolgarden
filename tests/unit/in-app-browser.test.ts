import { describe, expect, it } from 'vitest'

import { isKakaoTalkInApp, kakaoTalkExternalUrl } from '@/lib/in-app-browser'

const KAKAO_ANDROID =
  'Mozilla/5.0 (Linux; Android 14; SM-S918N Build/UP1A.231005.007; wv) AppleWebKit/537.36 (KHTML, like Gecko) Version/4.0 Chrome/131.0.6778.135 Mobile Safari/537.36 KAKAOTALK/25.10.2 (INAPP)'
const KAKAO_IOS =
  'Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148 KAKAOTALK 25.10.2'
const CHROME_ANDROID =
  'Mozilla/5.0 (Linux; Android 14; SM-S918N) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Mobile Safari/537.36'
const SAMSUNG_INTERNET =
  'Mozilla/5.0 (Linux; Android 14; SM-S918N) AppleWebKit/537.36 (KHTML, like Gecko) SamsungBrowser/27.0 Chrome/125.0.0.0 Mobile Safari/537.36'
const SAFARI_IOS =
  'Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.1 Mobile/15E148 Safari/604.1'

describe('isKakaoTalkInApp', () => {
  it('카카오톡 안의 브라우저를 알아본다', () => {
    expect(isKakaoTalkInApp(KAKAO_ANDROID)).toBe(true)
    expect(isKakaoTalkInApp(KAKAO_IOS)).toBe(true)
  })

  it('일반 브라우저와 빈 값은 아니다', () => {
    expect(isKakaoTalkInApp(CHROME_ANDROID)).toBe(false)
    expect(isKakaoTalkInApp(SAMSUNG_INTERNET)).toBe(false)
    expect(isKakaoTalkInApp(SAFARI_IOS)).toBe(false)
    expect(isKakaoTalkInApp(null)).toBe(false)
    expect(isKakaoTalkInApp(undefined)).toBe(false)
    expect(isKakaoTalkInApp('')).toBe(false)
  })
})

describe('kakaoTalkExternalUrl', () => {
  it('주소를 바깥 브라우저로 여는 카카오톡 링크로 바꾼다', () => {
    expect(
      kakaoTalkExternalUrl('https://yeowolfarm.netlify.app/login?next=/apply/27')
    ).toBe(
      'kakaotalk://web/openExternal?url=https%3A%2F%2Fyeowolfarm.netlify.app%2Flogin%3Fnext%3D%2Fapply%2F27'
    )
  })
})
