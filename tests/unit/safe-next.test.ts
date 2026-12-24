import { describe, expect, it } from 'vitest'

import { MEMBER_HOME, safeAdminPath, safeNextPath } from '@/lib/safe-next'

describe('safeNextPath', () => {
  it('사이트 안의 경로는 그대로 쓴다', () => {
    expect(safeNextPath('/apply/27', MEMBER_HOME)).toBe('/apply/27')
    expect(safeNextPath('/my?from=login', MEMBER_HOME)).toBe('/my?from=login')
    expect(safeNextPath('/', MEMBER_HOME)).toBe('/')
  })

  it('값이 없거나 글자가 아니면 기본 경로를 쓴다', () => {
    expect(MEMBER_HOME).toBe('/my')
    expect(safeNextPath(undefined, MEMBER_HOME)).toBe('/my')
    expect(safeNextPath(null, MEMBER_HOME)).toBe('/my')
    expect(safeNextPath('', MEMBER_HOME)).toBe('/my')
    expect(safeNextPath(['/a', '/b'], MEMBER_HOME)).toBe('/my')
  })

  it('바깥 주소로 보내는 값은 버린다', () => {
    expect(safeNextPath('https://evil.example/', MEMBER_HOME)).toBe('/my')
    expect(safeNextPath('//evil.example/', MEMBER_HOME)).toBe('/my')
    expect(safeNextPath('/\\evil.example/', MEMBER_HOME)).toBe('/my')
    expect(safeNextPath('apply/27', MEMBER_HOME)).toBe('/my')
    expect(safeNextPath('javascript:alert(1)', MEMBER_HOME)).toBe('/my')
    expect(safeNextPath('/a\nb', MEMBER_HOME)).toBe('/my')
  })
})

describe('safeAdminPath', () => {
  it('어드민 화면 경로만 허용한다', () => {
    expect(safeAdminPath('/admin')).toBe('/admin')
    expect(safeAdminPath('/admin/plots?tab=1')).toBe('/admin/plots?tab=1')
  })

  it('그 밖의 값은 /admin 으로 바꾼다', () => {
    expect(safeAdminPath(undefined)).toBe('/admin')
    expect(safeAdminPath('/my')).toBe('/admin')
    expect(safeAdminPath('/administrator')).toBe('/admin')
    expect(safeAdminPath('//evil.example/admin')).toBe('/admin')
    expect(safeAdminPath('/admin/login')).toBe('/admin')
    expect(safeAdminPath('/admin/login?callbackUrl=%2Fadmin')).toBe('/admin')
  })
})
