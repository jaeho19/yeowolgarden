'use client'

import { usePathname } from 'next/navigation'
import { LinkButton } from '@/components/public/LinkButton'

/**
 * 모바일에서 화면 하단에 고정되는 '내 텃밭'과 '자리 고르기' 버튼.
 * 휴대폰에서는 본문의 '자리 고르기 →'를 숨기고(ApplyButton) 이 버튼 하나만 둔다.
 * 신청 흐름(/apply, /login, /my), 전화 상담 요청(/contact), /admin 경로에서는 표시하지 않음.
 * (/contact 에서는 폼의 보내기 버튼을 가린다)
 */
export function MobileBottomCTA() {
  const pathname = usePathname()

  const hidden = ['/apply', '/login', '/my', '/contact', '/admin'].some(
    (prefix) => pathname === prefix || pathname.startsWith(`${prefix}/`)
  )

  if (hidden) return null

  return (
    <nav
      aria-label="화면 아래 바로가기"
      className="fixed inset-x-0 bottom-0 z-30 grid grid-cols-[2fr_3fr] gap-2.5 border-t border-border bg-background px-4 py-3 pb-[calc(env(safe-area-inset-bottom)+0.75rem)] sm:px-6 md:hidden print:hidden"
    >
      <LinkButton href="/my" variant="outline" size="lg" className="px-2">
        내 텃밭
      </LinkButton>
      <LinkButton href="/apply" size="lg" className="px-2">
        자리 고르기
      </LinkButton>
    </nav>
  )
}
