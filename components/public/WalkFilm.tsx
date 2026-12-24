'use client'

import { Pause, Play, RotateCcw } from 'lucide-react'
import { getImageProps } from 'next/image'
import Link from 'next/link'
import { useCallback, useEffect, useRef, useState } from 'react'

import { WalkKeyMap } from '@/components/public/WalkKeyMap'
import { WalkMap } from '@/components/public/WalkMap'
import { prefersStill } from '@/lib/motion'
import { WALK_CAPTIONS, WALK_FILM, captionAt, walkedAt } from '@/lib/walk-film'

type Shape = keyof typeof WALK_FILM
type Playback = 'paused' | 'playing' | 'ended'

/** 휴대폰 너비. 아래 <picture> 와 같은 기준이다 */
const NARROW = '(max-width: 639px)'

const BUTTON = {
  playing: { label: '영상 멈춤', Icon: Pause },
  paused: { label: '영상 재생', Icon: Play },
  ended: { label: '처음부터 다시 보기', Icon: RotateCcw },
} as const

/**
 * 홈 — 5번 출구에서 텃밭까지 걸어오는 길. 첫 화면 바로 아래에서 소리 없이 한 번 흐르고 텃밭에서 멈춘다.
 *
 * - 자막은 영상 아래에 있고, 옆의 약도와 영상 오른쪽 위의 키맵에는 걸어온 만큼 길이 진해진다. 모두 영상 시각을 따라간다
 * - 화면에 들어올 때 영상을 받는다. 화면을 벗어나면 멈추고, 돌아오면 이어서 흐른다
 * - 사용자가 멈추면 다시 누를 때까지 멈춰 있다
 * - 움직임 줄이기나 데이터 절약을 켠 기기에서는 첫 장면만 보이고, 눌러야 영상을 받는다
 */
