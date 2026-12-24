/**
 * 임시 확보, 본인 취소, 실제 입금자명. 구획과 신청은 항상 한 트랜잭션에서 함께 바뀐다.
 *
 *   신청     구획 AVAILABLE → HELD     신청 (없음) → PENDING_PAYMENT
 *   본인취소 구획 HELD → AVAILABLE     신청 PENDING_PAYMENT → CANCELLED (USER)
 *
 * 구획은 조건부 UPDATE(WHERE status = 'AVAILABLE')로 잡는다. 0행이면 다른 사람이 먼저다.
 * 회원당·번호당 1건은 applications 의 부분 유니크 인덱스가 한 번 더 막는다.
 *
 * 참고: docs/02-design/features/site-renewal-2027.design.md 3.2, 4.2, 6.2, 6.4
 */
import { createId } from '@paralleldrive/cuid2'
import { and, desc, eq, sql } from 'drizzle-orm'

import { applications, auditLogs, plots, type Application } from '@/db/schema'
import type { AppDb, AppTx, DbReader } from '@/db/types'
import type { CorpKey } from '@/lib/corps'
import { paymentDueAt } from '@/lib/deadline'
import { DomainError } from '@/lib/errors'
import { priceOf } from '@/lib/pricing'
import { depositorNameFor } from '@/lib/schemas/application'
import { readSeason } from '@/lib/season'
import { plotPyeongOf } from '@/lib/site-data'
import { writeTx } from '@/lib/write-tx'

/**
 * 해제와 본인 취소가 이 횟수에 이르면 온라인 재신청을 막는다.
 * 문의가 오면 운영자가 어드민에서 풀어 준다(allowReapply, 운영자 2026-12-08).
 */
export const MAX_MISSED_CLAIMS = 2

/**
 * 놓친 신청인가: 기한이 지나 해제됐거나 본인이 취소했고, 운영자가 재신청을 허용하지 않은 것.
 * 운영자가 한 취소는 세지 않는다.
 */
export function isMissedClaim(row: {
  status: Application['status']
  cancelledBy: Application['cancelledBy']
  missedWaivedAt: Date | null
}): boolean {
  if (row.missedWaivedAt !== null) return false
  return row.status === 'RELEASED' || (row.status === 'CANCELLED' && row.cancelledBy === 'USER')
}

export interface ClaimInput {
  userId: string
  plotNumber: number
  /** applyInputSchema 를 거친 이름 */
  name: string
  /** 숫자만 남긴 휴대폰 번호 */
  phone: string
}

export interface ClaimResult {
  applicationId: string
  plotNumber: number
  paymentDueAt: Date
}

export interface MyApplication {
  application: Application
  zone: number
  corp: CorpKey
}

interface ActiveApplication {
  id: string
  status: Application['status']
  plotId: string
  plotNumber: number
}

/** 이 회원의 이번 시즌 신청 내력: 살아 있는 신청과 놓친 횟수 */
async function historyOf(
  db: DbReader,
  userId: string,
  seasonYear: number
): Promise<{ active: ActiveApplication | null; missed: number }> {
  const rows = await db
    .select({
      id: applications.id,
      status: applications.status,
      cancelledBy: applications.cancelledBy,
      missedWaivedAt: applications.missedWaivedAt,
      plotId: applications.plotId,
      plotNumber: applications.plotNumber,
    })
    .from(applications)
    .where(
      and(eq(applications.seasonYear, seasonYear), eq(applications.userId, userId))
    )
    .all()

  let active: ActiveApplication | null = null
  let missed = 0
  for (const row of rows) {
    if (row.status === 'PENDING_PAYMENT' || row.status === 'CONFIRMED') {
      active = { id: row.id, status: row.status, plotId: row.plotId, plotNumber: row.plotNumber }
    } else if (isMissedClaim(row)) {
      missed += 1
    }
  }
  return { active, missed }
}

function auditRow(
  action: string,
  applicationId: string,
  userId: string,
  payload: Record<string, unknown>,
  now: Date
) {
  return {
    id: createId(),
    action,
    targetType: 'Application',
    targetId: applicationId,
    payload: JSON.stringify(payload),
    actor: `user:${userId}`,
    createdAt: now,
  }
}

function errorText(error: unknown): string {
  const parts: string[] = []
  let current: unknown = error
  for (let depth = 0; current && depth < 4; depth++) {
    const message = (current as { message?: unknown }).message
    if (typeof message === 'string') parts.push(message)
    current = (current as { cause?: unknown }).cause
  }
  return parts.join('\n')
}

