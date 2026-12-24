/**
 * 카카오톡 안에서 연 화면인지 판별한다.
 *
 * 구글은 앱 안 브라우저의 로그인을 막는다. 카카오톡 안에서 열렸으면
 * 구글 버튼 대신 바깥 브라우저로 여는 버튼을 보여 준다.
 */
export function isKakaoTalkInApp(
  userAgent: string | null | undefined
): boolean {
  return /KAKAOTALK/i.test(userAgent ?? '')
}

/** 카카오톡 안에서 누르면 기본 브라우저로 주소를 여는 링크 */
export function kakaoTalkExternalUrl(url: string): string {
  return `kakaotalk://web/openExternal?url=${encodeURIComponent(url)}`
}