export function WalkFilm() {
  const boxRef = useRef<HTMLDivElement>(null)
  const videoRef = useRef<HTMLVideoElement>(null)
  const walkedRef = useRef<SVGPathElement>(null)
  const meRef = useRef<SVGCircleElement>(null)
  const keyWalkedRef = useRef<SVGPathElement>(null)
  const keyMeRef = useRef<SVGGElement>(null)
  /** 사용자가 직접 멈췄거나, 저절로 틀지 않는 기기 */
  const heldRef = useRef(false)
  const visibleRef = useRef(false)

  const [shape, setShape] = useState<Shape | null>(null)
  const [playback, setPlayback] = useState<Playback>('paused')
  const [caption, setCaption] = useState(0)

  const load = useCallback(() => {
    setShape((now) => now ?? (window.matchMedia(NARROW).matches ? 'tall' : 'wide'))
  }, [])

  /** 저전력 상태 등으로 브라우저가 막으면 멈춘 채로 두고 재생 버튼을 보여 준다 */
  const play = useCallback(() => {
    videoRef.current?.play().catch(() => setPlayback('paused'))
  }, [])

  useEffect(() => {
    const box = boxRef.current
    if (!box) return
    heldRef.current = prefersStill()

    const observer = new IntersectionObserver(
      ([entry]) => {
        visibleRef.current = entry.isIntersecting
        if (!entry.isIntersecting) {
          videoRef.current?.pause()
          return
        }
        if (heldRef.current || videoRef.current?.ended) return
        load()
        play()
      },
      { threshold: 0.35 }
    )
    observer.observe(box)
    return () => observer.disconnect()
  }, [load, play])

  // 영상 자리가 생긴 직후 한 번 튼다
  useEffect(() => {
    if (shape && visibleRef.current && !heldRef.current) play()
  }, [shape, play])

  // 흐르는 동안 자막, 약도, 키맵을 영상 시각에 맞춘다
  useEffect(() => {
    if (playback !== 'playing') return
    let frame = 0
    const follow = () => {
      const seconds = videoRef.current?.currentTime ?? 0
      setCaption(captionAt(seconds))

      const path = walkedRef.current
      if (path && meRef.current) {
        const length = path.getTotalLength()
        const walked = walkedAt(seconds) * length
        const point = path.getPointAtLength(walked)
        path.style.strokeDasharray = `${walked} ${length}`
        meRef.current.setAttribute('cx', String(point.x))
        meRef.current.setAttribute('cy', String(point.y))

        // 키맵의 부채꼴은 앞뒤 20m 를 이은 쪽을 본다
        if (keyWalkedRef.current && keyMeRef.current) {
          const back = path.getPointAtLength(walked - 20)
          const ahead = path.getPointAtLength(walked + 20)
          const facing = (Math.atan2(ahead.y - back.y, ahead.x - back.x) * 180) / Math.PI
          keyWalkedRef.current.style.strokeDasharray = path.style.strokeDasharray
          keyMeRef.current.setAttribute(
            'transform',
            `translate(${point.x} ${point.y}) rotate(${facing})`
          )
        }
      }
      frame = requestAnimationFrame(follow)
    }
    frame = requestAnimationFrame(follow)
    return () => cancelAnimationFrame(frame)
  }, [playback])

  function toggle() {
    if (playback === 'playing') {
      heldRef.current = true
      videoRef.current?.pause()
      return
    }
    heldRef.current = false
    load()
    play()
  }

  const { label, Icon } = BUTTON[playback]
  const shown = WALK_CAPTIONS[caption]

  return (
    <section
      className="bg-brand-50 pt-14 pb-16 lg:pt-28 lg:pb-28"
      aria-labelledby="walk-film-heading"
    >
      <div className="mx-auto grid max-w-7xl gap-12 px-4 sm:px-6 lg:grid-cols-[minmax(0,5fr)_minmax(0,8fr)] lg:items-center lg:gap-14 lg:px-8">
        <div>
          <div className="flex items-end justify-between gap-4">
            <h2
              id="walk-film-heading"
              className="font-heading text-h2 font-bold leading-tight tracking-tight text-foreground"
            >
              역에서 걸어오는 길
            </h2>
            <Link
              href="/access"
              className="inline-flex min-h-11 shrink-0 items-center text-sm font-semibold text-brand-700 underline-offset-4 hover:underline"
            >
              오시는 길 보기 →
            </Link>
          </div>

          <figure className="mt-4 sm:mt-5">
            <div
              ref={boxRef}
              className="relative -mx-4 aspect-[4/5] overflow-hidden bg-brand-200 sm:mx-0 sm:aspect-video sm:rounded-xl"
            >
              <Poster />
              {shape && (
                <video
                  ref={videoRef}
                  src={WALK_FILM[shape].video}
                  muted
                  playsInline
                  preload="auto"
                  aria-hidden
                  tabIndex={-1}
                  onPlay={() => setPlayback('playing')}
                  onPause={(event) => setPlayback(event.currentTarget.ended ? 'ended' : 'paused')}
                  onEnded={() => setPlayback('ended')}
                  className="absolute inset-0 size-full object-cover"
                />
              )}
              <WalkKeyMap
                walkedRef={keyWalkedRef}
                meRef={keyMeRef}
                className="absolute top-3 right-3 w-[6.5rem] sm:top-4 sm:right-4 sm:w-[7.5rem] xl:w-[8.25rem]"
              />
              <button
                type="button"
                onClick={toggle}
                aria-label={label}
                className="absolute right-4 bottom-4 inline-flex size-12 items-center justify-center rounded-full bg-background text-foreground hover:bg-brand-50 focus-visible:outline-3 focus-visible:outline-offset-2 focus-visible:outline-white sm:right-5 sm:bottom-5"
              >
                <Icon aria-hidden className="size-5" strokeWidth={1.75} />
              </button>
            </div>

            <p aria-hidden data-testid="walk-caption" className="mt-5 min-h-[5.25rem]">
              <span className="block font-heading text-xl font-bold leading-snug tracking-tight text-brand-700 sm:text-2xl">
                {shown.title}
              </span>
              <span className="mt-1 block text-base text-foreground sm:text-lg">{shown.text}</span>
            </p>
            <figcaption className="text-xs text-muted-foreground sm:text-sm">
              지도와 거리 사진을 보고 3D로 그린 길입니다. 실제 모습과 조금 다를 수 있습니다.
            </figcaption>
          </figure>

          {/* 화면을 읽어 주는 기기에는 영상 대신 길 순서를 글로 알린다 */}
          <ol className="sr-only">
            {WALK_CAPTIONS.map((item) => (
              <li key={item.title}>{`${item.title}: ${item.text}`}</li>
            ))}
          </ol>
        </div>

        <WalkMap walkedRef={walkedRef} meRef={meRef} className="lg:order-first" />
      </div>
    </section>
  )
}

/** 영상이 뜨기 전의 첫 장면. 휴대폰과 넓은 화면의 그림이 다르다 */
function Poster() {
  const common = { alt: '', sizes: '(max-width: 1023px) 100vw, 710px', quality: 75 }
  const { props: tall } = getImageProps({
    ...common,
    src: WALK_FILM.tall.poster,
    width: WALK_FILM.tall.width,
    height: WALK_FILM.tall.height,
  })
  const { props: wide } = getImageProps({
    ...common,
    src: WALK_FILM.wide.poster,
    width: WALK_FILM.wide.width,
    height: WALK_FILM.wide.height,
  })
  return (
    <picture>
      <source media={NARROW} srcSet={tall.srcSet} sizes={tall.sizes} />
      <img {...wide} alt="" className="absolute inset-0 size-full object-cover" />
    </picture>
  )
}
