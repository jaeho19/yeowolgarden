import { describe, expect, it } from 'vitest'

import {
  candidatesFor,
  matchDeposit,
  splitDepositor,
  type Deposit,
  type MatchApplication,
} from '@/lib/bank/match'

/** 입금 대기 신청. id 는 'app-<구획번호>' 다 */
function app(
  plotNumber: number,
  applicantName: string,
  over: Partial<MatchApplication> = {}
): MatchApplication {
  return {
    id: `app-${plotNumber}`,
    status: 'PENDING_PAYMENT',
    plotNumber,
    corp: 'HOJEONG',
    applicantName,
    altDepositorName: null,
    depositorName: `${applicantName.replace(/\s+/g, '')}${plotNumber}`,
    amountKrw: 100_000,
    ...over,
  }
}

/** 호정 계좌에 들어온 10만 원 */
function deposit(depositor: string, over: Partial<Deposit> = {}): Deposit {
  return { corp: 'HOJEONG', amountKrw: 100_000, depositor, ...over }
}

const matched = (applicationId: string) => ({ status: 'MATCHED', applicationId })
const wrongAccount = (applicationId: string) => ({
  status: 'WRONG_ACCOUNT',
  applicationId,
})
const unmatched = (reason: string, applicationId: string | null = null) => ({
  status: 'UNMATCHED',
  reason,
  applicationId,
})

describe('splitDepositor (규칙 1)', () => {
  it.each([
    ['홍길동27', '홍길동27', '홍길동', 27],
    ['홍 길동(27)', '홍길동27', '홍길동', 27],
    ['홍길동', '홍길동', '홍길동', null],
    [' 홍길동-027 ', '홍길동027', '홍길동', 27],
    ['홍길동（２７）', '홍길동27', '홍길동', 27],
    ['john smith 5', 'JOHNSMITH5', 'JOHNSMITH', 5],
    ['27', '27', '', 27],
    ['(주)가나다', '주가나다', '주가나다', null],
    ['***', '', '', null],
  ])('%s', (raw, full, name, number) => {
    expect(splitDepositor(raw)).toEqual({ full, name, number })
  })
})

