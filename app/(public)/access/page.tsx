import type { Metadata } from 'next'
import Image from 'next/image'

import { ApplyButton } from '@/components/public/ApplyButton'
import { LinkButton } from '@/components/public/LinkButton'
import { PageHero } from '@/components/public/PageHero'
import { PageSection } from '@/components/public/PageSection'
import { WalkMap } from '@/components/public/WalkMap'
import { WALK_STEPS } from '@/lib/walk-film'

export const metadata: Metadata = {
  title: '오시는 길 — 경기 부천시 오정구 여월동 112',
  description:
    '여월농장 위치·교통 안내. 서울에서 차로 약 30분, 서부간선대로 → 작동사거리 → 성곡초등학교 사거리 경유.',
}

const FARM_ADDRESS =
  process.env.NEXT_PUBLIC_FARM_ADDRESS ?? '경기도 부천시 오정구 여월동 112'
const FARM_LAT = process.env.NEXT_PUBLIC_FARM_LAT ?? '37.514173'
const FARM_LNG = process.env.NEXT_PUBLIC_FARM_LNG ?? '126.793019'
const NAVER_PLACE_ID =
  process.env.NEXT_PUBLIC_NAVER_MAP_PLACE_ID ?? '2003003971'

const NAVER_DIRECTIONS = `https://map.naver.com/p/directions/-/-/-/${FARM_LNG},${FARM_LAT},여월농장,${NAVER_PLACE_ID},PLACE_POI/-/transit`
// 검색 키워드 매칭 시 "여월포도농장"(타 농장)이 상위 노출되어 잘못 연결되는 문제 → 좌표 기반 직접 링크로 변경
const KAKAO_MAP_URL = `https://map.kakao.com/link/map/여월농장,${FARM_LAT},${FARM_LNG}`
const TMAP_URL = `tmap://route?goalname=${encodeURIComponent('여월농장')}&goalx=${FARM_LNG}&goaly=${FARM_LAT}`

const CAR_GUIDE = [
  {
    from: '서울·부천 방면',
    via: '서부간선대로 → 작동사거리 → 성곡초등학교 사거리',
  },
] as const

const MAP_LINKS = [
  { href: NAVER_DIRECTIONS, label: '네이버 지도' },
  { href: KAKAO_MAP_URL, label: '카카오맵' },
  { href: TMAP_URL, label: 'T-map (모바일)' },
] as const

const VISIT_NOTES = [
  '매일 오전 6시부터 오후 8시까지 들어오실 수 있습니다. 그 밖의 시간에는 출입문을 번호 자물쇠로 잠급니다. 마지막에 나오시는 분이 문을 닫아 주세요.',
  '퇴비와 삽, 호미 같은 농기구는 농장이 지원합니다. 모종은 직접 준비해 주세요. 편한 옷과 장갑, 모자를 권합니다.',
  '반려동물은 데려오실 수 있습니다. 목줄을 꼭 해 주세요.',
  '농장 안에서는 담배를 피우실 수 없습니다. 불을 쓰는 조리도 하실 수 없고, 도시락은 쉼터에서 드실 수 있습니다.',
  '개인 쓰레기는 모두 집으로 가져가 주세요.',
] as const

export default function AccessPage() {
  return (
    <>
      {/* 약도가 놓인 연초록 면이 아래 '역에서 걸어오는 길'로 이어진다 */}
      <PageHero
        id="access-hero-heading"
        name="오시는 길"
        title={['서울에서 30분,', '부천 여월동']}
        media={
          <div className="bg-brand-50 px-4 pt-6 sm:px-6 lg:h-full lg:px-10 lg:pt-10 lg:pb-2">
            <div className="mx-auto max-w-[36rem]">
              <WalkMap />
              <p className="mt-4 text-lg font-semibold text-pretty text-brand-700">
                부천종합운동장역 7호선 5번 출구에서{' '}
                <span className="whitespace-nowrap">약 900m · 도보 약 12분</span>
              </p>
            </div>
          </div>
        }
      >
        <dl className="mt-7 flex flex-wrap gap-x-10 gap-y-4">
          <div>
            <dt className="text-sm text-muted-foreground">주소</dt>
            <dd className="text-base font-semibold text-foreground">{FARM_ADDRESS}</dd>
          </div>
          <div>
            <dt className="text-sm text-muted-foreground">자가용</dt>
            <dd className="text-base font-semibold text-foreground">서울 30분</dd>
          </div>
        </dl>
        <div className="mt-8 flex flex-wrap gap-3">
          {MAP_LINKS.map((link) => (
            <LinkButton
              key={link.label}
              href={link.href}
              target="_blank"
              rel="noreferrer"
              size="lg"
              variant="outline"
            >
              {link.label}
            </LinkButton>
          ))}
        </div>
      </PageHero>

      <PageSection id="walk-heading" title="역에서 걸어오는 길" tone="leaf" className="lg:pt-20">
        <ol className="grid gap-x-10 gap-y-7 sm:grid-cols-2">
          {WALK_STEPS.map((step, i) => (
            <li key={step.title} className="grid grid-cols-[2.25rem_1fr] items-baseline">
              <span className="font-heading text-xl font-bold tabular-nums text-brand-700">
                {i + 1}
              </span>
              <span>
                <span className="block text-base font-semibold text-foreground">{step.title}</span>
                <span className="mt-0.5 block text-base leading-relaxed text-pretty text-foreground">
                  {step.text}
                </span>
              </span>
            </li>
          ))}
        </ol>
      </PageSection>

      <PageSection
        id="car-heading"
        title="자가용으로"
        lead={
          <>
            {CAR_GUIDE.map((guide) => (
              <p key={guide.from}>
                <span className="block font-semibold text-foreground">{guide.from}</span>
                <span className="mt-1 block text-foreground">{guide.via}</span>
              </p>
            ))}
            <p className="mt-5">
              농원 입구에 무료 주차장이 있습니다. 약 20대를 댈 수 있고, 주말 오전에는 붐빕니다.
            </p>
          </>
        }
      >
        <figure>
          <Image
            src="/access-driving-approach.png"
            alt="부천종합운동장 사거리에서 여월농장으로 들어오는 방향을 파란 화살표 ①②로 표시한 사진"
            width={1736}
            height={906}
            sizes="(max-width: 1023px) 100vw, 780px"
            quality={85}
            className="h-auto w-full rounded-xl"
          />
          <figcaption className="mt-3 text-base font-medium text-foreground">
            부천종합운동장 사거리에서 화살표 ① → ② 방향으로 진입
          </figcaption>
        </figure>
      </PageSection>

      <PageSection id="visit-heading" title="방문 시 안내사항" tone="warm">
        <ul className="max-w-[40em] space-y-4 text-base leading-relaxed text-pretty text-foreground">
          {VISIT_NOTES.map((note) => (
            <li key={note} className="relative pl-5 before:absolute before:top-[0.72em] before:left-0 before:size-1.5 before:rounded-full before:bg-brand-500">
              {note}
            </li>
          ))}
        </ul>
        <div className="mt-10 hidden md:block">
          <ApplyButton />
        </div>
      </PageSection>
    </>
  )
}
