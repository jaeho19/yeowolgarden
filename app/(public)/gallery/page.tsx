import type { Metadata } from 'next'

import { GalleryGrid, type GalleryItem } from '@/components/public/GalleryGrid'
import { PageHero } from '@/components/public/PageHero'
import { FARM_PHOTOS } from '@/lib/photos'

export const metadata: Metadata = {
  title: '갤러리 — 5월의 여월농장',
  description: '5월에 찍은 여월농장의 풍경을 사진으로 만나보세요.',
}

/** 놓이는 순서. 넓은 화면은 12칸, 휴대폰은 2칸으로 나눈다 */
const PHOTOS: readonly GalleryItem[] = [
  { ...FARM_PHOTOS.lettuceRows, caption: '줄지어 심은 상추와 열무', className: 'col-span-2 lg:col-span-8', ratio: 'aspect-[1.6]' },
  { ...FARM_PHOTOS.forestPath, caption: '숲을 낀 텃밭 흙길', className: 'col-span-2 sm:col-span-1 lg:col-span-4', ratio: 'aspect-[1.2] sm:aspect-[3/4]' },
  { ...FARM_PHOTOS.wateringCan, caption: '수도와 쉼터', className: 'lg:col-span-4', ratio: 'aspect-[3/4]' },
  { ...FARM_PHOTOS.sign26, caption: '텃밭의 활기', className: 'lg:col-span-4', ratio: 'aspect-[3/4]' },
  { ...FARM_PHOTOS.tub, caption: '여월농장의 일상', className: 'col-span-2 sm:col-span-1 lg:col-span-4', ratio: 'aspect-[1.2] sm:aspect-[3/4]' },
  { ...FARM_PHOTOS.fieldMorning, caption: '여월농장 전경', className: 'col-span-2 lg:col-span-7', ratio: 'aspect-[1.4]' },
  { ...FARM_PHOTOS.fieldRows, caption: '구획 배치', className: 'col-span-2 lg:col-span-5', ratio: 'aspect-[1.4]' },
]

export default function GalleryPage() {
  return (
    <>
      <PageHero id="gallery-hero-heading" name="갤러리" title={['5월의 여월농장']}>
        <p className="mt-4 text-base text-muted-foreground sm:text-lg">
          농원의 풍경을 사진으로 만나보세요.
        </p>
      </PageHero>

      <section className="pb-16 lg:pb-28" aria-label="농장 사진">
        <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
          <GalleryGrid items={PHOTOS} />
          <p className="mt-8 text-sm text-muted-foreground">
            사진을 클릭하면 크게 볼 수 있습니다. (← → 화살표 키로 이동)
          </p>
        </div>
      </section>
    </>
  )
}
