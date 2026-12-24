import Image from 'next/image'

import { FARM_PURPOSE, FARM_ROLE, PRINCIPLES, SUPPORT_SUMMARY } from '@/lib/farm-purpose'
import { FARM_PHOTOS } from '@/lib/photos'

/**
 * 홈 — 여월농장이 하는 일(가이드라인 1·6·7장).
 * 지원하는 것과 지키는 것은 이름만 한 줄로 보인다. 하나하나의 설명은 참여 안내에만 둔다.
 */
const SUMMARY = [
  { title: '농장이 지원하는 것', text: SUPPORT_SUMMARY },
  { title: '함께 지키는 것', text: PRINCIPLES.map((principle) => principle.title).join(', ') },
]

export function FarmPurpose() {
  const photo = FARM_PHOTOS.lettuceRows
  return (
    <section className="py-16 lg:py-28" aria-labelledby="farm-purpose-heading">
      <div className="lg:bleed-split lg:items-end lg:[--split-media:46rem] lg:[--split-text:30rem]">
        <div className="px-4 sm:px-6 lg:col-start-2 lg:px-0 lg:pr-12">
          <h2
            id="farm-purpose-heading"
            className="font-heading text-h1 font-bold leading-[1.22] tracking-[-0.015em] text-foreground"
          >
            흙을 만지는 동안
            <br />
            마음이 쉬어 갑니다
          </h2>
          <p className="mt-6 max-w-[36em] text-base leading-relaxed text-pretty text-foreground sm:text-lg">
            {FARM_PURPOSE}
          </p>
          <p className="mt-4 max-w-[36em] text-base leading-relaxed text-pretty text-muted-foreground">
            {FARM_ROLE}
          </p>
        </div>
        <div className="relative mt-10 aspect-[1.4] overflow-hidden bg-brand-100 lg:col-[3/5] lg:mt-0 lg:aspect-auto lg:h-[30rem]">
          <Image
            src={photo.src}
            alt={photo.alt}
            fill
            sizes="(max-width: 1023px) 100vw, 60vw"
            quality={85}
            className="object-cover"
          />
        </div>
      </div>

      <dl className="mx-auto mt-12 grid max-w-7xl gap-8 px-4 sm:px-6 lg:mt-18 lg:grid-cols-[7fr_5fr] lg:gap-6 lg:px-8">
        {SUMMARY.map((item) => (
          <div key={item.title}>
            <dt className="font-semibold text-brand-700">{item.title}</dt>
            <dd className="mt-2 font-heading text-[clamp(1.5rem,2.5vw,2.125rem)] font-bold leading-snug tracking-[-0.015em] text-balance text-foreground">
              {item.text}
            </dd>
          </div>
        ))}
      </dl>
    </section>
  )
}
