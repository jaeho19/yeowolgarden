/**
 * /plots — 참여 안내. 체험비·지원하는 것·재배 원칙·신청 방법·시설·일정·입금과 환불.
 * 문장은 운영 가이드라인 1~4·6·7장을 따르고, 날짜는 어드민 설정에서 읽는다(설계 11장).
 * 계좌번호는 이 화면에 적지 않는다. 구획을 고르면 그 구획 법인의 계좌가 나온다.
 */
import type { Metadata } from 'next'
import Link from 'next/link'

import { ApplyButton } from '@/components/public/ApplyButton'
import { LinkButton } from '@/components/public/LinkButton'
import { PageHero } from '@/components/public/PageHero'
import { InfoRows, PageSection } from '@/components/public/PageSection'
import { SeasonDates } from '@/components/public/SeasonDates'
import { Steps } from '@/components/public/Steps'
import { CORPS } from '@/lib/corps'
import { db } from '@/lib/db'
import {
  FARM_PURPOSE,
  FARM_ROLE,
  FEE_MEANING,
  PRINCIPLES,
  SEEDLING_NOTE,
  SUPPORTS,
} from '@/lib/farm-purpose'
import { FARM_PHOTOS } from '@/lib/photos'
import {
  PLOT_SIZES,
  PRICE_BY_PYEONG,
  PRICE_SENTENCE,
  formatKrw,
  formatManwon,
} from '@/lib/pricing'
import { readSeason } from '@/lib/season'
import { faqRefundAnswer, seasonSchedule } from '@/lib/season-calendar'
import { SITE_PLOTS, SITE_PLOT_COUNT_BY_PYEONG, SITE_ZONES } from '@/lib/site-data'

export const dynamic = 'force-dynamic'

export const metadata: Metadata = {
  title: `참여 안내 — ${PRICE_SENTENCE}`,
  description: `여월농장 치유 텃밭 참여 안내. 체험비는 ${PRICE_SENTENCE}입니다. 로터리 작업, 농업용수, 퇴비와 농기구, 씨앗을 지원합니다. 지도에서 자리를 직접 고릅니다.`,
}

const STEPS = [
  '카카오나 구글로 로그인합니다.',
  '지도에서 빈 자리를 고릅니다.',
  '이름과 휴대폰 번호를 적습니다.',
  '화면에 나온 계좌로 입금합니다.',
]

const FACILITIES = [
  { title: '수도', desc: '구획 근처에 지하수 수도와 호스가 있습니다. 무료입니다. 함께 쓰는 시설이니 쓰고 나면 수도꼭지를 꼭 잠가 주세요.' },
  { title: '간이 화장실', desc: '시즌 중에 쓰실 수 있습니다.' },
  { title: '쉼터', desc: '그늘막과 벤치가 있습니다. 도시락은 쉼터에서 드실 수 있습니다.' },
  { title: '주차장', desc: '입구에 무료 주차장이 있습니다. 약 20대를 댈 수 있습니다.' },
  { title: '재배 방법', desc: '운영자에게 물어보실 수 있습니다.' },
] as const

const SCHEDULE_NOTE: Record<string, string> = {
  '신청 시작': '지도에서 자리를 고르고, 신청한 날을 포함해 3일째 밤 12시까지 입금합니다.',
  '환불 마감': '이 날까지 취소하시면 전액 돌려드립니다. 다음 날부터는 환불하지 않습니다.',
  개장: '이 날부터 매일 오전 6시부터 오후 8시까지 들어오실 수 있습니다.',
  '시즌 끝': '이 날까지 구획을 비우고 지지대와 덮개를 가져가 주세요.',
}

