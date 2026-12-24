import type { Metadata, Viewport } from 'next'
import { Gowun_Batang } from 'next/font/google'
import './globals.css'

// 표제용 한국어 본명조 — next/font가 자동 self-host + font-display swap.
// 한글은 조각 98개로 나뉘어 있다. preload 를 켜면 모두 미리 받아 첫 그림이 늦어지므로,
// 끄고 화면에 나온 글자의 조각만 받게 둔다.
const gowunBatang = Gowun_Batang({
  weight: ['400', '700'],
  subsets: ['latin'],
  variable: '--font-gowun-batang',
  display: 'swap',
  preload: false,
})

const SITE_URL = process.env.NEXT_PUBLIC_SITE_URL ?? 'https://yeowolfarm.netlify.app'

export const metadata: Metadata = {
  metadataBase: new URL(SITE_URL),
  title: {
    default: '여월농장 — 부천 치유 텃밭',
    template: '%s | 여월농장',
  },
  description:
    '농사를 통한 치유를 목적으로 하는 부천 여월동의 텃밭. 로터리 작업, 농업용수, 퇴비와 농기구, 씨앗을 지원합니다.',
  keywords: [
    '여월농장',
    '여월 체험농원',
    '부천 치유 텃밭',
    '도시농업 체험',
    '오정구 여월동',
    '서울 근교 텃밭',
    '치유농업',
  ],
  authors: [{ name: '여월농장' }],
  openGraph: {
    type: 'website',
    locale: 'ko_KR',
    url: SITE_URL,
    siteName: '여월농장',
    title: '여월농장 — 부천 치유 텃밭',
    description:
      '농사를 통한 치유를 목적으로 하는 부천 여월동의 텃밭. 로터리 작업, 농업용수, 퇴비와 농기구, 씨앗을 지원합니다.',
  },
  robots: {
    index: true,
    follow: true,
  },
}

export const viewport: Viewport = {
  // leaf-700 (oklch(0.38 0.085 132))
  themeColor: '#314b17',
  width: 'device-width',
  initialScale: 1,
}

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode
}>) {
  return (
    <html lang="ko" className={`h-full antialiased ${gowunBatang.variable}`}>
      <body className="min-h-full flex flex-col">{children}</body>
    </html>
  )
}
