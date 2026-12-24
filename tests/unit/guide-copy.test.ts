/**
 * 홈페이지 문장이 운영 가이드라인과 같은지, 옛 방식의 표현이 다시 들어오지 않았는지 본다.
 * 가이드라인: docs/05-guide/farm-operating-guideline.md
 */
import fs from 'node:fs'
import path from 'node:path'

import { describe, expect, it } from 'vitest'

import { CORPS } from '@/lib/corps'
import { CONTACT_QUESTIONS, FAQ_GROUPS, contactFaq, faqGroups, guideFaq } from '@/lib/faq'
import { defaultSeasonSettings } from '@/lib/plot-seed'
import { FARM_PURPOSE, FARM_ROLE, FEE_MEANING, PRINCIPLES, SUPPORTS } from '@/lib/farm-purpose'
import { PRICE_BY_PYEONG, PRICE_SENTENCE } from '@/lib/pricing'
import type { SeasonLike } from '@/lib/season-calendar'
import { SITE_PLOTS, SITE_PLOT_COUNT_BY_PYEONG, SITE_SEASON_YEAR } from '@/lib/site-data'
import { termsArticles } from '@/lib/terms'
import { guideQa, guideRules, inGuideRules } from '@/tests/helpers/guideline'

/** 시드 기본값으로 읽은 설정 (배포 때 실제 DB에 들어가는 값) */
function defaultSeason(): SeasonLike {
  const dates = defaultSeasonSettings(SITE_SEASON_YEAR)
  return {
    seasonYear: SITE_SEASON_YEAR,
    recruitment: { open: false, opensAt: new Date(dates.RECRUITMENT_OPENS_AT).toISOString() },
    seasonOpenDate: dates.SEASON_OPEN_DATE,
    refundDeadline: dates.REFUND_DEADLINE_DATE,
  }
}

describe('자주 묻는 질문 = 가이드라인 11장', () => {
  const season = defaultSeason()
  const qa = guideQa()

  it('목록이 11장 표와 순서·글자까지 같다', () => {
    expect(guideFaq(season).map(({ q, a }) => ({ q, a }))).toEqual(qa)
  })

  it("'자주 묻는 질문'에는 전화에서만 쓰는 답을 뺀 질문이 모두 한 번씩 있다", () => {
    const onPage = faqGroups(season).flatMap((group) => group.items.map((item) => item.q))
    const expected = guideFaq(season)
      .filter((item) => !item.phoneOnly)
      .map((item) => item.q)
    expect([...onPage].sort()).toEqual([...expected].sort())
    expect(new Set(onPage).size).toBe(onPage.length)
    expect(FAQ_GROUPS.flatMap((group) => group.questions)).toHaveLength(onPage.length)
  })

  it("'전화 상담 요청'의 다섯 질문도 11장 답 그대로다", () => {
    const items = contactFaq(season)
    expect(items.map((item) => item.q)).toEqual(CONTACT_QUESTIONS)
    for (const item of items) {
      expect(qa).toContainEqual({ q: item.q, a: item.a })
    }
  })

  it('날짜가 비어 있으면 지어내지 않고 공지로 알린다고 쓴다', () => {
    const empty: SeasonLike = {
      seasonYear: 2027,
      recruitment: { open: false, opensAt: null },
      seasonOpenDate: null,
      refundDeadline: null,
    }
    const byQ = Object.fromEntries(guideFaq(empty).map((item) => [item.q, item.a]))
    expect(byQ['신청은 언제부터인가요?']).toContain('정해지면 공지사항으로 알려 드립니다')
    expect(byQ['환불이 되나요?']).toContain('정해지면 공지사항으로 알려 드립니다')
    expect(byQ['개장은 언제인가요?']).toContain('정해지면 공지사항으로 알려 드립니다')
  })
})

