import { AnnouncementBanner } from '@/components/public/AnnouncementBanner'
import { FarmPurpose } from '@/components/public/FarmPurpose'
import { Hero } from '@/components/public/Hero'
import { HomeGallery } from '@/components/public/HomeGallery'
import { RecruitmentNotice } from '@/components/public/RecruitmentNotice'
import { WalkFilm } from '@/components/public/WalkFilm'
import { db } from '@/lib/db'
import { readSeason } from '@/lib/season'

// 공지 배너와 접수 상태·시즌 날짜를 DB 설정에서 읽는다
export const dynamic = 'force-dynamic'

export default async function HomePage() {
  const now = new Date()
  const season = await readSeason(db, now)

  return (
    <>
      <AnnouncementBanner />
      <Hero season={season} />
      <WalkFilm />
      <FarmPurpose />
      <RecruitmentNotice season={season} now={now} />
      <HomeGallery />
    </>
  )
}
