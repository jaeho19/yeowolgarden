import { LinkButton } from '@/components/public/LinkButton'
import { SeasonDates, splitDate } from '@/components/public/SeasonDates'
import { Steps } from '@/components/public/Steps'
import { formatDateTimeKo } from '@/lib/deadline'
import type { Recruitment } from '@/lib/recruitment'
import { seasonSchedule, type SeasonLike } from '@/lib/season-calendar'

/**
 * 홈 참여 신청 — 왼쪽에 언제부터 받는지, 오른쪽에 날짜 넷과 신청 순서.
 * 접수 상태와 날짜는 어드민 설정에서 읽는다. 신청 방법은 가이드라인 2장의 순서다.
 */
const STEPS = [
  '카카오나 구글로 로그인합니다.',
  '지도에서 빈 자리를 고릅니다.',
  '이름과 휴대폰 번호를 적습니다.',
  '화면에 나온 계좌로 신청한 날을 포함해 3일째 밤 12시까지 입금합니다.',
]

/** 표제. 한 줄씩 */
function headingOf(recruitment: Recruitment, now: Date): string[] {
  if (recruitment.open) return ['지금', '신청을 받고 있습니다.']
  if (recruitment.opensAt && now.getTime() < Date.parse(recruitment.opensAt)) {
    const [day, time] = splitDate(formatDateTimeKo(new Date(recruitment.opensAt)))
    return [day, `${time}부터`, '신청을 받습니다.'].filter(Boolean)
  }
  return ['지금은', '신청을 받지 않습니다.']
}

export function RecruitmentNotice({ season, now }: { season: SeasonLike; now: Date }) {
  return (
    <section className="bg-secondary py-16 lg:py-26" aria-labelledby="recruitment-notice-heading">
      <div className="mx-auto grid max-w-7xl gap-12 px-4 sm:px-6 lg:grid-cols-[minmax(0,5fr)_minmax(0,7fr)] lg:items-start lg:gap-18 lg:px-8">
        <div>
          <p className="text-sm font-semibold text-brand-700">{`${season.seasonYear} 시즌 참여 신청`}</p>
          <h2
            id="recruitment-notice-heading"
            className="mt-3 font-heading text-[clamp(2rem,3.4vw,2.875rem)] font-bold leading-[1.26] tracking-[-0.015em] text-foreground"
          >
            {headingOf(season.recruitment, now).map((line) => (
              <span key={line} className="block">
                {line}
              </span>
            ))}
          </h2>
          <p className="mt-6 max-w-[36em] text-base leading-relaxed text-pretty text-muted-foreground">
            신청은 홈페이지에서만 받습니다. 지도에서 빈 자리를 직접 고르고, 한 분이 한 구획을 맡아 가꾸십니다. 먼저 고르신 분이 그 자리를 가꾸십니다.
          </p>
          <LinkButton href="/plots" variant="outline" size="lg" className="mt-8">
            참여 안내 자세히 →
          </LinkButton>
        </div>

        <div>
          <SeasonDates schedule={seasonSchedule(season)} />
          <Steps steps={STEPS} className="mt-10 border-t border-[oklch(0.85_0.02_90)] pt-8 lg:mt-14 lg:pt-10" />
        </div>
      </div>
    </section>
  )
}
