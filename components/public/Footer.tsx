import Link from 'next/link'

import { CORPS, corpLine } from '@/lib/corps'

/**
 * 하단. 두 법인(이름·대표자명·사업자등록번호, lib/corps.ts)과 주소, 바로가기.
 * 문의 전화번호는 두지 않는다. 문의는 '전화 상담 요청'으로 받는다(설계 10.1).
 */
const SHORTCUTS = [
  { href: '/plots', label: '참여 안내' },
  { href: '/apply', label: '자리 고르기' },
  { href: '/my', label: '내 텃밭' },
  { href: '/access', label: '오시는 길' },
  { href: '/faq', label: '자주 묻는 질문' },
  { href: '/notice', label: '공지사항' },
  { href: '/contact', label: '전화 상담 요청' },
] as const

const POLICIES = [
  { href: '/terms', label: '이용약관' },
  { href: '/privacy', label: '개인정보 처리방침' },
] as const

/** 손가락으로 누르기 쉽게 한 줄을 44px 로 둔다 */
const LINK =
  'inline-flex min-h-11 items-center text-muted-foreground transition-colors hover:text-foreground'

export function Footer() {
  const farmAddress =
    process.env.NEXT_PUBLIC_FARM_ADDRESS ?? '경기도 부천시 오정구 여월동 112'

  return (
    <footer className="mt-auto border-t border-border bg-muted/30 print:hidden">
      <div className="mx-auto max-w-7xl px-4 py-10 sm:px-6 lg:px-8">
        <div className="grid grid-cols-1 gap-8 md:grid-cols-[5fr_4fr_2fr] lg:grid-cols-[6fr_4fr_2fr]">
          {/* 농원 정보 */}
          <div>
            <div className="mb-3 font-heading text-lg font-bold tracking-tight text-foreground">
              여월농장
            </div>
            <ul className="space-y-1 text-sm leading-relaxed text-muted-foreground">
              {Object.values(CORPS).map((corp) => (
                <li key={corp.key}>{corpLine(corp)}</li>
              ))}
              <li>{`주소: ${farmAddress}`}</li>
            </ul>
          </div>

          {/* 사이트 메뉴 */}
          <nav aria-label="바로가기">
            <h3 className="mb-3 text-sm font-semibold">바로가기</h3>
            <ul className="grid grid-cols-2 gap-x-6 text-sm">
              {SHORTCUTS.map((link) => (
                <li key={link.href}>
                  <Link href={link.href} className={LINK}>
                    {link.label}
                  </Link>
                </li>
              ))}
            </ul>
          </nav>

          {/* 약관 */}
          <nav aria-label="정책">
            <h3 className="mb-3 text-sm font-semibold">정책</h3>
            <ul className="text-sm">
              {POLICIES.map((link) => (
                <li key={link.href}>
                  <Link href={link.href} className={LINK}>
                    {link.label}
                  </Link>
                </li>
              ))}
            </ul>
          </nav>
        </div>

        <div className="mt-10 border-t border-border pt-6 text-xs text-muted-foreground">
          © 여월농장
        </div>
      </div>
    </footer>
  )
}
