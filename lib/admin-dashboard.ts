/**
 * 어드민 대시보드: 접수 상태, 처리할 일 개수, 구획·신청 숫자, 거래내역 반영 상태.
 * 처리할 일은 각 화면이 보여 주는 것과 같은 기준으로 센다(입금 대조, 신청 관리, 전화 요청).
 *
 * 참고: docs/02-design/features/site-renewal-2027.design.md 10.3
 */
import { and, eq, sql } from 'drizzle-orm'

import { applications, plots } from '@/db/schema'
import type { DbReader } from '@/db/types'
import { getBankOverview, type SyncView } from '@/lib/bank/overview'
import { getCallbackBoard } from '@/lib/callbacks'
import type { ApplicationStatus, PlotStatus } from '@/lib/schemas/application'
import { readSeason, type Season } from '@/lib/season'

export type DashboardTodoKey =
  | 'unmatched'
  | 'wrongAccount'
  | 'releasable'
  | 'refundDue'
  | 'callbackOperator'
  | 'callbackTargets'

export interface DashboardTodo {
  key: DashboardTodoKey
  label: string
  count: number
  href: string
}

export interface Dashboard {
  season: Season
  plots: Record<PlotStatus, number>
  totalPlots: number
  applications: Record<ApplicationStatus, number>
  syncs: SyncView[]
  /** 하루 넘게 거래내역을 받지 못한 계좌가 있다 (입금 대조 화면과 같은 기준) */
  warnStale: boolean
  todos: DashboardTodo[]
}

export async function getDashboard(
  db: DbReader,
  now: Date = new Date()
): Promise<Dashboard> {
  const season = await readSeason(db, now)

  const plotRows = await db
    .select({ status: plots.status, count: sql<number>`count(*)` })
    .from(plots)
    .where(eq(plots.seasonYear, season.seasonYear))
    .groupBy(plots.status)
    .all()
  const plotCounts: Record<PlotStatus, number> = {
    AVAILABLE: 0,
    HELD: 0,
    CONFIRMED: 0,
    BLOCKED: 0,
  }
  for (const row of plotRows) plotCounts[row.status] = Number(row.count)

  const appRows = await db
    .select({ status: applications.status, count: sql<number>`count(*)` })
    .from(applications)
    .where(eq(applications.seasonYear, season.seasonYear))
    .groupBy(applications.status)
    .all()
  const appCounts: Record<ApplicationStatus, number> = {
    PENDING_PAYMENT: 0,
    CONFIRMED: 0,
    RELEASED: 0,
    CANCELLED: 0,
  }
  for (const row of appRows) appCounts[row.status] = Number(row.count)

  const refundDue = await db
    .select({ count: sql<number>`count(*)` })
    .from(applications)
    .where(
      and(
        eq(applications.seasonYear, season.seasonYear),
        eq(applications.refundStatus, 'DUE')
      )
    )
    .get()

  const bank = await getBankOverview(db, now)
  const callbacks = await getCallbackBoard(db)

  const todos: DashboardTodo[] = [
    {
      key: 'unmatched',
      label: '맞추지 못한 입금',
      count: bank.unmatched.length,
      href: '/admin/bank#unmatched',
    },
    {
      key: 'wrongAccount',
      label: '다른 계좌로 들어온 입금',
      count: bank.wrongAccount.length,
      href: '/admin/bank#wrong-account',
    },
    {
      key: 'releasable',
      label: '해제할 수 있는 기한 지난 신청',
      count: bank.overdue.filter((row) => row.state === 'RELEASABLE').length,
      href: '/admin/bank#overdue',
    },
    {
      key: 'refundDue',
      label: '환불할 것',
      count: Number(refundDue?.count ?? 0),
      href: '/admin/applications?view=refund',
    },
    {
      key: 'callbackOperator',
      label: '직접 회신할 전화',
      count: callbacks.needsOperator.length,
      href: '/admin/callbacks',
    },
    {
      key: 'callbackTargets',
      label: '오늘 요청문에 넣을 전화',
      count: callbacks.targets.length,
      href: '/admin/callbacks',
    },
  ]

  return {
    season,
    plots: plotCounts,
    totalPlots: Object.values(plotCounts).reduce((sum, n) => sum + n, 0),
    applications: appCounts,
    syncs: bank.syncs,
    warnStale: bank.warnStale,
    todos,
  }
}
