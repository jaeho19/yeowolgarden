/**
 * 어드민 라우트 보호.
 *
 * 보호 대상: /admin/* (/admin/login 제외), /api/admin/* (/api/admin/auth/* 제외)
 * 어드민 세션(role === 'admin')이 아니면 화면은 /admin/login 으로 보내고 API는 401을 준다.
 * 회원 세션은 쿠키가 달라 여기서 읽히지 않고, 읽히더라도 역할에서 걸린다.
 *
 * /api/admin/auth/* 는 matcher에서 뺀다. 여기서 감싸면 Auth.js가 CSRF 쿠키를
 * 한 번 더 만들어 /api/admin/auth/csrf 응답에 쿠키가 두 개 실린다.
 */
import { NextResponse } from 'next/server'

import { auth } from '@/lib/auth'
import { isAdminSession } from '@/lib/session-role'

export default auth((req) => {
  const { pathname, search } = req.nextUrl

  if (pathname === '/admin/login') return NextResponse.next()
  if (isAdminSession(req.auth)) return NextResponse.next()

  if (pathname.startsWith('/api/')) {
    return NextResponse.json(
      { error: { code: 'UNAUTHORIZED', message: '로그인이 필요합니다.' } },
      { status: 401 }
    )
  }

  const url = req.nextUrl.clone()
  url.pathname = '/admin/login'
  url.search = `?callbackUrl=${encodeURIComponent(pathname + search)}`
  return NextResponse.redirect(url)
})

export const config = {
  matcher: ['/admin/:path*', '/api/admin', '/api/admin/((?!auth/).*)'],
}
