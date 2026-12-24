/**
 * 입금 대조가 트랜잭션 안에서 쓰는 조각들. 구획과 신청은 항상 함께 바뀐다.
 *
 *   입금대조 구획 HELD → CONFIRMED        신청 PENDING_PAYMENT → CONFIRMED
 *   되살리기 구획 AVAILABLE → CONFIRMED   신청 RELEASED → CONFIRMED
 *
 * 참고: docs/02-design/features/site-renewal-2027.design.md 4.2
 */
import { createId } from '@paralleldrive/cuid2'
import { and, eq, ne } from 'drizzle-orm'

import { applications, auditLogs, plots } from '@/db/schema'
import type { AppTx, DbReader } from '@/db/types'
import type { MatchApplication } from '@/lib/bank/match'
import { claimConflictOf } from '@/lib/claims'
import { DomainError } from '@/lib/errors'

/** 누가 했는지. audit_logs.actor 에 적는다 */
export type Actor = 'system:bank' | 'admin'

export interface SettleOptions {
  actor: Actor
  /** 대조가 맞췄는지(AUTO) 운영자가 했는지(ADMIN) */
  by: 'AUTO' | 'ADMIN'
  /** 근거가 된 입금 행. 입금 없이 되살릴 때는 null */
  bankTransactionId: string | null
  now: Date
}

/** audit_logs 에 넣을 한 줄. payload 에 이름·입금자명을 넣지 않는다 */
export function auditRow(
  action: string,
  targetType: 'Application' | 'BankTransaction',
  targetId: string,
  actor: Actor,
  payload: Record<string, unknown>,
  now: Date
) {
  return {
    id: createId(),
    action,
    targetType,
    targetId,
    payload: JSON.stringify(payload),
    actor,
    createdAt: now,
  }
}

/** 대조에 쓰는 신청 목록: 이번 시즌의 입금 대기·확정·해제. 구획 번호 순이다 */
export async function loadMatchApplications(
  db: DbReader,
  seasonYear: number
): Promise<MatchApplication[]> {
  const rows = await db
    .select({
      id: applications.id,
      status: applications.status,
      plotNumber: applications.plotNumber,
      corp: plots.corp,
      applicantName: applications.applicantName,
      altDepositorName: applications.altDepositorName,
      depositorName: applications.depositorName,
      amountKrw: applications.amountKrw,
    })
    .from(applications)
    .innerJoin(plots, eq(plots.id, applications.plotId))
    .where(
      and(
        eq(applications.seasonYear, seasonYear),
        ne(applications.status, 'CANCELLED')
      )
    )
    .orderBy(applications.plotNumber, applications.createdAt)
    .all()
  return rows.flatMap((row) =>
    row.status === 'CANCELLED' ? [] : [{ ...row, status: row.status }]
  )
}

/**
 * 입금 대기 → 확정. 구획도 HELD → CONFIRMED 로 바뀐다.
 * 입금 대기가 아니면 아무것도 바꾸지 않고 null 을 돌려준다.
 */
export async function confirmInTx(
  tx: AppTx,
  applicationId: string,
  options: SettleOptions
): Promise<{ plotNumber: number } | null> {
  const confirmed = await tx
    .update(applications)
    .set({ status: 'CONFIRMED', confirmedAt: options.now })
    .where(
      and(
        eq(applications.id, applicationId),
        eq(applications.status, 'PENDING_PAYMENT')
      )
    )
    .returning({
      plotId: applications.plotId,
      plotNumber: applications.plotNumber,
    })
  if (confirmed.length === 0) return null
  const [{ plotId, plotNumber }] = confirmed

  const plot = await tx
    .update(plots)
    .set({ status: 'CONFIRMED', updatedAt: options.now })
    .where(
      and(
        eq(plots.id, plotId),
        eq(plots.status, 'HELD'),
        eq(plots.applicationId, applicationId)
      )
    )
    .returning({ id: plots.id })
  // 입금 대기 신청은 반드시 구획을 잡고 있다. 아니면 되돌리고 멈춘다
  if (plot.length === 0) {
    throw new Error(`구획 ${plotNumber} 이 신청 ${applicationId} 의 것이 아니다`)
  }

  await tx.insert(auditLogs).values(
    auditRow(
      'CONFIRM_PAYMENT',
      'Application',
      applicationId,
      options.actor,
      {
        plotNumber,
        bankTransactionId: options.bankTransactionId,
        by: options.by,
      },
      options.now
    )
  )
  return { plotNumber }
}

/**
 * 해제 → 확정 (되살리기). 해제 뒤 늦게 입금했고 자리가 아직 비어 있을 때 쓴다.
 * 되살리면 놓친 횟수에서 빠진다 (횟수는 상태로 센다).
 *
 * 오류: NOT_FOUND, NOT_RELEASED, PLOT_NOT_AVAILABLE, APPLICANT_HAS_ACTIVE
 */
export async function reviveInTx(
  tx: AppTx,
  applicationId: string,
  options: SettleOptions
): Promise<{ plotNumber: number }> {
  const app = await tx
    .select({
      status: applications.status,
      plotId: applications.plotId,
      plotNumber: applications.plotNumber,
    })
    .from(applications)
    .where(eq(applications.id, applicationId))
    .get()
  if (!app) throw new DomainError('NOT_FOUND', '없는 신청입니다.')
  if (app.status !== 'RELEASED') throw new DomainError('NOT_RELEASED')

  const taken = await tx
    .update(plots)
    .set({ status: 'CONFIRMED', applicationId, updatedAt: options.now })
    .where(and(eq(plots.id, app.plotId), eq(plots.status, 'AVAILABLE')))
    .returning({ id: plots.id })
  if (taken.length === 0) throw new DomainError('PLOT_NOT_AVAILABLE')

  try {
    await tx
      .update(applications)
      .set({ status: 'CONFIRMED', confirmedAt: options.now })
      .where(
        and(eq(applications.id, applicationId), eq(applications.status, 'RELEASED'))
      )
  } catch (error) {
    // 그새 다른 구획을 신청했으면 회원당·번호당 1건 제약에 걸린다.
    // 여기서 던지면 트랜잭션이 되돌려져 위에서 잡은 구획도 풀린다
    throw claimConflictOf(error) ? new DomainError('APPLICANT_HAS_ACTIVE') : error
  }

  await tx.insert(auditLogs).values(
    auditRow(
      'REVIVE_APPLICATION',
      'Application',
      applicationId,
      options.actor,
      {
        plotNumber: app.plotNumber,
        bankTransactionId: options.bankTransactionId,
      },
      options.now
    )
  )
  return { plotNumber: app.plotNumber }
}
