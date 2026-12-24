import Image from 'next/image'
import Link from 'next/link'

import { FARM_PHOTOS } from '@/lib/photos'

/** 홈의 농장 사진. 높이가 같은 사진을 옆으로 넘겨 본다. 전체는 갤러리에 있다 */
const STRIP = [
  FARM_PHOTOS.forestPath,
  FARM_PHOTOS.sign26,
  FARM_PHOTOS.wateringCan,
  FARM_PHOTOS.forestWide,
  FARM_PHOTOS.fieldMorning,
]

export function HomeGallery() {
  return (
    <section className="py-16 lg:py-28" aria-labelledby="gallery-heading">
      <div className="mx-auto flex max-w-7xl items-end justify-between gap-4 px-4 sm:px-6 lg:px-8">
        <h2
          id="gallery-heading"
          className="font-heading text-h2 font-bold leading-tight tracking-tight text-foreground"
        >
          5월의 여월농장
        </h2>
        <Link
          href="/gallery"
          className="inline-flex min-h-11 shrink-0 items-center text-sm font-semibold text-brand-700 underline-offset-4 hover:underline"
        >
          전체 보기 →
        </Link>
      </div>

      <div
        role="group"
        aria-label="농장 사진"
        tabIndex={0}
        className="mt-5 flex snap-x snap-proximity gap-2.5 overflow-x-auto px-frame pb-4 [scrollbar-color:var(--color-brand-300)_transparent] [scrollbar-width:thin] focus-visible:outline-3 focus-visible:outline-brand-500 sm:gap-4 lg:mt-7"
      >
        {STRIP.map((photo) => (
          <Image
            key={photo.src}
            src={photo.src}
            alt={photo.alt}
            width={photo.width}
            height={photo.height}
            sizes={`${Math.round((440 * photo.width) / photo.height)}px`}
            className="h-[21rem] w-auto max-w-none shrink-0 snap-center rounded-md bg-brand-100 object-cover lg:h-[27.5rem]"
          />
        ))}
      </div>
    </section>
  )
}