describe('matchDeposit', () => {
  describe('규칙 2: 숫자가 있으면 그 번호 구획의 입금 대기 신청', () => {
    it('이름과 번호가 맞으면 확정', () => {
      const apps = [app(27, '홍길동'), app(28, '김영희')]
      expect(matchDeposit(deposit('홍길동27'), apps)).toEqual(matched('app-27'))
    })

    it('공백·괄호가 섞여도 같은 것으로 본다', () => {
      const apps = [app(27, '홍길동')]
      expect(matchDeposit(deposit('홍 길동(27)'), apps)).toEqual(matched('app-27'))
    })

    it('이름이 같은 사람이 둘이어도 번호로 가린다', () => {
      const apps = [app(27, '홍길동'), app(50, '홍길동')]
      expect(matchDeposit(deposit('홍길동50'), apps)).toEqual(matched('app-50'))
    })

    it('구획이 다른 법인 것이면 자동으로 확정하지 않는다', () => {
      const apps = [app(88, '홍길동', { corp: 'KJFARM' })]
      expect(matchDeposit(deposit('홍길동88'), apps)).toEqual(wrongAccount('app-88'))
    })

    it('영문 이름은 대소문자를 가리지 않는다', () => {
      const apps = [app(5, 'John Smith')]
      expect(matchDeposit(deposit('JOHN SMITH5'), apps)).toEqual(matched('app-5'))
    })
  })

  describe('규칙 3: 숫자가 없거나 번호로 못 찾으면 이름으로', () => {
    it('이름이 같은 입금 대기 신청이 1건이면 확정', () => {
      const apps = [app(27, '홍길동'), app(28, '김영희')]
      expect(matchDeposit(deposit('홍길동'), apps)).toEqual(matched('app-27'))
    })

    it('2건 이상이면 AMBIGUOUS', () => {
      const apps = [app(27, '홍길동'), app(50, '홍길동')]
      expect(matchDeposit(deposit('홍길동'), apps)).toEqual(unmatched('AMBIGUOUS'))
    })

    it('번호를 틀리게 적어도 이름이 1건이면 확정', () => {
      const apps = [app(27, '홍길동'), app(72, '김영희')]
      expect(matchDeposit(deposit('홍길동72'), apps)).toEqual(matched('app-27'))
    })

    it('이름 뒤에 다른 숫자를 붙여도 이름이 1건이면 확정', () => {
      const apps = [app(27, '홍길동')]
      expect(matchDeposit(deposit('홍길동1234'), apps)).toEqual(matched('app-27'))
    })

    it('이 계좌의 법인 것을 먼저 본다', () => {
      const apps = [app(27, '홍길동'), app(88, '홍길동', { corp: 'KJFARM' })]
      expect(matchDeposit(deposit('홍길동'), apps)).toEqual(matched('app-27'))
      expect(matchDeposit(deposit('홍길동', { corp: 'KJFARM' }), apps)).toEqual(
        matched('app-88')
      )
    })

    it('이 법인에는 없고 다른 법인에 1건이면 다른 계좌 입금', () => {
      const apps = [app(88, '홍길동', { corp: 'KJFARM' })]
      expect(matchDeposit(deposit('홍길동'), apps)).toEqual(wrongAccount('app-88'))
    })

    it('기한이 지났어도 해제 전이면 후보다 (상태만 본다)', () => {
      const apps = [app(27, '홍길동')]
      expect(matchDeposit(deposit('홍길동'), apps)).toEqual(matched('app-27'))
    })
  })

  describe('다른 이름으로 입금했어요', () => {
    it('실제 입금자명으로 찾는다', () => {
      const apps = [app(27, '홍길동', { altDepositorName: '김영희' })]
      expect(matchDeposit(deposit('김영희'), apps)).toEqual(matched('app-27'))
      expect(matchDeposit(deposit('김영희27'), apps)).toEqual(matched('app-27'))
    })

    it('신청자 이름으로도 여전히 찾는다', () => {
      const apps = [app(27, '홍길동', { altDepositorName: '김영희' })]
      expect(matchDeposit(deposit('홍길동27'), apps)).toEqual(matched('app-27'))
    })

    it('실제 입금자명에 숫자를 붙여 적어도 찾는다', () => {
      const apps = [app(27, '홍길동', { altDepositorName: '김영희 27' })]
      expect(matchDeposit(deposit('김영희'), apps)).toEqual(matched('app-27'))
      expect(matchDeposit(deposit('김영희(27)'), apps)).toEqual(matched('app-27'))
    })

    it('숫자로 끝나는 상호도 찾는다', () => {
      const apps = [app(27, '홍길동', { altDepositorName: '가나다상회1004' })]
      expect(matchDeposit(deposit('가나다상회1004'), apps)).toEqual(matched('app-27'))
    })
  })

  describe('규칙 4: 금액', () => {
    it('금액이 다르면 확정하지 않고 후보를 남긴다', () => {
      const apps = [app(27, '홍길동')]
      expect(matchDeposit(deposit('홍길동27', { amountKrw: 10_000 }), apps)).toEqual(
        unmatched('AMOUNT_MISMATCH', 'app-27')
      )
      expect(matchDeposit(deposit('홍길동', { amountKrw: 200_000 }), apps)).toEqual(
        unmatched('AMOUNT_MISMATCH', 'app-27')
      )
    })

    it('다른 계좌로 보낸 입금도 금액이 다르면 AMOUNT_MISMATCH', () => {
      const apps = [app(88, '홍길동', { corp: 'KJFARM' })]
      expect(matchDeposit(deposit('홍길동88', { amountKrw: 1 }), apps)).toEqual(
        unmatched('AMOUNT_MISMATCH', 'app-88')
      )
    })

    it('후보가 없는 입금은 금액과 상관없이 NO_CANDIDATE', () => {
      expect(
        matchDeposit(deposit('퇴비대금', { amountKrw: 35_000 }), [app(27, '홍길동')])
      ).toEqual(unmatched('NO_CANDIDATE'))
    })
  })

  describe('규칙 5: 후보가 없을 때', () => {
    it('맞는 이름이 없으면 NO_CANDIDATE', () => {
      expect(matchDeposit(deposit('박철수'), [app(27, '홍길동')])).toEqual(
        unmatched('NO_CANDIDATE')
      )
      expect(matchDeposit(deposit(''), [app(27, '홍길동')])).toEqual(
        unmatched('NO_CANDIDATE')
      )
      expect(matchDeposit(deposit('27'), [app(27, '홍길동')])).toEqual(
        unmatched('NO_CANDIDATE')
      )
    })

    it('해제된 신청과 이름이 같으면 ALREADY_RELEASED 로 그 신청을 가리킨다', () => {
      const apps = [app(27, '홍길동', { status: 'RELEASED' })]
      expect(matchDeposit(deposit('홍길동27'), apps)).toEqual(
        unmatched('ALREADY_RELEASED', 'app-27')
      )
      expect(matchDeposit(deposit('홍길동'), apps)).toEqual(
        unmatched('ALREADY_RELEASED', 'app-27')
      )
    })

    it('해제된 신청이 여러 건이면 가리키지 않는다', () => {
      const apps = [
        app(27, '홍길동', { status: 'RELEASED' }),
        app(50, '홍길동', { status: 'RELEASED' }),
      ]
      expect(matchDeposit(deposit('홍길동'), apps)).toEqual(
        unmatched('ALREADY_RELEASED', null)
      )
    })

    it('해제된 뒤 다시 신청해 입금 대기면 새 신청을 확정한다', () => {
      const apps = [
        app(27, '홍길동', { id: 'old', status: 'RELEASED' }),
        app(30, '홍길동', { id: 'new' }),
      ]
      expect(matchDeposit(deposit('홍길동30'), apps)).toEqual(matched('new'))
      expect(matchDeposit(deposit('홍길동'), apps)).toEqual(matched('new'))
    })

    it('같은 번호·같은 이름의 신청이 이미 확정이면 ALREADY_CONFIRMED (두 번 보낸 입금)', () => {
      const apps = [app(27, '홍길동', { status: 'CONFIRMED' })]
      expect(matchDeposit(deposit('홍길동27'), apps)).toEqual(
        unmatched('ALREADY_CONFIRMED', 'app-27')
      )
      expect(matchDeposit(deposit('홍길동'), apps)).toEqual(
        unmatched('ALREADY_CONFIRMED', 'app-27')
      )
    })

    it('두 번 보낸 입금이 이름이 같은 다른 사람의 신청을 확정하지 않는다', () => {
      const apps = [app(27, '홍길동', { status: 'CONFIRMED' }), app(50, '홍길동')]
      expect(matchDeposit(deposit('홍길동27'), apps)).toEqual(
        unmatched('ALREADY_CONFIRMED', 'app-27')
      )
      // 이름만 쓴 입금은 입금 대기인 쪽의 것이다
      expect(matchDeposit(deposit('홍길동'), apps)).toEqual(matched('app-50'))
    })
  })

  describe('규칙 6: 은행이 잘라 찍은 입금자명', () => {
    it("'이름+구획번호'의 앞부분과 같고 4자 이상이면 같은 것으로 본다", () => {
      const apps = [app(27, 'Alexander Smith')]
      expect(matchDeposit(deposit('ALEXANDERSM'), apps)).toEqual(matched('app-27'))
      expect(matchDeposit(deposit('ALEX'), apps)).toEqual(matched('app-27'))
    })

    it('3자 이하는 인정하지 않는다', () => {
      const apps = [app(27, 'Alexander Smith')]
      expect(matchDeposit(deposit('ALE'), apps)).toEqual(unmatched('NO_CANDIDATE'))
    })

    it('번호가 잘려도 이름으로 찾는다', () => {
      const apps = [app(102, '남궁민수'), app(10, '김영희')]
      expect(matchDeposit(deposit('남궁민수10'), apps)).toEqual(matched('app-102'))
    })

    it('정확히 같은 이름이 있으면 앞부분만 같은 것은 보지 않는다', () => {
      const apps = [app(27, '김민수진'), app(28, '김민수진솔')]
      expect(matchDeposit(deposit('김민수진'), apps)).toEqual(matched('app-27'))
    })

    it('앞부분이 같은 신청이 여러 건이면 AMBIGUOUS', () => {
      const apps = [app(27, 'Alexander Smith'), app(28, 'Alexander Smythe')]
      expect(matchDeposit(deposit('ALEXANDERSM'), apps)).toEqual(
        unmatched('AMBIGUOUS')
      )
    })
  })
})

