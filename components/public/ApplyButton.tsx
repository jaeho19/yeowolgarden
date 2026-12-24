import { LinkButton } from '@/components/public/LinkButton'

/** 본문의 '자리 고르기 →'. 휴대폰에서는 화면 아래에 같은 버튼이 늘 있어서(MobileBottomCTA) 숨긴다 */
export function ApplyButton() {
  return (
    <LinkButton href="/apply" size="lg" className="hidden md:inline-flex">
      자리 고르기 →
    </LinkButton>
  )
}
