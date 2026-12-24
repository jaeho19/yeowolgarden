import { describe, expect, it } from 'vitest'

import { DomainError, ERRORS } from '@/lib/errors'

describe('DomainError', () => {
  it('코드에 맞는 HTTP 상태와 문장을 갖는다', () => {
    const error = new DomainError('PLOT_TAKEN')
    expect(error).toBeInstanceOf(Error)
    expect(error.code).toBe('PLOT_TAKEN')
    expect(error.status).toBe(409)
    expect(error.message).toBe('방금 다른 분이 먼저 신청했습니다.')
  })

  it('문장을 따로 줄 수 있다', () => {
    const error = new DomainError('NOT_FOUND', '없는 구획입니다.')
    expect(error.status).toBe(404)
    expect(error.message).toBe('없는 구획입니다.')
  })

  it('신청 오류의 상태 코드는 설계서 6.2의 표와 같다', () => {
    expect(ERRORS.PLOT_TAKEN.status).toBe(409)
    expect(ERRORS.ALREADY_APPLIED.status).toBe(409)
    expect(ERRORS.PHONE_ALREADY_USED.status).toBe(409)
    expect(ERRORS.RECRUITMENT_CLOSED.status).toBe(403)
    expect(ERRORS.TOO_MANY_RELEASES.status).toBe(403)
    expect(ERRORS.VALIDATION_FAILED.status).toBe(400)
  })

  it('입금 대조 오류의 상태 코드', () => {
    expect(ERRORS.BAD_FILE.status).toBe(400)
    expect(ERRORS.TX_ALREADY_HANDLED.status).toBe(409)
    expect(ERRORS.NOT_LINKABLE.status).toBe(409)
    expect(ERRORS.NOT_RELEASED.status).toBe(409)
    expect(ERRORS.PLOT_NOT_AVAILABLE.status).toBe(409)
    expect(ERRORS.APPLICANT_HAS_ACTIVE.status).toBe(409)
    expect(ERRORS.PAYLOAD_TOO_LARGE.status).toBe(413)
  })

  it('어드민 신청·구획 오류의 상태 코드', () => {
    expect(ERRORS.NOT_ACTIVE.status).toBe(409)
    expect(ERRORS.OPEN_DEPOSIT_FIRST.status).toBe(409)
    expect(ERRORS.NOT_REFUND_DUE.status).toBe(409)
    expect(ERRORS.PLOT_IN_USE.status).toBe(409)
  })
})
