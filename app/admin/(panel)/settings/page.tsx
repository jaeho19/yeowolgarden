/**
 * /admin/settings — 설정: 접수 스위치, 접수 시작 시각, 환불 마감일, 개장일.
 *
 * 참고: docs/02-design/features/site-renewal-2027.design.md 4.1, 10.3
 */
import { RecruitmentToggle } from '@/components/admin/RecruitmentToggle'
import { SeasonScheduleForm } from '@/components/admin/SeasonScheduleForm'
import { db } from '@/lib/db'
import { formatDateTimeKo } from '@/lib/deadline'
import { isoToKstLocal } from '@/lib/schemas/admin'
import { readSeason } from '@/lib/season'

export const dynamic = 'force-dynamic'

export default async function SettingsPage() {
  const now = new Date()
  const season = await readSeason(db, now)
  const opensAt = season.recruitment.opensAt

  let statusLine = '지금은 신청을 받지 않습니다.'
  if (season.recruitment.open) statusLine = '접수 중입니다.'
  else if (season.recruitmentSwitch && opensAt && now.getTime() < Date.parse(opensAt)) {
    statusLine = `${formatDateTimeKo(new Date(opensAt))}부터 받습니다.`
  } else if (season.recruitmentSwitch && !opensAt) {
    statusLine = '접수 시작 시각이 없어 받지 않습니다. 아래에서 넣어 주세요.'
  }

  return (
    <div className="mx-auto max-w-3xl px-4 py-8 sm:px-6 lg:px-8">
      <header className="mb-6">
        <p className="text-sm font-medium text-muted-foreground">{`${season.seasonYear} 시즌`}</p>
        <h1 className="mt-1 font-heading text-2xl font-bold sm:text-3xl">설정</h1>
      </header>

      <div className="space-y-6">
        <RecruitmentToggle
          key={String(season.recruitmentSwitch)}
          initialOpen={season.recruitmentSwitch}
          statusLine={statusLine}
        />
        <SeasonScheduleForm
          initialOpensAt={opensAt ? isoToKstLocal(opensAt) : ''}
          initialSeasonOpenDate={season.seasonOpenDate ?? ''}
          initialRefundDeadline={season.refundDeadline ?? ''}
        />
      </div>
    </div>
  )
}