/** 신청을 넣다가 유니크 인덱스에 걸린 오류를 신청 오류로 바꾼다. 다른 오류면 null */
export function claimConflictOf(error: unknown): DomainError | null {
  const text = errorText(error)
  if (!text.includes('UNIQUE constraint failed')) return null
  if (text.includes('applications.user_id')) return new DomainError('ALREADY_APPLIED')
  if (text.includes('applications.applicant_phone')) {
    return new DomainError('PHONE_ALREADY_USED')
  }
  if (text.includes('applications.plot_id')) return new DomainError('PLOT_TAKEN')
  return null
}

/** 구획 잡기 + 신청 넣기에 필요한 것 */
interface HoldInput {
  seasonYear: number
  userId: string
  plotNumber: number
  /** applyInputSchema 를 거친 이름 */
  name: string
  /** 숫자만 남긴 휴대폰 번호 */
  phone: string
}

/**
 * 구획을 AVAILABLE → HELD 로 잡고 입금 대기 신청을 넣는다. 트랜잭션 안에서만 부른다.
 * 동의 시각은 now 로 적는다. 변경 기록은 부르는 쪽이 남긴다.
 *
 * 오류: PLOT_TAKEN, NOT_FOUND, ALREADY_APPLIED, PHONE_ALREADY_USED
 */
async function holdPlotInTx(
  tx: AppTx,
  input: HoldInput,
  now: Date
): Promise<ClaimResult> {
  // 체험비는 구획 크기로 정한다. 도형 파일에 없는 번호면 DB 에 있어도 받지 않는다
  const pyeong = plotPyeongOf(input.plotNumber)
  if (pyeong === null) throw new DomainError('NOT_FOUND', '없는 구획입니다.')
  const samePlot = and(
    eq(plots.seasonYear, input.seasonYear),
    eq(plots.plotNumber, input.plotNumber)
  )
  const applicationId = createId()
  const held = await tx
    .update(plots)
    .set({ status: 'HELD', applicationId, updatedAt: now })
    .where(and(samePlot, eq(plots.status, 'AVAILABLE')))
    .returning({ id: plots.id })
  if (held.length === 0) {
    const exists = await tx.select({ id: plots.id }).from(plots).where(samePlot).get()
    throw exists
      ? new DomainError('PLOT_TAKEN')
      : new DomainError('NOT_FOUND', '없는 구획입니다.')
  }

  const dueAt = paymentDueAt(now)
  try {
    await tx.insert(applications).values({
      id: applicationId,
      seasonYear: input.seasonYear,
      userId: input.userId,
      plotId: held[0].id,
      plotNumber: input.plotNumber,
      applicantName: input.name,
      applicantPhone: input.phone,
      amountKrw: priceOf(pyeong),
      depositorName: depositorNameFor(input.name, input.plotNumber),
      status: 'PENDING_PAYMENT',
      paymentDueAt: dueAt,
      createdVia: 'WEB',
      termsAgreedAt: now,
      privacyAgreedAt: now,
      createdAt: now,
    })
  } catch (error) {
    // 여기서 던지면 트랜잭션이 되돌려져 위에서 잡은 구획도 풀린다
    throw claimConflictOf(error) ?? error
  }

  return { applicationId, plotNumber: input.plotNumber, paymentDueAt: dueAt }
}

/**
 * 구획을 임시 확보한다. 입금 기한까지 이 회원의 자리다.
 *
 * 오류: RECRUITMENT_CLOSED, ALREADY_APPLIED, TOO_MANY_RELEASES, PLOT_TAKEN,
 *       NOT_FOUND, PHONE_ALREADY_USED
 */
export async function claimPlot(
  db: AppDb,
  input: ClaimInput,
  now: Date = new Date()
): Promise<ClaimResult> {
  return writeTx(db, async (tx) => {
    const season = await readSeason(tx, now)
    if (!season.recruitment.open) throw new DomainError('RECRUITMENT_CLOSED')
    const { seasonYear } = season

    const history = await historyOf(tx, input.userId, seasonYear)
    if (history.active) throw new DomainError('ALREADY_APPLIED')
    if (history.missed >= MAX_MISSED_CLAIMS) {
      throw new DomainError('TOO_MANY_RELEASES')
    }

    const result = await holdPlotInTx(
      tx,
      {
        seasonYear,
        userId: input.userId,
        plotNumber: input.plotNumber,
        name: input.name,
        phone: input.phone,
      },
      now
    )

    await tx
      .insert(auditLogs)
      .values(
        auditRow(
          'CLAIM_PLOT',
          result.applicationId,
          input.userId,
          { plotNumber: input.plotNumber },
          now
        )
      )

    return result
  })
}

