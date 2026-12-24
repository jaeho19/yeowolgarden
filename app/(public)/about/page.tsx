import type { Metadata } from 'next'
import Image from 'next/image'

import { LinkButton } from '@/components/public/LinkButton'
import { PageHero } from '@/components/public/PageHero'
import { InfoRows, PageSection } from '@/components/public/PageSection'
import { CORPS } from '@/lib/corps'
import { db } from '@/lib/db'
import { FARM_PURPOSE, FARM_ROLE } from '@/lib/farm-purpose'
import { FARM_PHOTOS } from '@/lib/photos'
import { readSeason } from '@/lib/season'
import { seasonMonthsLabel } from '@/lib/season-calendar'
import { SITE_PLOTS, SITE_PLOT_COUNT_BY_PYEONG } from '@/lib/site-data'

// 시즌 달은 어드민 설정의 개장일에서 읽는다
export const dynamic = 'force-dynamic'

export const metadata: Metadata = {
  title: '농원 소개 — 농사로 쉬어 가는 치유 텃밭',
  description:
    '부천 여월동에서 농사를 통한 치유를 목적으로 하는 텃밭. 재배 환경은 농장이 마련하고, 구획 하나를 맡아 가꿉니다.',
}

const PHILOSOPHY = [
  {
    title: '농사를 통한 치유',
    desc: '흙을 만지고 물을 주고 거두는 일에 마음을 두는 시간입니다. 잘 기르는 것보다 쉬어 가는 것이 먼저입니다.',
  },
  {
    title: '친환경 농법',
    desc: '무농약, 무비료, 무비닐이 원칙입니다. 건강한 흙에서 안전한 먹거리를 기릅니다.',
  },
  {
    title: '이웃과 함께',
    desc: '같은 밭을 가꾸는 이웃이 생기고, 농원이 작은 공동체가 됩니다.',
  },
] as const

export default async function AboutPage() {
  const season = await readSeason(db)

  return (
    <>
      <PageHero
        id="about-hero-heading"
        name="농원 소개"
        title={['흙을 만지며', '쉬어 가는 텃밭']}
        photo={FARM_PHOTOS.plot26}
      >
        <p className="mt-6 max-w-[32em] text-base leading-relaxed text-pretty text-foreground sm:text-lg">
          부천 여월동의 숲에 둘러싸인 치유 텃밭입니다. 농사지을 환경은 농장이 마련하고, 참여하시는 분은 구획 하나를 맡아 가꾸십니다.
        </p>
      </PageHero>

      {/* 운영자 소개 */}
      <section className="py-14 lg:py-28" aria-labelledby="owner-heading">
        <div className="mx-auto grid max-w-7xl gap-10 px-4 sm:px-6 lg:grid-cols-[minmax(0,5fr)_minmax(0,7fr)] lg:items-start lg:gap-18 lg:px-8">
          <Image
            src={FARM_PHOTOS.wateringCan.src}
            alt={FARM_PHOTOS.wateringCan.alt}
            width={FARM_PHOTOS.wateringCan.width}
            height={FARM_PHOTOS.wateringCan.height}
            sizes="(max-width: 1023px) 100vw, 480px"
            quality={85}
            className="order-last aspect-[4/3] w-full rounded-xl bg-brand-100 object-cover lg:order-none lg:aspect-[3/4]"
          />

          <div className="lg:pt-4">
            <h2
              id="owner-heading"
              className="font-heading text-h2 font-bold leading-tight tracking-tight text-foreground"
            >
              여월농장 소개
            </h2>
            <p className="mt-3 text-sm font-medium text-brand-700">
              {Object.values(CORPS)
                .map((corp) => corp.name)
                .join(' · ')}
            </p>

            <div className="mt-7 max-w-[36em] space-y-4 text-base leading-relaxed text-pretty text-foreground">
              <p>안녕하세요, 여월농장입니다.</p>
              <p>
                여월농장은 서울 강서·양천에서 차로 약 30분이면 닿는,
                <strong> 교통이 편리한 부천 여월동</strong>의 체험농원입니다. 도시인이 자연과
                작물을 가까이에서 즐길 수 있는 공간을 지향합니다.
              </p>
              <p>{FARM_PURPOSE}</p>
              <p>{FARM_ROLE}</p>
              <p>
                {`구획은 ${SITE_PLOTS.length}개이고 3평과 5평 두 가지입니다. 홈페이지 지도에서 빈 자리를 직접 고르시고, 한 분이 한 구획을 가꾸십니다.`}
              </p>
              <p>
                재배 방법은 운영자에게 물어보실 수 있습니다. 궁금한 점은 &lsquo;전화 상담
                요청&rsquo;에 남겨 주시면 AI 비서가 전화드립니다.
              </p>
            </div>
          </div>
        </div>
      </section>

      <PageSection id="philosophy-heading" title="여월농장이 추구하는 가치" tone="leaf">
        <dl className="space-y-9">
          {PHILOSOPHY.map((item) => (
            <div key={item.title}>
              <dt className="font-heading text-xl font-bold tracking-tight text-brand-700 sm:text-2xl">
                {item.title}
              </dt>
              <dd className="mt-1.5 max-w-[36em] text-base leading-relaxed text-pretty text-foreground">
                {item.desc}
              </dd>
            </div>
          ))}
        </dl>
      </PageSection>

      <PageSection id="location-summary-heading" title="위치 요약">
        <InfoRows
          rows={[
            { label: '주소', children: '경기도 부천시 오정구 여월동 112' },
            { label: '거리', children: '서울 강서·양천에서 차로 약 30분' },
            {
              label: '규모',
              children: `${SITE_PLOTS.length}구획 (3평 ${SITE_PLOT_COUNT_BY_PYEONG[3]}, 5평 ${SITE_PLOT_COUNT_BY_PYEONG[5]})`,
            },
            { label: '시즌', children: seasonMonthsLabel(season) },
            { label: '운영시간', children: '매일 오전 6시 ~ 오후 8시' },
          ]}
        />
        <div className="mt-8 flex flex-wrap gap-3">
          <LinkButton href="/access" size="lg">
            오시는 길 →
          </LinkButton>
          <LinkButton href="/gallery" variant="outline" size="lg">
            갤러리 보기
          </LinkButton>
        </div>
      </PageSection>
    </>
  )
}
