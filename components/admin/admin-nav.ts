/**
 * 어드민 메뉴. 사이드바(PC)와 서랍 메뉴(휴대폰)가 함께 쓴다.
 */
import {
  Banknote,
  ClipboardList,
  LayoutDashboard,
  Map as MapIcon,
  Megaphone,
  Phone,
  Settings,
  type LucideIcon,
} from 'lucide-react'

export const ADMIN_NAV: ReadonlyArray<{
  href: string
  label: string
  Icon: LucideIcon
}> = [
  { href: '/admin', label: '대시보드', Icon: LayoutDashboard },
  { href: '/admin/applications', label: '신청 관리', Icon: ClipboardList },
  { href: '/admin/plots', label: '구획 현황', Icon: MapIcon },
  { href: '/admin/bank', label: '입금 대조', Icon: Banknote },
  { href: '/admin/callbacks', label: '전화 요청', Icon: Phone },
  { href: '/admin/announcements', label: '공지 관리', Icon: Megaphone },
  { href: '/admin/settings', label: '설정', Icon: Settings },
]
