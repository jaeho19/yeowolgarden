/**
 * 시즌 설정 (settings 테이블). 읽기는 db 와 트랜잭션 어느 쪽으로도 부를 수 있다.
 *
 *   CURRENT_SEASON_YEAR   '2027'
 *   RECRUITMENT_OPEN      'true' | 'false'
 *   RECRUITMENT_OPENS_AT  '2027-02-01T10:00:00+09:00'
 *   REFUND_DEADLINE_DATE  '2027-03-31' (환불 마감일. 그날까지 확정 취소는 전액 환불)
 *   SEASON_OPEN_DATE      '2027-04-02' (개장일. '내 텃밭'과 안내 화면에 나온다)
 *
 * 쓰기(접수 켜기·끄기, 접수 일정)는 어드민 설정 화면이 한다.
 */
import { createId } from '@paralleldrive/cuid2'
import { eq, inArray } from 'drizzle-orm'

import { auditLogs, settings } from '@/db/schema'
import type { AppDb, AppTx, DbReader } from '@/db/types'
import { recruitmentOf, type Recruitment } from '@/lib/recruitment'
import { SITE_SEASON_YEAR } from '@/lib/site-data'
import { writeTx } from '@/lib/write-tx'

export interface Season {
  seasonYear: number
  recruitment: Recruitment
  /** 접수 스위치(RECRUITMENT_OPEN). 켜져 있어도 시작 시각 전이면 recruitment.open 은 false */
  recruitmentSwitch: boolean
  /** 개장일 'YYYY-MM-DD'. 정해지지 않았으면 null */
  seasonOpenDate: string | null
  /** 환불 마감일 'YYYY-MM-DD'. 정해지지 않았으면 null (그동안은 환불할 것으로 본다) */
  refundDeadline: string | null
}

const KEYS = [
  'CURRENT_SEASON_YEAR',
  'RECRUITMENT_OPEN',
  'RECRUITMENT_OPENS_AT',
  'SEASON_OPEN_DATE',
  'REFUND_DEADLINE_DATE',
]

const YMD_RE = /^\d{4}-\d{2}-\d{2}$/

function ymdOrNull(value: string | undefined): string | null {
  return value && YMD_RE.test(value) ? value : null
}

export async function readSeason(
  db: DbReader,
  now: Date = new Date()
): Promise<Season> {
  const rows = await db
    .select({ key: settings.key, value: settings.value })
    .from(settings)
    .where(inArray(settings.key, KEYS))
    .all()
  const values = new Map(rows.map((row) => [row.key, row.value]))

  const year = Number(values.get('CURRENT_SEASON_YEAR'))

  return {
    seasonYear: Number.isInteger(year) && year >= 2000 ? year : SITE_SEASON_YEAR,
    recruitment: recruitmentOf(
      {
        open: values.get('RECRUITMENT_OPEN'),
        opensAt: values.get('RECRUITMENT_OPENS_AT'),
      },
      now
    ),
    recruitmentSwitch: values.get('RECRUITMENT_OPEN') === 'true',
    seasonOpenDate: ymdOrNull(values.get('SEASON_OPEN_DATE')),
    refundDeadline: ymdOrNull(values.get('REFUND_DEADLINE_DATE')),
  }
}

async function putSetting(tx: AppTx, key: string, value: string, now: Date) {
  await tx
    .insert(settings)
    .values({ key, value, updatedAt: now })
    .onConflictDoUpdate({ target: settings.key, set: { value, updatedAt: now } })
}

function settingAudit(action: string, targetId: string, payload: object, now: Date) {
  return {
    id: createId(),
    action,
    targetType: 'Setting',
    targetId,
    payload: JSON.stringify(payload),
    actor: 'admin',
    createdAt: now,
  }
}

/** 접수 스위치를 켜거나 끈다. 신청은 스위치가 켜져 있고 시작 시각이 지나야 받는다 */
export async function setRecruitmentOpen(
  db: AppDb,
  open: boolean,
  now: Date = new Date()
): Promise<{ open: boolean }> {
  await writeTx(db, async (tx) => {
    await putSetting(tx, 'RECRUITMENT_OPEN', open ? 'true' : 'false', now)
    await tx
      .insert(auditLogs)
      .values(settingAudit('TOGGLE_RECRUITMENT', 'RECRUITMENT_OPEN', { open }, now))
  })
  return { open }
}

export interface SeasonSchedule {
  /** ISO 문자열 ('2027-02-01T10:00:00+09:00') */
  opensAt: string
  /** 'YYYY-MM-DD'. null 이면 지운다(미정) */
  seasonOpenDate: string | null
  /** 'YYYY-MM-DD'. null 이면 지운다(미정) */
  refundDeadline: string | null
}

async function putOrDelete(tx: AppTx, key: string, value: string | null, now: Date) {
  if (value === null) await tx.delete(settings).where(eq(settings.key, key))
  else await putSetting(tx, key, value, now)
}

/** 접수 시작 시각, 환불 마감일, 개장일을 바꾼다. 날짜가 null 이면 지운다(미정) */
export async function updateSeasonSchedule(
  db: AppDb,
  input: SeasonSchedule,
  now: Date = new Date()
): Promise<SeasonSchedule> {
  await writeTx(db, async (tx) => {
    await putSetting(tx, 'RECRUITMENT_OPENS_AT', input.opensAt, now)
    await putOrDelete(tx, 'SEASON_OPEN_DATE', input.seasonOpenDate, now)
    await putOrDelete(tx, 'REFUND_DEADLINE_DATE', input.refundDeadline, now)
    await tx.insert(auditLogs).values(
      settingAudit(
        'UPDATE_SEASON_SCHEDULE',
        'SEASON',
        {
          opensAt: input.opensAt,
          seasonOpenDate: input.seasonOpenDate,
          refundDeadline: input.refundDeadline,
        },
        now
      )
    )
  })
  return input
}