/**
 * 입금 전의 내 신청을 취소한다. 구획이 바로 풀린다.
 * 신청을 고르는 기준은 회원 ID뿐이다. 남의 신청에는 닿지 않는다.
 *
 * 오류: NO_APPLICATION, NOT_PENDING
 */
export async function cancelOwnApplication(
  db: AppDb,
  userId: string,
  now: Date = new Date()
): Promise<{ applicationId: string; plotNumber: number }> {
  return writeTx(db, async (tx) => {
    const { seasonYear } = await readSeason(tx, now)
    const { active } = await historyOf(tx, userId, seasonYear)
    if (!active) throw new DomainError('NO_APPLICATION')
    if (active.status !== 'PENDING_PAYMENT') throw new DomainError('NOT_PENDING')

    const cancelled = await tx
      .update(applications)
      .set({ status: 'CANCELLED', cancelledAt: now, cancelledBy: 'USER' })
      .where(
        and(
          eq(applications.id, active.id),
          eq(applications.status, 'PENDING_PAYMENT')
        )
      )
      .returning({ id: applications.id })
    if (cancelled.length === 0) throw new DomainError('NOT_PENDING')

    await tx
      .update(plots)
      .set({ status: 'AVAILABLE', applicationId: null, updatedAt: now })
      .where(
        and(
          eq(plots.id, active.plotId),
          eq(plots.status, 'HELD'),
          eq(plots.applicationId, active.id)
        )
      )

    await tx
      .insert(auditLogs)
      .values(
        auditRow(
          'CANCEL_APPLICATION',
          active.id,
          userId,
          { plotNumber: active.plotNumber },
          now
        )
      )

    return { applicationId: active.id, plotNumber: active.plotNumber }
  })
}

/**
 * "다른 이름으로 입금했어요". 다음 입금 대조부터 이 이름으로도 찾는다. null 이면 지운다.
 *
 * 오류: NO_APPLICATION, NOT_PENDING
 */
export async function setAltDepositorName(
  db: AppDb,
  userId: string,
  altName: string | null,
  now: Date = new Date()
): Promise<void> {
  await writeTx(db, async (tx) => {
    const { seasonYear } = await readSeason(tx, now)
    const { active } = await historyOf(tx, userId, seasonYear)
    if (!active) throw new DomainError('NO_APPLICATION')
    if (active.status !== 'PENDING_PAYMENT') throw new DomainError('NOT_PENDING')

    await tx
      .update(applications)
      .set({ altDepositorName: altName })
      .where(
        and(
          eq(applications.id, active.id),
          eq(applications.status, 'PENDING_PAYMENT')
        )
      )

    // 이름은 기록에 남기지 않는다
    await tx
      .insert(auditLogs)
      .values(
        auditRow(
          'SET_ALT_DEPOSITOR',
          active.id,
          userId,
          { set: altName !== null },
          now
        )
      )
  })
}

/** 이번 시즌에 놓친 횟수 (해제 + 본인 취소) */
export async function countMissedClaims(
  db: DbReader,
  userId: string,
  seasonYear: number
): Promise<number> {
  return (await historyOf(db, userId, seasonYear)).missed
}

/** '내 텃밭'에 보여 줄 신청. 살아 있는 신청이 있으면 그것, 없으면 가장 최근 것 */
export async function getMyApplication(
  db: DbReader,
  userId: string,
  seasonYear: number
): Promise<MyApplication | null> {
  const row = await db
    .select({ application: applications, zone: plots.zone, corp: plots.corp })
    .from(applications)
    .innerJoin(plots, eq(plots.id, applications.plotId))
    .where(
      and(eq(applications.seasonYear, seasonYear), eq(applications.userId, userId))
    )
    .orderBy(
      sql`case when ${applications.status} in ('PENDING_PAYMENT','CONFIRMED') then 0 else 1 end`,
      desc(applications.createdAt),
      desc(sql`${applications}.rowid`)
    )
    .limit(1)
    .get()
  return row ?? null
}