describe('이용약관 = 가이드라인 1~9장', () => {
  const rules = guideRules()

  it('모든 조항이 가이드라인에 글자 그대로 있다 (날짜 조항은 시드 기본값으로)', () => {
    for (const article of termsArticles(defaultSeason())) {
      for (const clause of article.clauses) {
        expect(inGuideRules(clause, rules), `${article.title}: ${clause}`).toBe(true)
      }
    }
  })

  it('환불은 날짜로 쓰고, 운영자가 정한 날짜다 (3월 31일까지, 4월 1일 0시부터 없음)', () => {
    const refund = termsArticles(defaultSeason()).find((a) => a.title.includes('환불'))
    expect(refund?.clauses).toContain('확정된 신청을 2027년 3월 31일(수)까지 취소하면 전액 환불한다.')
    expect(refund?.clauses).toContain('2027년 4월 1일(목) 0시부터는 환불하지 않는다. 예외는 없다.')
  })

  it('약관에 들어가기로 한 5·6·8·9장 규칙이 빠짐없이 있다', () => {
    const clauses = termsArticles(defaultSeason()).flatMap((article) => article.clauses)
    const text = clauses.join('\n')
    for (const must of [
      '농장 안에서는 담배를 피우지 않는다.',
      '불을 쓰는 조리는 하지 않는다. 도시락은 쉼터에서 먹는다.',
      '개인 쓰레기는 모두 되가져간다.',
      '지지대와 유인 줄은 자기 구획 안에 세운다.',
      '무농약, 무비료, 무비닐이 원칙이다.',
      '옆 구획에 피해를 주는 작물은 심지 않는다.',
      '자기 구획 번호를 확인하고 자기 구획만 가꾼다.',
      '한 달 넘게 돌보지 않아 풀이 옆 구획으로 넘어가면 농장이 정리를 요청한다.',
      '분실과 도난은 농장이 책임지지 않는다.',
    ]) {
      expect(text).toContain(must)
    }
  })
})

describe('숫자와 날짜가 가이드라인과 같다', () => {
  const rules = guideRules().join('\n')

  it('시드 기본값: 2월 1일 오전 10시 접수, 3월 31일 환불 마감, 4월 2일 개장', () => {
    expect(defaultSeasonSettings(2027)).toEqual({
      RECRUITMENT_OPENS_AT: '2027-02-01T10:00:00+09:00',
      REFUND_DEADLINE_DATE: '2027-03-31',
      SEASON_OPEN_DATE: '2027-04-02',
    })
    expect(rules).toContain('신청은 2027년 2월 1일(월) 오전 10시부터 받는다.')
    expect(rules).toContain('시즌은 2027년 4월 2일(금)에 열고 11월 30일(화)에 끝난다.')
  })

  it('체험비·크기·구획 수 (3평 10만 원, 5평 15만 원, 운영자 2026-12-08)', () => {
    expect(PRICE_BY_PYEONG).toEqual({ 3: 100_000, 5: 150_000 })
    expect(PRICE_SENTENCE).toBe('3평은 10만 원, 5평은 15만 원')
    expect(rules).toContain(`${PRICE_SENTENCE}이다. 한 시즌에 한 번 낸다.`)
    expect(rules).toContain('구획은 3평과 5평 두 가지다.')
    expect(rules).toContain(
      `구획은 ${SITE_PLOTS.length}개다. 3평이 ${SITE_PLOT_COUNT_BY_PYEONG[3]}개, 5평이 ${SITE_PLOT_COUNT_BY_PYEONG[5]}개다.`
    )
  })

  it('운영 취지와 체험비의 뜻은 가이드라인 문장을 존댓말로 옮긴 것이다', () => {
    const plain = (text: string) =>
      text
        .replace('텃밭입니다.', '텃밭이다.')
        .replace('둡니다.', '둔다.')
        .replace('푸는 곳입니다.', '푸는 곳이다.')
        .replace('적합하지 않습니다.', '적합하지 않다.')
        .replace('참여하시는 분은', '참여자는')
        .replace('가꾸십니다.', '가꾼다.')
        .replace('비용입니다.', '비용이다.')
    for (const text of [FARM_PURPOSE, FARM_ROLE, FEE_MEANING]) expect(rules).toContain(plain(text))
  })

  it('농장이 지원하는 것과 재배 원칙이 가이드라인과 같다 (운영자 2026-12-24)', () => {
    expect(rules).toContain(
      '농장은 로터리 작업, 농업용수, 퇴비, 삽과 호미 같은 농기구, 씨앗을 지원한다.'
    )
    expect(SUPPORTS.map((item) => item.title)).toEqual([
      '로터리 작업',
      '농업용수',
      '퇴비와 농기구',
      '씨앗',
    ])
    expect(rules).toContain('모종은 참여자가 직접 준비한다.')
    expect(PRINCIPLES.map((item) => item.title).join(', ')).toBe('무농약, 무비료, 무비닐')
    for (const { title } of PRINCIPLES) expect(rules).toContain(`${title}: `)
  })

  it('입금자명 예시가 있는 구획 번호다', () => {
    expect(rules).toContain('예: 홍길동27.')
    expect(SITE_PLOTS.some((plot) => plot.plotNumber === 27)).toBe(true)
  })

  it('두 법인 이름이 가이드라인의 예금주 안내와 같다', () => {
    const guide = fs.readFileSync(
      path.join(process.cwd(), 'docs', '05-guide', 'farm-operating-guideline.md'),
      'utf8'
    )
    for (const corp of Object.values(CORPS)) expect(guide).toContain(corp.name)
  })
})