describe('candidatesFor (어드민 화면의 추정 후보)', () => {
  const ids = (list: MatchApplication[]) => list.map((a) => a.id)

  it('이름이 같은 입금 대기 신청을 모두 보여 준다', () => {
    const apps = [app(27, '홍길동'), app(50, '홍길동'), app(28, '김영희')]
    expect(ids(candidatesFor(deposit('홍길동'), apps))).toEqual(['app-27', 'app-50'])
  })

  it('번호까지 맞는 신청이 있으면 그것만 보여 준다', () => {
    const apps = [app(27, '홍길동'), app(50, '홍길동')]
    expect(ids(candidatesFor(deposit('홍길동50', { amountKrw: 1 }), apps))).toEqual([
      'app-50',
    ])
  })

  it('입금 대기, 해제, 확정 순으로 보여 준다', () => {
    const apps = [
      app(10, '홍길동', { status: 'CONFIRMED' }),
      app(20, '홍길동', { status: 'RELEASED' }),
      app(30, '홍길동'),
    ]
    expect(ids(candidatesFor(deposit('홍길동'), apps))).toEqual([
      'app-30',
      'app-20',
      'app-10',
    ])
  })

  it('맞는 이름이 없으면 빈 목록', () => {
    expect(candidatesFor(deposit('박철수'), [app(27, '홍길동')])).toEqual([])
  })
})
