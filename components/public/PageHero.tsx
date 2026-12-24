import Image from 'next/image'
import type { ReactNode } from 'react'

import { cn } from '@/lib/utils'
import type { FarmPhoto } from '@/lib/photos'

interface PageHeroProps {
  /** 표제의 id */
  id: string
  /** 메뉴에 적힌 페이지 이름 */
  name: string
  /** 표제. 한 줄씩 */
  title: readonly string[]
  photo?: FarmPhoto
  /** 사진 대신 오른쪽에 둘 것 (오시는 길의 약도) */
  media?: ReactNode
  children?: ReactNode
}

/** 하위 페이지의 머리. 홈 첫 화면처럼 왼쪽에 글, 오른쪽에 화면 끝까지 가는 그림 */
export function PageHero({ id, name, title, photo, media, children }: PageHeroProps) {
  return (
    <section
      className={cn('flex flex-col lg:bleed-split', photo && 'lg:min-h-[clamp(26rem,58svh,36rem)]')}
      aria-labelledby={id}
    >
      <div
        className={cn(
          'flex flex-col justify-center px-4 pt-8 pb-10 sm:px-6 lg:col-start-2 lg:row-start-1 lg:px-0 lg:py-14 lg:pr-12',
          !photo && !media && 'lg:col-span-2'
        )}
      >
        <p className="text-sm font-semibold text-brand-700">{name}</p>
        <h1
          id={id}
          className="mt-3 font-heading text-h1 font-bold leading-[1.2] tracking-[-0.015em] text-foreground"
        >
          {title.map((line) => (
            <span key={line} className="block">
              {line}
            </span>
          ))}
        </h1>
        {children}
      </div>

      {photo && (
        <div className="relative order-first aspect-[1.5] overflow-hidden bg-brand-100 sm:aspect-[2] lg:order-none lg:col-[3/5] lg:row-start-1 lg:aspect-auto">
          <Image
            src={photo.src}
            alt={photo.alt}
            fill
            preload
            sizes="(max-width: 1023px) 100vw, 50vw"
            quality={85}
            className="object-cover"
          />
        </div>
      )}
      {media && <div className="lg:col-[3/5] lg:row-start-1">{media}</div>}
    </section>
  )
}
