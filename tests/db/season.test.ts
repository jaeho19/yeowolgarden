import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { eq } from 'drizzle-orm'

import { auditLogs, settings } from '@/db/schema'
import { seedSettings } from '@/lib/plot-seed'
import { readSeason, setRecruitmentOpen, updateSeasonSchedule } from '@/lib/season'
import { SITE_SEASON_YEAR } from '@/lib/site-data'
import { createTestDb } from '@/tests/helpers/test-db'

type Ctx = Awaited<ReturnType<typeof createTestDb>>

const BEFORE = new Date('2027-01-20T09:00:00+09:00')
const AFTER = new Date('2027-02-01T10:05:00+09:00')

describe('readSeason', () => {
  let ctx: Ctx

  beforeEach(async () => {
    ctx = await createTestDb()
  })

  afterEach(() => ctx.close())

  const set = (key: string, value: string) =>
    ctx.db
      .insert(settings)
      .values({ key, value })
      .onConflictDoUpdate({ target: settings.key, set: { value } })

  it('시드 직후에는 접수가 꺼져 있고, 2월 1일 오전 10시 접수·3월 31일 환불 마감·4월 2일 개장', async () => {
    await seedSettings(ctx.db)

    expect(await readSeason(ctx.db, AFTER)).toEqual({
      seasonYear: 2027,
      recruitment: { open: false, opensAt: '2027-02-01T01:00:00.000Z' },
      recruitmentSwitch: false,
      seasonOpenDate: '2027-04-02',
      refundDeadline: '2027-03-31',
    })
  })

  it('스위치를 켜면 시작 시각부터 접수 중이다', async () => {
    await seedSettings(ctx.db)
    await ctx.db
      .update(settings)
      .set({ value: 'true' })
      .where(eq(settings.key, 'RECRUITMENT_OPEN'))

    expect((await readSeason(ctx.db, BEFORE)).recruitment.open).toBe(false)
    expect((await readSeason(ctx.db, BEFORE)).recruitmentSwitch).toBe(true)
    expect((await readSeason(ctx.db, AFTER)).recruitment.open).toBe(true)
  })

  it('설정이 하나도 없으면 도형 파일의 시즌을 쓰고 접수는 닫혀 있다', async () => {
    expect(await readSeason(ctx.db, AFTER)).toEqual({
      seasonYear: SITE_SEASON_YEAR,
      recruitment: { open: false, opensAt: null },
      recruitmentSwitch: false,
      seasonOpenDate: null,
      refundDeadline: null,
    })
  })

  it('개장일과 환불 마감일은 YYYY-MM-DD 일 때만 읽는다', async () => {
    await set('SEASON_OPEN_DATE', '2027-04-02')
    await set('REFUND_DEADLINE_DATE', '2027-03-31')
    expect(await readSeason(ctx.db, AFTER)).toMatchObject({
      seasonOpenDate: '2027-04-02',
      refundDeadline: '2027-03-31',
    })

    await set('SEASON_OPEN_DATE', '4월 초')
    await set('REFUND_DEADLINE_DATE', '3월 말')
    expect(await readSeason(ctx.db, AFTER)).toMatchObject({
      seasonOpenDate: null,
      refundDeadline: null,
    })
  })

  it('트랜잭션 안에서도 읽는다', async () => {
    await seedSettings(ctx.db)
    const season = await ctx.db.transaction((tx) => readSeason(tx, AFTER))
    expect(season.seasonYear).toBe(2027)
  })
})

describe('시즌 설정 쓰기', () => {
  let ctx: Ctx

  beforeEach(async () => {
    ctx = await createTestDb()
  })

  afterEach(() => ctx.close())

  const logs = (action: string) =>
    ctx.db.select().from(auditLogs).where(eq(auditLogs.action, action)).all()

  it('접수 켜기·끄기. 키가 없었어도 생긴다', async () => {
    expect(await setRecruitmentOpen(ctx.db, true, AFTER)).toEqual({ open: true })
    expect((await readSeason(ctx.db, AFTER)).recruitmentSwitch).toBe(true)

    await seedSettings(ctx.db) // 이미 있는 값은 바꾸지 않는다
    expect((await readSeason(ctx.db, AFTER)).recruitmentSwitch).toBe(true)

    expect(await setRecruitmentOpen(ctx.db, false, AFTER)).toEqual({ open: false })
    expect((await readSeason(ctx.db, AFTER)).recruitmentSwitch).toBe(false)

    const rows = await logs('TOGGLE_RECRUITMENT')
    expect(rows.map((row) => JSON.parse(row.payload ?? '{}'))).toEqual([
      { open: true },
      { open: false },
    ])
    expect(rows.every((row) => row.actor === 'admin')).toBe(true)
  })

  it('접수 시작 시각, 환불 마감일, 개장일을 넣고, 날짜를 비우면 지운다', async () => {
    await seedSettings(ctx.db)
    await setRecruitmentOpen(ctx.db, true, AFTER)

    const schedule = {
      opensAt: '2027-02-02T09:00:00+09:00',
      seasonOpenDate: '2027-04-03',
      refundDeadline: '2027-03-30',
    }
    expect(await updateSeasonSchedule(ctx.db, schedule, AFTER)).toEqual(schedule)

    const season = await readSeason(ctx.db, AFTER)
    expect(season.recruitment).toEqual({ open: false, opensAt: '2027-02-02T00:00:00.000Z' })
    expect(season.seasonOpenDate).toBe('2027-04-03')
    expect(season.refundDeadline).toBe('2027-03-30')
    expect(
      (await readSeason(ctx.db, new Date('2027-02-02T09:00:00+09:00'))).recruitment.open
    ).toBe(true)

    await updateSeasonSchedule(
      ctx.db,
      { opensAt: '2027-02-01T10:00:00+09:00', seasonOpenDate: null, refundDeadline: null },
      AFTER
    )
    expect(await readSeason(ctx.db, AFTER)).toMatchObject({
      seasonOpenDate: null,
      refundDeadline: null,
    })
    const keys = await ctx.db.select({ key: settings.key }).from(settings).all()
    expect(keys.map((row) => row.key)).not.toContain('SEASON_OPEN_DATE')
    expect(keys.map((row) => row.key)).not.toContain('REFUND_DEADLINE_DATE')

    const rows = await logs('UPDATE_SEASON_SCHEDULE')
    expect(rows).toHaveLength(2)
    expect(JSON.parse(rows[0].payload ?? '{}')).toEqual(schedule)
  })
})