/* ─────────────────────────────────────────────────────────
 * 옛 방식의 표현 (300구획, 인접 자동 배정, 여러 구좌, 신청번호 + 이메일 조회,
 * 입금 후 1~3일 내 운영자 확인, 옛 계좌 표기, 개장 전 환불)
 * ─────────────────────────────────────────────────────── */
const OLD_WORDS = [
  '300구획',
  '전 300',
  '구좌',
  '자동 배정',
  '인접',
  '동호회',
  '신청번호',
  '1~3일 내',
  'BANK_INFO_DISPLAY',
  'OPERATOR_PHONE',
  '/apply/status',
  '본인 조회',
  '3월 초',
  '11월 말',
  '(유)호정',
  '개장 전에 취소',
  '개장 전 취소',
  '분양 신청하기',
  '가족 단위',
  '하루 한 번 밤에',
  '주식회사 KJ팜',
  // 구획 크기 두 가지, 물품은 드리고 팔지 않음 (운영자 2026-12-08)
  '구획은 모두 5평',
  '모두 같은 크기',
  '모종을 팝니다',
  '퇴비·비료·모종',
  '요금',
  // 농사를 통한 치유를 돕는 곳. 땅을 빌려준다고도, 빌려주지 않는다고도 적지 않는다 (운영자 2026-12-24)
  '땅을 빌',
  '빌려주',
  '빌려 드',
  '분양',
  '임대',
  '주말 텃밭',
  '주말농장',
  '자릿값',
  '부삽',
  '모종 일부',
  '받고 싶은 모종',
  '저농약',
  '농약은 적게',
  '구획을 회수',
  // 비용 이름은 체험비 (운영자 2026-12-24)
  '참여비',
]

const SCAN_DIRS = ['app', 'components', 'lib', 'content']

function sourceFiles(dir: string): string[] {
  const out: string[] = []
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name)
    if (entry.isDirectory()) out.push(...sourceFiles(full))
    else if (/\.(tsx?|md|css)$/.test(entry.name)) out.push(full)
  }
  return out
}

describe('옛 방식의 표현이 없다', () => {
  const files = SCAN_DIRS.flatMap((dir) => sourceFiles(path.join(process.cwd(), dir)))

  it.each(OLD_WORDS)('%s', (word) => {
    const hits = files.filter((file) => fs.readFileSync(file, 'utf8').includes(word))
    expect(hits.map((file) => path.relative(process.cwd(), file))).toEqual([])
  })

  it('.env.example 에 옛 값이 없다', () => {
    const env = fs.readFileSync(path.join(process.cwd(), '.env.example'), 'utf8')
    expect(env).not.toContain('BANK_INFO_DISPLAY')
    expect(env).not.toContain('OPERATOR_PHONE')
  })
})