export default async function PlotsPage() {
  const season = await readSeason(db)
  const holders = Object.values(CORPS).map((corp) => corp.name)

  return (
    <>
      <PageHero
        id="plots-hero-heading"
        name="참여 안내"
        title={['3평과 5평 구획,', '지도에서 직접 고릅니다']}
        photo={FARM_PHOTOS.forestWide}
      >
        <dl className="mt-7 flex flex-wrap gap-x-10 gap-y-4">
          <div>
            <dt className="text-sm text-muted-foreground">구획</dt>
            <dd className="text-base font-semibold text-foreground">{`${SITE_PLOTS.length}구획 · 3평·5평`}</dd>
          </div>
          <div>
            <dt className="text-sm text-muted-foreground">체험비</dt>
            {PLOT_SIZES.map((size) => (
              <dd key={size} className="text-base font-semibold text-foreground">
                {`${size}평 ${formatManwon(PRICE_BY_PYEONG[size])}`}
              </dd>
            ))}
          </div>
          <div>
            <dt className="text-sm text-muted-foreground">입금</dt>
            <dd className="text-base font-semibold text-foreground">한 시즌에 한 번 계좌이체</dd>
          </div>
        </dl>
        <div className="mt-8 flex flex-wrap gap-3">
          <ApplyButton />
          <LinkButton href="/faq" variant="outline" size="lg">
            자주 묻는 질문
          </LinkButton>
        </div>
      </PageHero>

      <PageSection
        id="pricing-heading"
        title="체험비"
        className="lg:pt-28"
        lead={
          <>
            <p className="text-foreground">{FARM_PURPOSE}</p>
            <p className="mt-3">{FARM_ROLE}</p>
          </>
        }
      >
        <div className="grid gap-8 sm:grid-cols-2">
          {PLOT_SIZES.map((size) => (
            <div key={size}>
              <p className="font-semibold text-brand-700">
                {`${size}평 구획 ${SITE_PLOT_COUNT_BY_PYEONG[size]}개 · 밭 ${SITE_ZONES.filter((zone) => zone.pyeong === size)
                  .map((zone) => zone.zone)
                  .join('·')}`}
              </p>
              <p className="mt-2 font-heading text-[clamp(1.875rem,3.4vw,2.75rem)] font-bold leading-tight tracking-[-0.015em] tabular-nums text-foreground">
                {`${size}평 · ${formatKrw(PRICE_BY_PYEONG[size])}`}
              </p>
            </div>
          ))}
        </div>
        <ul className="mt-10 max-w-[38em] space-y-2 text-base leading-relaxed text-pretty text-muted-foreground">
          <li className="font-medium text-foreground">{FEE_MEANING}</li>
          <li>한 시즌에 한 번 냅니다. 추가 비용은 없습니다.</li>
          <li>개장한 뒤에 신청하셔도 같은 금액입니다.</li>
          <li className="font-medium text-foreground">
            한 분이 한 구획만 가꾸실 수 있습니다. 지도에서 크기를 보고 고르시면 됩니다.
          </li>
        </ul>
      </PageSection>

      {/* 지원하는 것은 이름을 크게, 지키는 것은 규칙이라 표로 보인다 */}
      <PageSection id="support-heading" title="농장이 지원하는 것" tone="leaf" lead={SEEDLING_NOTE}>
        <dl className="grid gap-x-10 gap-y-9 sm:grid-cols-2">
          {SUPPORTS.map((item) => (
            <div key={item.title}>
              <dt className="font-heading text-xl font-bold tracking-tight text-brand-700 sm:text-2xl">
                {item.title}
              </dt>
              <dd className="mt-1.5 max-w-[24em] text-base leading-relaxed text-pretty text-foreground">
                {item.desc}
              </dd>
            </div>
          ))}
        </dl>
      </PageSection>

      <PageSection
        id="principles-heading"
        title="함께 지키는 것"
        lead={
          <>
            <p>건강한 흙과 안전한 먹거리를 위해 친환경 농법을 지킵니다.</p>
            <Link
              href="/terms"
              className="mt-2 inline-flex min-h-11 items-center text-brand-700 underline underline-offset-4"
            >
              이용 규칙과 재배 규칙 모두 보기
            </Link>
          </>
        }
      >
        <InfoRows
          rows={[
            ...PRINCIPLES.map((item) => ({ label: item.title, children: item.desc })),
            {
              label: '심지 않는 작물',
              children:
                '옆 구획으로 뻗는 고구마, 호박, 수박, 참외와 그늘이 지는 옥수수, 수수, 돼지감자는 심지 않습니다. 나무와 여러해살이 작물도 심지 않습니다.',
            },
          ]}
        />
      </PageSection>

      <PageSection
        id="how-heading"
        title="신청 방법"
        tone="warm"
        lead="신청은 홈페이지에서만 받습니다. 전화로는 받지 않습니다."
      >
        <Steps steps={STEPS} className="-mt-2" />
        <ul className="mt-8 max-w-[38em] space-y-3 text-base leading-relaxed text-pretty text-muted-foreground">
          <li>먼저 고르신 분이 그 자리를 가꾸십니다. 구획이 다 차면 신청을 닫고 공지사항으로 알려 드립니다.</li>
          <li>
            홈페이지가 어려우시면 가족분이 대신 신청하실 수 있습니다. 이름과 번호는 실제로 가꾸실 분 것으로 적고, 입금도 화면에 나온 그 이름으로 해 주세요.
          </li>
        </ul>
      </PageSection>

      <PageSection id="schedule-heading" title={`${season.seasonYear} 시즌 일정`} className="lg:pb-12">
        <SeasonDates schedule={seasonSchedule(season)} notes={SCHEDULE_NOTE} />
      </PageSection>

      <PageSection id="facility-heading" title="시설 안내" className="lg:pt-12">
        <InfoRows rows={FACILITIES.map((item) => ({ label: item.title, children: item.desc }))} />
      </PageSection>

      <PageSection
        id="payment-heading"
        title="입금과 확인"
        tone="warm"
        lead={
          <p className="font-semibold text-foreground">
            여월농장은 전화나 문자로 입금을 요구하지 않습니다.
          </p>
        }
      >
        <InfoRows
          rows={[
            { label: '방식', children: '계좌이체만 받습니다. 카드는 받지 않습니다.' },
            {
              label: '계좌',
              children: `구획을 고르시면 화면에 나옵니다. 구획 위치에 따라 예금주가 다릅니다(${holders.join(' 또는 ')}).`,
            },
            {
              label: '입금자명',
              children: '가꾸실 분 이름 뒤에 구획 번호를 붙입니다. 예: 홍길동27',
            },
            {
              label: '입금 기한',
              children:
                '신청한 날을 포함해 3일째 밤 12시까지입니다. 지나면 자리가 풀릴 수 있습니다.',
            },
            {
              label: '확인',
              children: (
                <>
                  2월 1일부터 3일까지는 오전 10시부터 밤 10시까지 한 시간마다, 그 뒤에는 매일 밤
                  9시에 확인합니다. 확인되면 &lsquo;내 텃밭&rsquo;이 &lsquo;확정&rsquo;으로
                  바뀝니다. 문자는 따로 보내 드리지 않습니다.
                </>
              ),
            },
            {
              label: '환불',
              children: (
                <>
                  {faqRefundAnswer(season)}{' '}
                  <Link href="/terms" className="text-brand-700 underline underline-offset-4">
                    이용약관
                  </Link>
                </>
              ),
            },
          ]}
        />
        <div className="mt-10 flex flex-wrap gap-3">
          <ApplyButton />
          <LinkButton href="/faq" variant="outline" size="lg">
            자주 묻는 질문
          </LinkButton>
        </div>
      </PageSection>
    </>
  )
}
