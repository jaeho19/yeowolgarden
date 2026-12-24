import { describe, expect, it } from 'vitest'

import { buildRequestText, countUndecided } from '@/lib/callback-text'
import { CORPS } from '@/lib/corps'
import { readPickleBrief } from '@/lib/pickle-brief'
import { guideQa } from '@/tests/helpers/guideline'

const ACCOUNT_RE = /\d{3}-?\d{4}-?\d{4}-?\d{2}/

describe('피클 요약본 (content/pickle-brief.md)', () => {
  const brief = readPickleBrief()

  it('운영자 메모는 빠지고 통화 원칙으로 시작한다', () => {
    expect(brief).not.toContain('<!--')
    expect(brief.startsWith('## 통화를 시작할 때\n')).toBe(true)
  })

  it('첫 멘트, 마칠 때 멘트, 모를 때 멘트가 가이드라인 10장 그대로다', () => {
    expect(brief).toContain(
      '"안녕하세요. 여월농장 AI 비서입니다. 전화 상담을 요청하셔서 연락드렸습니다."'
    )
    expect(brief).toContain('"신청과 확인은 여월농장 홈페이지에서 하실 수 있습니다."')
    expect(brief).toContain('"그 부분은 확인해서 다시 전화드리겠습니다."')
  })

  it('전화로 계좌를 알려 주지 않는다. 계좌번호가 없다', () => {
    expect(brief).toContain('계좌번호를 알려 드리거나 입금을 요청하지 않습니다')
    for (const corp of Object.values(CORPS)) {
      expect(brief).not.toContain(corp.account)
      expect(brief).not.toContain(corp.account.replace(/-/g, ''))
    }
    expect(brief).not.toMatch(ACCOUNT_RE)
  })

  it('운영자가 정한 통화 시간이 있다', () => {
    expect(brief).toContain('오전 9시부터 오후 6시 사이에 겁니다.')
  })

  it('대신 신청해 달라는 요청은 홈페이지로 안내하고, 막힌 신청은 운영자에게 넘긴다 (운영자, 2026-12-08)', () => {
    expect(brief).toContain('"신청은 홈페이지에서만 받습니다"라고 말합니다.')
    expect(brief).toContain(
      '- 환불 요구, 다툼, 사고, 온라인 신청이 막혔다는 문의는 운영자에게 넘깁니다.'
    )
    expect(brief).not.toContain('대리 신청')
    expect(brief).toContain('입금도 화면에 나온 그 이름으로 해 주세요.')
  })

  it('입금 확인은 문자 없이 내 텃밭에서, 운영자가 정한 시각에', () => {
    expect(brief).toContain('2월 1일부터 3일까지는 오전 10시부터 밤 10시까지 한 시간마다 확인합니다.')
    expect(brief).toContain('그 뒤에는 매일 밤 9시에 확인합니다.')
    expect(brief).toContain('문자는 따로 보내 드리지 않습니다.')
  })

  it('환불은 날짜로 말하고, 운영자가 정한 날짜다', () => {
    expect(brief).toContain(
      '- 환불이 되나요? → 2027년 3월 31일까지 취소하시면 전액 돌려드립니다. 4월 1일부터는 환불하지 않습니다.'
    )
    expect(brief).not.toContain('개장 전에 취소하시면')
  })

  it('가이드라인 11장의 질문과 답이 글자 그대로, 같은 수만큼 있다', () => {
    const qa = guideQa()
    expect(qa.length).toBeGreaterThanOrEqual(38)
    for (const { q, a } of qa) {
      expect(brief).toContain(`- ${q} → ${a}\n`)
    }
    expect(brief.match(/^- .+[?.] → /gm)?.length ?? 0).toBe(qa.length)
  })

  it('임대 이야기를 꺼내지 않고, 치료 효과를 말하지 않는다 (운영자, 2026-12-24)', () => {
    expect(brief).toContain('대규모로 농사를 짓기에는 적합하지 않습니다')
    expect(brief).toContain('구획 하나를 맡아 가꾸시는 것입니다')
    expect(brief).toContain('치료 효과가 있다고 말하지 않습니다')
  })

  it('정하지 않은 5개는 [미정]으로 비워 둔다', () => {
    expect(countUndecided(brief)).toBe(5)
    for (const item of ['자물쇠 번호', '현금영수증', '농기구', '씨앗', '줄기와 잎']) {
      expect(brief).toMatch(new RegExp(`^- .*${item}.*\\[미정\\]$`, 'm'))
    }
    for (const decided of ['운영시간', '흡연', '쓰레기 처리', '개장일과 종료일']) {
      expect(brief).not.toMatch(new RegExp(`^- .*${decided}.*\\[미정\\]$`, 'm'))
    }
  })

  it('요청문에 그대로 들어가고, 요청문에도 계좌번호가 없다', () => {
    const text = buildRequestText({
      brief,
      reused: [],
      targets: [],
      now: new Date('2027-02-01T10:00:00+09:00'),
    })
    expect(text).toContain('### 통화를 시작할 때\n')
    expect(text).not.toMatch(ACCOUNT_RE)
  })
})
