import { ApplyButton } from '@/components/public/ApplyButton'
import { FarmPanorama } from '@/components/public/FarmPanorama'
import { LinkButton } from '@/components/public/LinkButton'
import { PRICE_BY_PYEONG, PLOT_SIZES, formatManwon } from '@/lib/pricing'
import { seasonMonthsLabel, type SeasonLike } from '@/lib/season-calendar'
import { SITE_PLOTS } from '@/lib/site-data'

/**
 * 홈 첫 화면 — 왼쪽 글, 오른쪽 농장 전경(운영자가 고른 '나'안, 2026-12-24).
 *
 * 그림 아래 연초록 면은 아래 '역에서 걸어오는 길' 구역과 같은 색이라 ㄱ자로 이어진다.
 * 휴대폰에서는 그림이 위, 글이 아래다. 버튼은 화면 아래에 늘 있으므로 숨긴다.
 * 시즌·규모·체험비는 설정·도형 파일·금액 상수에서 읽는다(설계 11장).
 */
export function Hero({ season }: { season: SeasonLike }) {
  const facts = [
    { label: '시즌', lines: [seasonMonthsLabel(season)] },
    {
      label: '규모',
      lines: [`${SITE_PLOTS.length}구획`, PLOT_SIZES.map((size) => `${size}평`).join('·')],
    },
    {
      label: '체험비',
      lines: PLOT_SIZES.map((size) => `${size}평 ${formatManwon(PRICE_BY_PYEONG[size])}`),
    },
  ]

  return (
    <section
      className="flex flex-col lg:bleed-split lg:[--split-media:42rem] lg:[--split-text:34rem] lg:h-[clamp(38rem,calc(100svh-7rem),52rem)] lg:grid-rows-[minmax(0,1fr)]"
      aria-labelledby="hero-heading"
    >
      <FarmPanorama className="order-first bg-brand-50 pb-5 lg:order-none lg:col-[3/5] lg:row-start-1 lg:pb-3" />

      <div className="flex flex-col justify-center px-4 pt-8 pb-12 sm:px-6 lg:col-start-2 lg:row-start-1 lg:px-0 lg:py-0 lg:pr-6">
        <p className="text-sm font-semibold text-brand-700">
          {`여월농장 · ${season.seasonYear} 시즌`}
        </p>
        <h1
          id="hero-heading"
          className="mt-3 font-heading text-display font-bold leading-[1.18] tracking-[-0.015em] text-foreground"
        >
          멀리 가지 않아도
          <br />
          자연을 느낀다
        </h1>
        <p className="mt-5 max-w-[24em] sm:max-w-[22.5em] text-base leading-relaxed text-pretty text-foreground sm:text-lg">
          흙을 만지고 작물을 기르며 쉬어 가는 치유 텃밭입니다. 차가 없어도 올 수 있고, 반나절이면 충분합니다.
        </p>

        <div className="mt-8 hidden gap-3 md:flex">
          <ApplyButton />
          <LinkButton href="/my" variant="outline" size="lg">
            내 텃밭
          </LinkButton>
        </div>

        <dl className="mt-7 flex flex-wrap justify-between gap-x-6 gap-y-3 sm:justify-start sm:gap-x-12 md:mt-10">
          {facts.map((fact) => (
            <div key={fact.label}>
              <dt className="text-sm text-muted-foreground">{fact.label}</dt>
              {fact.lines.map((line) => (
                <dd key={line} className="text-base font-semibold text-foreground">
                  {line}
                </dd>
              ))}
            </div>
          ))}
        </dl>
      </div>
    </section>
  )
}
