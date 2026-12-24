import type { NextConfig } from 'next'

const nextConfig: NextConfig = {
  // 큰 사진(홈·참여 안내·오시는 길)은 quality 85 로 쓴다. Next 16 기본은 [75] 뿐이라 적어 둔다
  images: {
    qualities: [75, 85],
  },
  // 피클 요약본은 화면을 열 때 파일에서 읽는다. 서버 함수에 함께 싣는다 (lib/pickle-brief.ts)
  outputFileTracingIncludes: {
    '/admin/callbacks': ['./content/pickle-brief.md'],
  },
  // 옛 신청 완료·조회 주소를 저장해 둔 사람을 '내 텃밭'으로 보낸다
  async redirects() {
    return [
      { source: '/apply/success', destination: '/my', permanent: false },
      { source: '/apply/status', destination: '/my', permanent: false },
    ]
  },
}

export default nextConfig
