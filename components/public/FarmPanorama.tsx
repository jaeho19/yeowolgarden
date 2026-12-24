'use client'

import { Pause, Play } from 'lucide-react'
import Image from 'next/image'
import { useCallback, useEffect, useRef, useState } from 'react'

import {
  FARM_FILM,
  FILM_FROM,
  FILM_MONTHS,
  FILM_START,
  FILM_TO,
  monthAt,
  secondsAt,
} from '@/lib/farm-film'
import { prefersStill } from '@/lib/motion'
import { cn } from '@/lib/utils'

/** 휴대폰 너비에서는 작은 영상을 받는다 */
const NARROW = '(max-width: 639px)'

const LAST_MONTH = FILM_TO - 1

/**
 * 홈 첫 화면의 그림. 숲 가장자리 언덕에서 내려다본 농장이 4월부터 11월까지 바뀌는 모습이 소리 없이 되풀이된다.
 *
 * - 첫 장면(7월) 그림이 먼저 보이고, 화면이 다 뜬 뒤에 영상을 받아 이어서 흐른다
 * - 막대를 움직이면 그 달에서 멈춘다. 멈춤 버튼은 늘 보인다
 * - 화면을 벗어나면 멈춘다. 움직임 줄이기나 데이터 절약을 켠 기기에서는 눌러야 영상을 받는다
 */
export function FarmPanorama({ className }: { className?: string }) {
  const boxRef = useRef<HTMLDivElement>(null)
  const videoRef = useRef<HTMLVideoElement>(null)
  const rangeRef = useRef<HTMLInputElement>(null)
  /** 사용자가 멈췄거나, 저절로 틀지 않는 기기 */
  const heldRef = useRef(false)
  const visibleRef = useRef(false)
  /** 영상이 아직 준비되지 않았거나 다른 장면을 찾는 중일 때 미뤄 둔 시각(초) */
  const wantedRef = useRef<number | null>(null)

  const [src, setSrc] = useState<string | null>(null)
  const [playing, setPlaying] = useState(false)
  const [month, setMonth] = useState(Math.floor(FILM_START))

  const load = useCallback(() => {
    setSrc((now) => now ?? (window.matchMedia(NARROW).matches ? FARM_FILM.small : FARM_FILM.large))
  }, [])

  const play = useCallback(() => {
    videoRef.current?.play().catch(() => setPlaying(false))
  }, [])

  useEffect(() => {
    const box = boxRef.current
    if (!box) return
    heldRef.current = prefersStill()

    const observer = new IntersectionObserver(
      ([entry]) => {
        visibleRef.current = entry.isIntersecting
        if (!entry.isIntersecting) videoRef.current?.pause()
        else if (!heldRef.current) play()
      },
      { threshold: 0.2 }
    )
    observer.observe(box)

    // 첫 화면이 다 뜬 뒤에 받는다
    const start = () => {
      if (!heldRef.current) load()
    }
    if (document.readyState === 'complete') start()
    else window.addEventListener('load', start, { once: true })

    return () => {
      observer.disconnect()
      window.removeEventListener('load', start)
    }
  }, [load, play])

  // 영상 자리가 생긴 직후 한 번 튼다
  useEffect(() => {
    if (src && visibleRef.current && !heldRef.current) play()
  }, [src, play])

  // 흐르는 동안 막대를 영상 시각에 맞춘다
  useEffect(() => {
    if (!playing) return
    let frame = 0
    const follow = () => {
      const now = monthAt(videoRef.current?.currentTime ?? 0)
      if (rangeRef.current) rangeRef.current.value = String(now)
      setMonth(Math.min(Math.floor(now), LAST_MONTH))
      frame = requestAnimationFrame(follow)
    }
    frame = requestAnimationFrame(follow)
    return () => cancelAnimationFrame(frame)
  }, [playing])

  /** 미뤄 둔 장면으로 간다. 장면을 찾는 동안 또 움직이면 마지막 것만 찾는다 */
  function seekWanted() {
    const video = videoRef.current
    if (!video || video.readyState === 0 || video.seeking || wantedRef.current === null) return
    video.currentTime = wantedRef.current
    wantedRef.current = null
  }

  function pick(value: number) {
    heldRef.current = true
    videoRef.current?.pause()
    setMonth(Math.min(Math.floor(value), LAST_MONTH))
    wantedRef.current = secondsAt(value)
    load()
    seekWanted()
  }

  function toggle() {
    if (playing) {
      heldRef.current = true
      videoRef.current?.pause()
      return
    }
    heldRef.current = false
    load()
    play()
  }

  const Icon = playing ? Pause : Play

  return (
    <figure className={cn('flex flex-col', className)}>
      <div
        ref={boxRef}
        className="relative aspect-[4/3] w-full overflow-hidden bg-brand-200 lg:aspect-auto lg:min-h-0 lg:flex-1"
      >
        <Image
          src={FARM_FILM.poster}
          alt="언덕에서 내려다본 7월의 농장. 앞에는 번호표를 꽂은 텃밭이 줄지어 있고, 그 뒤로 비닐하우스와 숲이 우거진 언덕이 보인다"
          fill
          preload
          sizes="(max-width: 1023px) 100vw, 70vw"
          quality={85}
          className="object-cover"
        />
        {src && (
          <video
            ref={videoRef}
            src={src}
            muted
            loop
            playsInline
            preload="auto"
            aria-hidden
            tabIndex={-1}
            onPlay={() => setPlaying(true)}
            onPause={() => setPlaying(false)}
            onLoadedMetadata={seekWanted}
            onSeeked={seekWanted}
            className="absolute inset-0 size-full object-cover"
          />
        )}
      </div>

      <div className="mx-auto w-full max-w-[46rem] px-4 pt-1 sm:px-6">
        <div className="flex items-start gap-3">
          <button
            type="button"
            onClick={toggle}
            aria-label={playing ? '농장 전경 멈춤' : '농장 전경 재생'}
            className="-ml-2 inline-flex size-11 shrink-0 items-center justify-center rounded-full text-brand-700 hover:bg-brand-100 focus-visible:outline-3 focus-visible:outline-brand-500"
          >
            <Icon aria-hidden className="size-5" strokeWidth={1.75} />
          </button>
          <div className="relative min-w-0 flex-1">
            <input
              ref={rangeRef}
              type="range"
              min={FILM_FROM}
              max={FILM_TO}
              step={0.01}
              defaultValue={FILM_START}
              onChange={(event) => pick(event.currentTarget.valueAsNumber)}
              aria-label="달 고르기"
              aria-valuetext={`${month}월`}
              className="month-range block text-base"
            />
            <ol
              aria-hidden
              className="pointer-events-none absolute inset-x-0 bottom-0 grid grid-cols-8 text-center text-xs tabular-nums sm:text-sm"
            >
              {FILM_MONTHS.map((m) => (
                <li
                  key={m}
                  className={cn(
                    'whitespace-nowrap',
                    m === month ? 'font-bold text-brand-700' : 'text-muted-foreground'
                  )}
                >
                  {`${m}월`}
                </li>
              ))}
            </ol>
          </div>
        </div>
        <figcaption className="mt-2 text-center text-xs text-balance text-muted-foreground">
          지도와 지형 자료를 보고 3D로 그린 농장 전경입니다. 실제 모습과 조금 다를 수 있습니다.
        </figcaption>
      </div>
    </figure>
  )
}
