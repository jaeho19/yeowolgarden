import { describe, expect, it } from 'vitest'

import {
  QUESTION_MAX,
  adminCallbackSchema,
  callbackPatchSchema,
  callbackRequestSchema,
  cleanText,
  markCalledSchema,
} from '@/lib/schemas/callback'

const OK = {
  name: '홍길동',
  phone: '010-1234-5678',
  preferredTime: 'MORNING',
  category: 'APPLY',
  question: '신청은 어떻게 하나요?',
  consent: true,
}

const messageOf = (result: { success: boolean; error?: { issues: { path: PropertyKey[]; message: string }[] } }, field: string) =>
  result.error?.issues.find((issue) => issue.path[0] === field)?.message

describe('cleanText', () => {
  it('줄바꿈·탭·제어 문자를 한 칸으로 줄이고 앞뒤 공백을 지운다', () => {
    expect(cleanText('  첫 줄\r\n\n둘째\t줄\u0000끝  ')).toBe('첫 줄 둘째 줄 끝')
  })
})

describe('callbackRequestSchema', () => {
  it('번호는 숫자만 남기고 문의는 한 줄로 편다', () => {
    const parsed = callbackRequestSchema.parse({ ...OK, question: ' 주차\n되나요? ' })
    expect(parsed).toEqual({
      name: '홍길동',
      phone: '01012345678',
      preferredTime: 'MORNING',
      category: 'APPLY',
      question: '주차 되나요?',
      consent: true,
    })
  })

  it('문의 내용은 비워도 된다', () => {
    const rest: Partial<typeof OK> = { ...OK }
    delete rest.question
    expect(callbackRequestSchema.parse(rest).question).toBe('')
    expect(callbackRequestSchema.parse({ ...OK, question: '   ' }).question).toBe('')
  })

  it('기타 문의는 궁금한 내용을 적어야 한다', () => {
    const result = callbackRequestSchema.safeParse({ ...OK, category: 'OTHER', question: ' ' })
    expect(result.success).toBe(false)
    expect(messageOf(result, 'question')).toBe('기타 문의는 궁금한 내용을 적어 주세요.')
  })

  it(`문의는 ${QUESTION_MAX}자까지`, () => {
    expect(callbackRequestSchema.safeParse({ ...OK, question: '가'.repeat(QUESTION_MAX) }).success).toBe(true)
    const long = callbackRequestSchema.safeParse({ ...OK, question: '가'.repeat(QUESTION_MAX + 1) })
    expect(messageOf(long, 'question')).toBe(`궁금한 내용은 ${QUESTION_MAX}자까지 적을 수 있습니다.`)
  })

  it('동의하지 않으면 받지 않는다', () => {
    const result = callbackRequestSchema.safeParse({ ...OK, consent: false })
    expect(messageOf(result, 'consent')).toBe('AI 비서의 전화에 동의해 주세요.')
  })

  it('휴대폰 번호만 받는다', () => {
    const result = callbackRequestSchema.safeParse({ ...OK, phone: '02-123-4567' })
    expect(messageOf(result, 'phone')).toContain('휴대폰 번호를 다시 확인해 주세요')
  })

  it('이름에 숫자를 받지 않는다 (요청문에 다른 번호가 끼어들지 않게)', () => {
    const result = callbackRequestSchema.safeParse({ ...OK, name: '홍길동01099998888' })
    expect(messageOf(result, 'name')).toBe('이름은 한글이나 영문으로만 적어 주세요.')
  })

  it('시간대와 문의 종류는 정해진 값만, 비우면 골라 달라고 한다', () => {
    const result = callbackRequestSchema.safeParse({ ...OK, preferredTime: '', category: 'NIGHT' })
    expect(messageOf(result, 'preferredTime')).toBe('통화하기 좋은 시간을 골라 주세요.')
    expect(messageOf(result, 'category')).toBe('문의 종류를 골라 주세요.')
  })

  it('숨긴 칸의 값을 그대로 넘긴다', () => {
    expect(callbackRequestSchema.parse({ ...OK, website: 'http://spam.example' }).website).toBe(
      'http://spam.example'
    )
  })
})

describe('adminCallbackSchema', () => {
  it('이름과 문의 없이 번호만으로 등록할 수 있다. 일반 전화도 받는다', () => {
    expect(
      adminCallbackSchema.parse({ phone: '02-123-4567', category: 'OTHER', consent: true })
    ).toEqual({
      name: '',
      phone: '021234567',
      preferredTime: 'ANY',
      category: 'OTHER',
      question: '',
      consent: true,
    })
  })

  it('이름을 적으면 신청과 같은 규칙을 따른다', () => {
    const base = { phone: '010-1234-5678', category: 'APPLY', consent: true }
    expect(adminCallbackSchema.parse({ ...base, name: ' 김  철수 ' }).name).toBe('김 철수')
    expect(adminCallbackSchema.parse({ ...base, name: '   ' }).name).toBe('')
    expect(messageOf(adminCallbackSchema.safeParse({ ...base, name: '김1' }), 'name')).toBe(
      '이름은 한글이나 영문 2~20자로 적어 주세요.'
    )
  })

  it('번호 모양이 아니면 받지 않는다', () => {
    const result = adminCallbackSchema.safeParse({ phone: '1234', category: 'APPLY', consent: true })
    expect(messageOf(result, 'phone')).toContain('전화번호를 다시 확인해 주세요')
  })

  it('AI 비서가 다시 전화드린다고 알렸는지 확인해야 한다', () => {
    const result = adminCallbackSchema.safeParse({ phone: '010-1234-5678', category: 'APPLY' })
    expect(messageOf(result, 'consent')).toBe('AI 비서가 다시 전화드린다고 알렸는지 확인해 주세요.')
  })
})

describe('callbackPatchSchema', () => {
  it('답은 한 줄로 펴고, 빈 답도 받는다(지운다)', () => {
    expect(callbackPatchSchema.parse({ adminAnswer: ' 네\n됩니다 ' })).toEqual({ adminAnswer: '네 됩니다' })
    expect(callbackPatchSchema.parse({ adminAnswer: '' })).toEqual({ adminAnswer: '' })
  })

  it('결과와 다음에도 쓰기만 보내도 된다', () => {
    expect(callbackPatchSchema.parse({ status: 'NO_ANSWER' })).toEqual({ status: 'NO_ANSWER' })
    expect(callbackPatchSchema.parse({ reuseAnswer: false })).toEqual({ reuseAnswer: false })
  })

  it('바꿀 내용이 없거나 상태가 틀리면 받지 않는다', () => {
    expect(callbackPatchSchema.safeParse({}).success).toBe(false)
    expect(callbackPatchSchema.safeParse({ status: 'CALLED' }).success).toBe(false)
    expect(callbackPatchSchema.safeParse({ adminAnswer: '가'.repeat(301) }).success).toBe(false)
  })
})

describe('markCalledSchema', () => {
  it('요청 ID가 하나 이상이어야 한다', () => {
    expect(markCalledSchema.safeParse({ ids: [] }).success).toBe(false)
    expect(markCalledSchema.parse({ ids: ['a', 'b'] })).toEqual({ ids: ['a', 'b'] })
  })
})
