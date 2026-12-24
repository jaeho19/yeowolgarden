'use client'

import Link from 'next/link'
import { usePathname } from 'next/navigation'
import { useState } from 'react'
import { Menu } from 'lucide-react'
import {
  Sheet,
  SheetContent,
  SheetTitle,
  SheetTrigger,
} from '@/components/ui/sheet'
import { LinkButton } from '@/components/public/LinkButton'
import { cn } from '@/lib/utils'

/**
 * 상단 메뉴. 오른쪽에 '내 텃밭'과 '자리 고르기'(설계 10.1).
 * 메뉴 일곱 개와 버튼 둘이 한 줄에 들어가도록 넓은 화면(lg)부터 펼치고, 그보다 좁으면 메뉴 버튼으로 연다.
 */
const NAV_LINKS = [
  { href: '/', label: '홈' },
  { href: '/plots', label: '참여 안내' },
  { href: '/access', label: '오시는 길' },
  { href: '/about', label: '농원 소개' },
  { href: '/gallery', label: '갤러리' },
  { href: '/faq', label: 'FAQ' },
  { href: '/notice', label: '공지' },
] as const

export function Header() {
  const pathname = usePathname()
  const [open, setOpen] = useState(false)

  return (
    <header className="sticky top-0 z-40 w-full border-b border-border bg-background print:hidden">
      <div className="mx-auto flex h-16 max-w-7xl items-center justify-between px-4 sm:px-6 lg:px-8">
        {/* Wordmark */}
        <Link
          href="/"
          className="inline-flex h-11 items-center font-heading text-xl font-bold tracking-tight text-foreground"
          aria-label="여월농장 홈"
        >
          여월농장
        </Link>

        {/* Desktop nav */}
        <nav
          className="hidden lg:flex items-center gap-1"
          aria-label="주 메뉴"
        >
          {NAV_LINKS.map((link) => {
            const active =
              link.href === '/'
                ? pathname === '/'
                : pathname.startsWith(link.href)
            return (
              <Link
                key={link.href}
                href={link.href}
                aria-current={active ? 'page' : undefined}
                className={cn(
                  'inline-flex h-11 items-center px-3 text-sm transition-colors',
                  active
                    ? 'font-bold text-brand-700'
                    : 'font-medium text-muted-foreground hover:text-foreground'
                )}
              >
                {link.label}
              </Link>
            )
          })}
        </nav>

        {/* 내 텃밭 + 자리 고르기 (desktop) */}
        <div className="hidden lg:flex items-center gap-2">
          <LinkButton href="/my" variant="outline" size="sm">
            내 텃밭
          </LinkButton>
          <LinkButton href="/apply" size="sm">
            자리 고르기
          </LinkButton>
        </div>

        {/* Mobile menu */}
        <div className="lg:hidden">
          <Sheet open={open} onOpenChange={setOpen}>
            <SheetTrigger
              className="inline-flex h-11 w-11 items-center justify-center rounded-md text-foreground transition-colors hover:bg-accent"
              aria-label="메뉴 열기"
            >
              <Menu className="h-5 w-5" />
            </SheetTrigger>
            <SheetContent side="right" className="w-72">
              <SheetTitle className="px-6 pt-6 pb-2 text-lg">메뉴</SheetTitle>
              <nav
                className="flex flex-col gap-1 px-3 pb-6"
                aria-label="모바일 메뉴"
              >
                {NAV_LINKS.map((link) => {
                  const active =
                    link.href === '/'
                      ? pathname === '/'
                      : pathname.startsWith(link.href)
                  return (
                    <Link
                      key={link.href}
                      href={link.href}
                      onClick={() => setOpen(false)}
                      className={cn(
                        'px-3 py-2.5 text-base font-medium rounded-md transition-colors',
                        active
                          ? 'text-brand-700 bg-brand-50'
                          : 'text-foreground hover:bg-accent'
                      )}
                    >
                      {link.label}
                    </Link>
                  )
                })}
                <div className="mt-4 flex flex-col gap-2 px-3">
                  <LinkButton
                    href="/apply"
                    onClick={() => setOpen(false)}
                    className="w-full"
                    size="lg"
                  >
                    자리 고르기
                  </LinkButton>
                  <LinkButton
                    href="/my"
                    onClick={() => setOpen(false)}
                    variant="outline"
                    className="w-full"
                    size="lg"
                  >
                    내 텃밭
                  </LinkButton>
                </div>
              </nav>
            </SheetContent>
          </Sheet>
        </div>
      </div>
    </header>
  )
}
