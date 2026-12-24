import { redirect } from 'next/navigation'

import { AdminMobileNav } from '@/components/admin/AdminMobileNav'
import { AdminSidebar } from '@/components/admin/AdminSidebar'
import { auth } from '@/lib/auth'
import { isAdminSession } from '@/lib/session-role'

/**
 * /admin/* 공통 레이아웃 (로그인 화면 제외).
 * proxy.ts가 먼저 막지만, 여기서도 어드민 세션인지 한 번 더 확인한다.
 */
export default async function AdminLayout({
  children,
}: {
  children: React.ReactNode
}) {
  const session = await auth()
  if (!isAdminSession(session)) redirect('/admin/login')

  return (
    <div className="flex min-h-screen flex-col bg-background md:flex-row">
      <AdminMobileNav />
      <AdminSidebar />
      <div className="flex-1 overflow-x-auto">{children}</div>
    </div>
  )
}
