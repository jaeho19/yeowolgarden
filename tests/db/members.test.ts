import { afterEach, beforeEach, describe, expect, it } from 'vitest'

import { users } from '@/db/schema'
import {
  isMemberProvider,
  memberTokenFor,
  upsertMemberUser,
} from '@/lib/members'
import { createTestDb } from '@/tests/helpers/test-db'

type Ctx = Awaited<ReturnType<typeof createTestDb>>

const T1 = new Date('2027-02-01T01:00:00.000Z')
const T2 = new Date('2027-02-02T01:00:00.000Z')

describe('회원 계정', () => {
  let ctx: Ctx

  beforeEach(async () => {
    ctx = await createTestDb()
  })

  afterEach(() => ctx.close())

  it('처음 로그인하면 계정을 만든다', async () => {
    const id = await upsertMemberUser(ctx.db, 'kakao', '4001', T1)

    const rows = await ctx.db.select().from(users).all()
    expect(rows).toHaveLength(1)
    expect(rows[0].id).toBe(id)
    expect(rows[0].provider).toBe('kakao')
    expect(rows[0].providerAccountId).toBe('4001')
    expect(rows[0].lastLoginAt).toEqual(T1)
  })

  it('다시 로그인하면 같은 계정을 쓰고 마지막 로그인 시각만 바꾼다', async () => {
    const first = await upsertMemberUser(ctx.db, 'kakao', '4001', T1)
    const before = await ctx.db.select().from(users).all()

    const second = await upsertMemberUser(ctx.db, 'kakao', '4001', T2)
    const after = await ctx.db.select().from(users).all()

    expect(second).toBe(first)
    expect(after).toHaveLength(1)
    expect(after[0].createdAt).toEqual(before[0].createdAt)
    expect(after[0].lastLoginAt).toEqual(T2)
  })

  it('카카오와 구글의 같은 번호는 서로 다른 회원이다', async () => {
    const kakao = await upsertMemberUser(ctx.db, 'kakao', '4001', T1)
    const google = await upsertMemberUser(ctx.db, 'google', '4001', T1)

    expect(google).not.toBe(kakao)
    expect(await ctx.db.select().from(users).all()).toHaveLength(2)
  })

  it('같은 계정이 동시에 10번 들어와도 한 줄만 생긴다', async () => {
    const ids = await Promise.all(
      Array.from({ length: 10 }, () =>
        upsertMemberUser(ctx.db, 'google', 'g-1', T1)
      )
    )

    expect(new Set(ids).size).toBe(1)
    expect(await ctx.db.select().from(users).all()).toHaveLength(1)
  })

  it('계정 번호가 비어 있으면 오류를 낸다', async () => {
    await expect(upsertMemberUser(ctx.db, 'kakao', '', T1)).rejects.toThrow()
    expect(await ctx.db.select().from(users).all()).toHaveLength(0)
  })

  it('세션 토큰에는 역할과 회원 ID만 들어간다', async () => {
    const token = await memberTokenFor(ctx.db, {
      provider: 'kakao',
      providerAccountId: '4001',
    })

    const rows = await ctx.db.select().from(users).all()
    expect(token).toStrictEqual({ role: 'member', userId: rows[0].id })
  })

  it('회원 로그인에 쓰지 않는 방식이면 계정을 만들지 않고 오류를 낸다', async () => {
    await expect(
      memberTokenFor(ctx.db, {
        provider: 'credentials',
        providerAccountId: 'admin',
      })
    ).rejects.toThrow('credentials')
    expect(await ctx.db.select().from(users).all()).toHaveLength(0)
  })

  it('로그인 수단은 카카오와 구글뿐이다', () => {
    expect(isMemberProvider('kakao')).toBe(true)
    expect(isMemberProvider('google')).toBe(true)
    expect(isMemberProvider('credentials')).toBe(false)
    expect(isMemberProvider(undefined)).toBe(false)
  })
})
