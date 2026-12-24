/**
 * /admin — 대시보드.
 * 접수 상태, 처리할 일 개수(누르면 그 화면으로), 구획·신청 숫자, 거래내역 반영 상태를 한 화면에 보인다.
 *
 * 참고: docs/02-design/features/site-renewal-2027.design.md 10.3
 */
import type { ReactNode } from 'react'
import Link from 'next/link'

import { getDashboard } from '@/lib/admin-dashboard'
import { CORPS } from '@/lib/corps'
import { db } from '@/lib/db'
import { formatDateKo, formatDateTimeKo, parseKstDate } from '@/lib/deadline'
import type { Season } from '@/lib/season'
import {
  APPLICATION_STATUS_LABEL,
  PLOT_STATUS_LABEL,
  type ApplicationStatus,
  type PlotStatus,
} from '@/lib/schemas/application'
import { cn } from '@/lib/utils'

export const dynamic = 'force-dynamic'

const LINK = 'text-base text-brand-700 underline underline-offset-4'
const PLOT_ORDER: PlotStatus[] = ['AVAILABLE', 'HELD', 'CONFIRMED', 'BLOCKED']
const APP_ORDER: ApplicationStatus[] = ['PENDING_PAYMENT', 'CONFIRMED', 'RELEASED', 'CANCELLED']

function recruitmentLine(season: Season, now: Date): string {
  if (season.recruitment.open) return '접수 중입니다.'
  if (!season.recruitmentSwitch) return '접수가 꺼져 있습니다.'
  const opensAt = season.recruitment.opensAt
  if (opensAt && now.getTime() < Date.parse(opensAt)) {
    return `접수 스위치는 켜져 있습니다. ${formatDateTimeKo(new Date(opensAt))}부터 받습니다.`
  }
  return '접수 스위치는 켜져 있지만 시작 시각을 읽을 수 없어 받지 않습니다. 설정을 확인해 주세요.'
}

function Card({
  title,
  children,
  link,
}: {
  title: string
  children: ReactNode
  link?: { href: string; label: string }
}) {
  return (
    <section className="rounded-md border border-border bg-card p-4 sm:p-6">
      <h2 className="text-lg font-semibold text-foreground">{title}</h2>
      <div className="mt-3">{children}</div>
      {link && (
        <Link href={link.href} className={cn(LINK, 'mt-4 inline-block')}>
          {link.label}
        </Link>
      )}
    </section>
  )
}

function Counts<K extends string>({
  order,
  counts,
  labels,
}: {
  order: K[]
  counts: Record<K, number>
  labels: Record<K, string>
}) {
  return (
    <ul className="grid grid-cols-2 gap-3 sm:grid-cols-4">
      {order.map((key) => (
        <li key={key} className="rounded-md border border-border p-3">
          <p className="text-sm text-muted-foreground">{labels[key]}</p>
          <p className="mt-1 text-2xl font-bold tabular-nums">{counts[key]}</p>
        </li>
      ))}
    </ul>
  )
}

export default async function AdminDashboardPage() {
  const now = new Date()
  const dash = await getDashboard(db, now)
  const { season } = dash
  const opening = season.seasonOpenDate ? parseKstDate(season.seasonOpenDate) : null
  const refundDeadline = season.refundDeadline ? parseKstDate(season.refundDeadline) : null
  const busy = dash.todos.some((todo) => todo.count > 0)
  const totalApps = Object.values(dash.applications).reduce((sum, n) => sum + n, 0)

  return (
    <div className="mx-auto max-w-5xl px-4 py-8 sm:px-6 lg:px-8">
      <header className="mb-8">
        <p className="text-sm font-medium text-muted-foreground">{`${season.seasonYear} 시즌`}</p>
        <h1 className="mt-1 font-heading text-2xl font-bold sm:text-3xl">대시보드</h1>
      </header>

      <div className="space-y-6">
        <Card title="접수" link={{ href: '/admin/settings', label: '설정' }}>
          <p className="text-base text-foreground">{recruitmentLine(season, now)}</p>
          <p className="mt-1 text-base text-muted-foreground">
            {refundDeadline
              ? `환불 마감일 ${formatDateKo(refundDeadline)}`
              : '환불 마감일이 아직 설정되지 않았습니다. 약관에 나오는 날짜이니 설정에 넣어 주세요.'}
          </p>
          <p className="mt-1 text-base text-muted-foreground">
            {opening
              ? `개장일 ${formatDateKo(opening)}`
              : '개장일이 아직 설정되지 않았습니다. 정해지면 설정에 넣어 주세요.'}
          </p>
        </Card>

        <Card title="처리할 일">
          {!busy && (
            <p className="mb-3 text-base text-foreground">지금 처리할 일이 없습니다.</p>
          )}
          <ul className="divide-y divide-border">
            {dash.todos.map((todo) => (
              <li key={todo.key}>
                <Link
                  href={todo.href}
                  className={cn(
                    'flex min-h-12 items-center justify-between gap-4 py-2 text-base',
                    todo.count > 0
                      ? 'font-semibold text-foreground'
                      : 'text-muted-foreground'
                  )}
                >
                  <span>{todo.label}</span>
                  <span className="tabular-nums">{`${todo.count}건`}</span>
                </Link>
              </li>
            ))}
          </ul>
        </Card>

        <Card
          title={`구획 ${dash.totalPlots}개`}
          link={{ href: '/admin/plots', label: '구획 현황 보기' }}
        >
          <Counts order={PLOT_ORDER} counts={dash.plots} labels={PLOT_STATUS_LABEL} />
        </Card>

        <Card title="거래내역 반영" link={{ href: '/admin/bank', label: '입금 대조 보기' }}>
          {dash.warnStale && (
            <p
              role="alert"
              className="mb-4 rounded-md border border-destructive/40 bg-destructive/10 p-4 text-base leading-relaxed text-foreground"
            >
              거래내역 미반영: 하루 넘게 거래내역을 받지 못한 계좌가 있습니다.
              운영자 PC가 켜져 있는지 확인해 주세요.
            </p>
          )}
          <ul className="space-y-2 text-base text-foreground">
            {dash.syncs.map((sync) => (
              <li key={sync.corp}>
                {`${CORPS[sync.corp].label} 계좌 · `}
                {sync.lastOk
                  ? `마지막 반영 ${formatDateTimeKo(new Date(sync.lastOk.fetchedAt))}`
                  : '아직 반영한 적이 없습니다'}
              </li>
            ))}
          </ul>
        </Card>

        <Card
          title={`신청 ${totalApps}건`}
          link={{ href: '/admin/applications', label: '신청 관리 보기' }}
        >
          <Counts
            order={APP_ORDER}
            counts={dash.applications}
            labels={APPLICATION_STATUS_LABEL}
          />
        </Card>
      </div>
    </div>
  )
}
