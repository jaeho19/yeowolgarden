/**
 * 어드민의 구획 현황: 구획 목록(잡고 있는 신청과 함께), 잠그기·풀기·메모.
 *
 *   잠그기   구획 AVAILABLE → BLOCKED ('준비 중'. 아무도 신청할 수 없다)
 *   풀기     구획 BLOCKED → AVAILABLE
 *
 * 신청이 있는 구획은 잠그지 않는다. 신청을 먼저 취소한다.
 * 메모는 어드민에만 보인다 (공개 상태 응답에는 번호와 상태 글자만 있다).
 * 변경 기록에 메모 글은 넣지 않는다.
 *
 * 참고: docs/02-design/features/site-renewal-2027.design.md 9.2, 10.2
 */
import { createId } from '@paralleldrive/cuid2'
import { and, eq } from 'drizzle-orm'

import { applications, auditLogs, plots } from '@/db/schema'
import type { AppDb, DbReader } from '@/db/types'
import type { CorpKey } from '@/lib/corps'
import { DomainError } from '@/lib/errors'
import type { PlotPatch } from '@/lib/schemas/admin'
import type { ApplicationStatus, PlotStatus } from '@/lib/schemas/application'
import { writeTx } from '@/lib/write-tx'

export interface AdminPlotView {
  id: string
  plotNumber: number
  zone: number
  parcel: string
  corp: CorpKey
  status: PlotStatus
  notes: string | null
  /** 이 구획을 잡고 있는 신청. 날짜는 ms */
  application: {
    id: string
    applicantName: string
    applicantPhone: string
    status: ApplicationStatus
    paymentDueAt: number
  } | null
}

export async function listAdminPlots(
  db: DbReader,
  seasonYear: number
): Promise<AdminPlotView[]> {
  const rows = await db
    .select({
      plot: plots,
      appId: applications.id,
      applicantName: applications.applicantName,
      applicantPhone: applications.applicantPhone,
      appStatus: applications.status,
      paymentDueAt: applications.paymentDueAt,
    })
    .from(plots)
    .leftJoin(applications, eq(applications.id, plots.applicationId))
    .where(eq(plots.seasonYear, seasonYear))
    .orderBy(plots.plotNumber)
    .all()

  return rows.map((row) => ({
    id: row.plot.id,
    plotNumber: row.plot.plotNumber,
    zone: row.plot.zone,
    parcel: row.plot.parcel,
    corp: row.plot.corp,
    status: row.plot.status,
    notes: row.plot.notes,
    application:
      row.appId && row.applicantName && row.applicantPhone && row.appStatus && row.paymentDueAt
        ? {
            id: row.appId,
            applicantName: row.applicantName,
            applicantPhone: row.applicantPhone,
            status: row.appStatus,
            paymentDueAt: row.paymentDueAt.getTime(),
          }
        : null,
  }))
}

/**
 * 구획을 잠그거나 풀고 메모를 고친다. 같은 일을 두 번 해도 결과는 같다.
 *
 * 오류: NOT_FOUND, PLOT_IN_USE
 */
export async function updatePlot(
  db: AppDb,
  plotId: string,
  patch: PlotPatch,
  now: Date = new Date()
): Promise<{ plotNumber: number; status: PlotStatus; notes: string | null }> {
  return writeTx(db, async (tx) => {
    const plot = await tx.select().from(plots).where(eq(plots.id, plotId)).get()
    if (!plot) throw new DomainError('NOT_FOUND', '없는 구획입니다.')

    if (patch.blocked === true && plot.status !== 'BLOCKED') {
      const locked = await tx
        .update(plots)
        .set({ status: 'BLOCKED', updatedAt: now })
        .where(and(eq(plots.id, plotId), eq(plots.status, 'AVAILABLE')))
        .returning({ id: plots.id })
      if (locked.length === 0) throw new DomainError('PLOT_IN_USE')
    }
    if (patch.blocked === false && plot.status === 'BLOCKED') {
      await tx
        .update(plots)
        .set({ status: 'AVAILABLE', updatedAt: now })
        .where(and(eq(plots.id, plotId), eq(plots.status, 'BLOCKED')))
    }
    if (patch.notes !== undefined) {
      await tx
        .update(plots)
        .set({ notes: patch.notes, updatedAt: now })
        .where(eq(plots.id, plotId))
    }

    const after = await tx
      .select({ status: plots.status, notes: plots.notes })
      .from(plots)
      .where(eq(plots.id, plotId))
      .get()
    if (!after) throw new DomainError('NOT_FOUND', '없는 구획입니다.')

    const payload: Record<string, unknown> = { plotNumber: plot.plotNumber }
    if (patch.blocked !== undefined) payload.blocked = patch.blocked
    payload.notesChanged = patch.notes !== undefined
    await tx.insert(auditLogs).values({
      id: createId(),
      action: 'UPDATE_PLOT',
      targetType: 'Plot',
      targetId: plotId,
      payload: JSON.stringify(payload),
      actor: 'admin',
      createdAt: now,
    })

    return { plotNumber: plot.plotNumber, status: after.status, notes: after.notes }
  })
}
