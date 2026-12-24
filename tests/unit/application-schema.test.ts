import { describe, expect, it } from 'vitest'

import {
  PLOT_CODE_LABEL,
  PLOT_STATUS,
  PLOT_STATUS_CODE,
  altDepositorSchema,
  applyInputSchema,
  depositorNameFor,
  fieldErrors,
  remainingErrors,
  formatPhone,
  normalizePhone,
} from '@/lib/schemas/application'

const OK = {
  plotNumber: 27,
  name: '홍길동',
  phone: '010-1234-5678',
  termsAgreed: true,
  privacyAgreed: true,
}

describe('휴대폰 번호 정리', () => {
  it('숫자만 남긴다', () => {
    expect(normalizePhone('010-1234-5678')).toBe('01012345678')
    expect(normalizePhone(' 010 1234 5678 ')).toBe('01012345678')
    expect(normalizePhone('010.1234.5678')).toBe('01012345678')
  })

  it('+82 로 시작하면 0 으로 바꾼다', () => {
    expect(normalizePhone('+82 10-1234-5678')).toBe('01012345678')
    expect(normalizePhone('821012345678')).toBe('01012345678')
  })

  it('보여 줄 때는 줄표를 넣는다', () => {
    expect(formatPhone('01012345678')).toBe('010-1234-5678')
    expect(formatPhone('0111234567')).toBe('011-123-4567')
    expect(formatPhone('021234567')).toBe('02-123-4567')
    expect(formatPhone('0212345678')).toBe('02-1234-5678')
    expect(formatPhone('0311234567')).toBe('031-123-4567')
    expect(formatPhone('12')).toBe('12')
  })
})

describe('applyInputSchema', () => {
  it('이름과 번호를 정리해 돌려준다', () => {
    const parsed = applyInputSchema.parse({ ...OK, name: '  홍  길동 ' })
    expect(parsed.name).toBe('홍 길동')
    expect(parsed.phone).toBe('01012345678')
    expect(parsed.plotNumber).toBe(27)
  })

  it.each(['02-123-4567', '010-123', '01012345678901', '0121234567', 'abc', ''])(
    '휴대폰 번호가 아니면 거부한다: %s',
    (phone) => {
      const result = applyInputSchema.safeParse({ ...OK, phone })
      expect(result.success).toBe(false)
    }
  )

  it.each(['홍길동27', '홍', '', '홍길동!', '홍길동(대리)', 'a'.repeat(21)])(
    '이름에 숫자·기호가 있거나 길이가 맞지 않으면 거부한다: %s',
    (name) => {
      const result = applyInputSchema.safeParse({ ...OK, name })
      expect(result.success).toBe(false)
    }
  )

  it('모종은 받지 않는다. 보내도 버린다 (운영자 2026-12-24)', () => {
    expect(applyInputSchema.parse({ ...OK, seedlings: ['상추'] })).not.toHaveProperty('seedlings')
  })

  it('영문 이름도 받는다', () => {
    expect(applyInputSchema.parse({ ...OK, name: 'Kim Min' }).name).toBe('Kim Min')
  })

  it('동의하지 않으면 거부한다', () => {
    expect(applyInputSchema.safeParse({ ...OK, termsAgreed: false }).success).toBe(false)
    expect(applyInputSchema.safeParse({ ...OK, privacyAgreed: false }).success).toBe(false)
    const missing: Record<string, unknown> = { ...OK }
    delete missing.privacyAgreed
    expect(applyInputSchema.safeParse(missing).success).toBe(false)
  })

  it.each([0, -1, 1.5, 1000, '27', null])(
    '구획 번호는 1~999의 정수여야 한다: %s',
    (plotNumber) => {
      expect(applyInputSchema.safeParse({ ...OK, plotNumber }).success).toBe(false)
    }
  )

  it('오류는 입력란별 한국어 문장으로 정리된다', () => {
    const result = applyInputSchema.safeParse({
      plotNumber: 27,
      name: '홍',
      phone: '123',
      termsAgreed: false,
      privacyAgreed: true,
    })
    expect(result.success).toBe(false)
    if (result.success) return
    expect(fieldErrors(result.error.issues)).toEqual({
      name: '이름을 두 글자 이상 적어 주세요.',
      phone: '휴대폰 번호를 다시 확인해 주세요. (예: 010-1234-5678)',
      termsAgreed: '이용약관에 동의해 주세요.',
    })
  })
})

describe('altDepositorSchema', () => {
  it.each([
    ['김영희', '김영희'],
    [' 김영희(홍길동) ', '김영희(홍길동)'],
    ['주식회사  여월 27', '주식회사 여월 27'],
    ['', ''],
    ['   ', ''],
  ])('"%s" 를 "%s" 로 받는다', (input, expected) => {
    expect(altDepositorSchema.parse({ altDepositorName: input })).toEqual({
      altDepositorName: expected,
    })
  })

  it.each(['김', '<script>', 'a'.repeat(21)])('"%s" 는 거부한다', (input) => {
    expect(altDepositorSchema.safeParse({ altDepositorName: input }).success).toBe(false)
  })
})

describe('depositorNameFor', () => {
  it('이름(공백 없이) 뒤에 구획 번호를 붙인다', () => {
    expect(depositorNameFor('홍길동', 27)).toBe('홍길동27')
    expect(depositorNameFor('홍 길동', 102)).toBe('홍길동102')
    expect(depositorNameFor('Kim Min', 5)).toBe('KimMin5')
  })
})

describe('상태 글자', () => {
  it('구획 상태마다 글자 하나와 이름이 있다', () => {
    expect(PLOT_STATUS.map((s) => PLOT_STATUS_CODE[s])).toEqual(['A', 'H', 'C', 'B'])
    expect(PLOT_CODE_LABEL).toEqual({
      A: '선택 가능',
      H: '입금 대기',
      C: '확정',
      B: '준비 중',
    })
  })
})

describe('remainingErrors: 고친 칸의 안내만 지운다', () => {
  const issue = (field: string) => ({ path: [field], message: `${field} 안내` })

  it('아직 틀린 칸의 안내는 남기고, 새 안내는 더하지 않는다', () => {
    const shown = { name: '이름 안내', phone: '번호 안내' }
    expect(remainingErrors(shown, [issue('phone'), issue('termsAgreed')])).toEqual({
      phone: '번호 안내',
    })
  })

  it('다 고치면 비운다', () => {
    expect(remainingErrors({ name: '이름 안내' })).toEqual({})
  })
})
