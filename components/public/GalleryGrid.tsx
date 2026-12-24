'use client'

import { useCallback, useEffect, useState } from 'react'
import { ChevronLeft, ChevronRight } from 'lucide-react'
import Image from 'next/image'

import { Dialog, DialogContent, DialogTitle } from '@/components/ui/dialog'
import type { FarmPhoto } from '@/lib/photos'
import { cn } from '@/lib/utils'

export interface GalleryItem extends FarmPhoto {
  caption: string
  /** 차지하는 칸 */
  className?: string
  /** 보이는 비율 */
  ratio: string
}

interface GalleryGridProps {
  items: readonly GalleryItem[]
}

/**
 * 갤러리 사진과 크게 보기 창. 사진마다 크기가 다르고 설명은 사진 아래에 늘 보인다.
 * - 사진을 누르면 크게 보기 창이 열린다
 * - 좌우 화살표 키 / 버튼으로 이전·다음 이미지
 * - ESC 또는 바깥 클릭으로 닫기 (shadcn Dialog 기본)
 */
export function GalleryGrid({ items }: GalleryGridProps) {
  const [activeIndex, setActiveIndex] = useState<number | null>(null)
  const isOpen = activeIndex !== null

  const close = useCallback(() => setActiveIndex(null), [])

  const prev = useCallback(() => {
    setActiveIndex((i) =>
      i === null ? null : (i - 1 + items.length) % items.length
    )
  }, [items.length])

  const next = useCallback(() => {
    setActiveIndex((i) => (i === null ? null : (i + 1) % items.length))
  }, [items.length])

  // 키보드 조작
  useEffect(() => {
    if (!isOpen) return
    const handler = (e: KeyboardEvent) => {
      if (e.key === 'ArrowLeft') prev()
      else if (e.key === 'ArrowRight') next()
    }
    window.addEventListener('keydown', handler)
    return () => window.removeEventListener('keydown', handler)
  }, [isOpen, prev, next])

  const active = activeIndex !== null ? items[activeIndex] : null

  return (
    <>
      <ul className="grid grid-cols-2 gap-x-3 gap-y-6 sm:gap-x-5 sm:gap-y-9 lg:grid-cols-12">
        {items.map((item, i) => (
          <li key={item.src} className={cn('flex flex-col', item.className)}>
            <button
              type="button"
              onClick={() => setActiveIndex(i)}
              className={cn(
                'relative block w-full overflow-hidden rounded-md bg-brand-100 transition-opacity duration-200 hover:opacity-92 focus-visible:outline-3 focus-visible:outline-offset-3 focus-visible:outline-brand-500 lg:min-h-0 lg:flex-1',
                item.ratio
              )}
              aria-label={`${item.alt} 크게 보기`}
            >
              <Image
                src={item.src}
                alt=""
                fill
                sizes="(max-width: 639px) 100vw, (max-width: 1023px) 50vw, 800px"
                className="object-cover"
                loading={i < 2 ? 'eager' : 'lazy'}
              />
            </button>
            <p className="mt-2.5 text-base text-foreground">{item.caption}</p>
          </li>
        ))}
      </ul>

      <Dialog
        open={isOpen}
        onOpenChange={(open) => {
          if (!open) close()
        }}
      >
        <DialogContent
          showCloseButton
          className="w-[min(96vw,1100px)] max-w-none border-none bg-[oklch(0.17_0.01_100)] p-0 text-white ring-0 sm:max-w-none sm:rounded-xl"
        >
          <DialogTitle className="sr-only">
            {active?.alt ?? '갤러리 이미지'}
          </DialogTitle>

          {active && (
            <div className="relative">
              <div className="relative h-[70vh] w-full">
                <Image
                  src={active.src}
                  alt={active.alt}
                  fill
                  sizes="100vw"
                  quality={85}
                  className="object-contain"
                />
              </div>

              <p className="px-6 pb-5 pt-3 text-center text-base text-white">{active.caption}</p>

              {/* 좌우 이동 버튼 */}
              <button
                type="button"
                onClick={prev}
                className="absolute left-2 top-1/2 inline-flex size-12 -translate-y-1/2 items-center justify-center rounded-full bg-black/55 text-white hover:bg-black/75 focus-visible:outline-3 focus-visible:outline-white"
                aria-label="이전 이미지"
              >
                <ChevronLeft aria-hidden className="size-6" strokeWidth={1.75} />
              </button>
              <button
                type="button"
                onClick={next}
                className="absolute right-2 top-1/2 inline-flex size-12 -translate-y-1/2 items-center justify-center rounded-full bg-black/55 text-white hover:bg-black/75 focus-visible:outline-3 focus-visible:outline-white"
                aria-label="다음 이미지"
              >
                <ChevronRight aria-hidden className="size-6" strokeWidth={1.75} />
              </button>

              <p className="absolute left-1/2 top-3 -translate-x-1/2 rounded-full bg-black/60 px-3 py-1 text-xs tabular-nums text-white">
                {(activeIndex ?? 0) + 1} / {items.length}
              </p>
            </div>
          )}
        </DialogContent>
      </Dialog>
    </>
  )
}
