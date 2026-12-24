/**
 * /admin/plots — 구획 현황.
 * 지도에서 구획을 눌러 누가 잡고 있는지 보고, 잠그기(준비 중)·풀기, 메모를 한다.
 * ?plot=27 이면 그 구획을 골라 둔다.
 *
 * 참고: docs/02-design/features/site-renewal-2027.design.md 10.2, 10.3
 */
import { AdminPlotBoard } from '@/components/admin/plots/AdminPlotBoard'
import { listAdminPlots } from '@/lib/admin-plots'
import { db } from '@/lib/db'
import { readSeason } from '@/lib/season'
import { parsePlotParam } from '@/lib/site-data'

export const dynamic = 'force-dynamic'

export default async function AdminPlotsPage({
  searchParams,
}: {
  searchParams: Promise<{ [key: string]: string | string[] | undefined }>
}) {
  const params = await searchParams
  const season = await readSeason(db)
  const plots = await listAdminPlots(db, season.seasonYear)

  return (
    <div className="mx-auto max-w-5xl px-4 py-8 sm:px-6 lg:px-8">
      <header className="mb-6">
        <p className="text-sm font-medium text-muted-foreground">
          {`${season.seasonYear} 시즌`}
        </p>
        <h1 className="mt-1 font-heading text-2xl font-bold sm:text-3xl">구획 현황</h1>
        <p className="mt-1 max-w-2xl text-sm leading-relaxed text-muted-foreground">
          구획을 누르면 신청한 분이 나옵니다. 아직 쓸 수 없는 구획은 잠가 두면
          공개 화면에 &lsquo;준비 중&rsquo;으로 나오고 아무도 신청하지 못합니다.
        </p>
      </header>

      {plots.length === 0 ? (
        <p className="text-base text-muted-foreground">
          구획이 없습니다. <code>pnpm db:seed</code>를 실행하세요.
        </p>
      ) : (
        <AdminPlotBoard
          plots={plots}
          initialSelected={parsePlotParam(params.plot)}
        />
      )}
    </div>
  )
}
