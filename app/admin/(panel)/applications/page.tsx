/**
 * /admin/applications — 신청 관리.
 * 이번 시즌 신청 목록, 걸러 보기·찾기, 어드민 취소(환불 대상 표시), 환불 완료.
 * 신청은 홈페이지에서만 받는다. 어드민은 신청을 넣지 않는다(운영자, 2026-12-08).
 *
 * ?view=refund 처럼 걸러 보기를, ?q=27 처럼 찾을 말을 주소로 받는다 (대시보드·구획 현황에서 온다).
 *
 * 참고: docs/02-design/features/site-renewal-2027.design.md 10.3
 */
import { ApplicationList } from '@/components/admin/applications/ApplicationList'
import { parseView } from '@/components/admin/applications/views'
import { listAdminApplications } from '@/lib/admin-applications'
import { db } from '@/lib/db'
import { readSeason } from '@/lib/season'

export const dynamic = 'force-dynamic'

const first = (value: string | string[] | undefined) =>
  (Array.isArray(value) ? value[0] : value) ?? ''

export default async function AdminApplicationsPage({
  searchParams,
}: {
  searchParams: Promise<{ [key: string]: string | string[] | undefined }>
}) {
  const params = await searchParams
  const view = parseView(first(params.view))
  const query = first(params.q).slice(0, 40)

  const now = new Date()
  const season = await readSeason(db, now)
  const items = await listAdminApplications(db, season.seasonYear)

  return (
    <div className="mx-auto max-w-5xl px-4 py-8 sm:px-6 lg:px-8">
      <header className="mb-8">
        <div>
          <p className="text-sm font-medium text-muted-foreground">
            {`${season.seasonYear} 시즌`}
          </p>
          <h1 className="mt-1 font-heading text-2xl font-bold sm:text-3xl">신청 관리</h1>
          <p className="mt-1 max-w-2xl text-sm leading-relaxed text-muted-foreground">
            이번 시즌 신청입니다. 확정 뒤에 취소를 원하는 분이 있을 때 씁니다. 신청은
            홈페이지에서만 받습니다. 입금 확인과 기한 지난 신청의 해제는 &lsquo;입금
            대조&rsquo;에서 합니다.
          </p>
        </div>
      </header>

      <ApplicationList
        key={`${view}|${query}`}
        items={items}
        refundDeadline={season.refundDeadline}
        now={now.getTime()}
        initialQuery={query}
        initialView={view}
      />
    </div>
  )
}
