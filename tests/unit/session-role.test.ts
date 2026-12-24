import { describe, expect, it } from 'vitest'

import { isAdminSession, memberUserIdOf } from '@/lib/session-role'

describe('isAdminSession', () => {
  it('역할이 admin인 세션만 통과한다', () => {
    expect(isAdminSession({ user: { role: 'admin', name: '운영자' } })).toBe(true)
  })

  it('세션이 없거나 역할이 다르면 통과하지 못한다', () => {
    expect(isAdminSession(null)).toBe(false)
    expect(isAdminSession(undefined)).toBe(false)
    expect(isAdminSession('admin')).toBe(false)
    expect(isAdminSession({})).toBe(false)
    expect(isAdminSession({ user: null })).toBe(false)
    expect(isAdminSession({ user: {} })).toBe(false)
    expect(isAdminSession({ user: { name: '운영자' } })).toBe(false)
    expect(isAdminSession({ user: { role: 'ADMIN' } })).toBe(false)
    expect(isAdminSession({ user: { role: 'member', userId: 'u1' } })).toBe(false)
  })
})

describe('memberUserIdOf', () => {
  it('회원 세션이면 회원 ID를 돌려준다', () => {
    expect(memberUserIdOf({ user: { role: 'member', userId: 'u1' } })).toBe('u1')
  })

  it('어드민 세션, 빈 세션, ID가 없는 세션은 null이다', () => {
    expect(memberUserIdOf(null)).toBeNull()
    expect(memberUserIdOf({})).toBeNull()
    expect(memberUserIdOf({ user: { role: 'admin' } })).toBeNull()
    expect(memberUserIdOf({ user: { role: 'admin', userId: 'u1' } })).toBeNull()
    expect(memberUserIdOf({ user: { role: 'member' } })).toBeNull()
    expect(memberUserIdOf({ user: { role: 'member', userId: '' } })).toBeNull()
    expect(memberUserIdOf({ user: { role: 'member', userId: 7 } })).toBeNull()
  })
})
