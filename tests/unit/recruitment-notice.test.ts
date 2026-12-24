/**
 * 접수 공지 초안 (content/notice-2027-recruitment.md, 8단계)
 *
 * 운영자가 어드민 공지사항에 붙여 넣는다. 공지는 날짜를 설정에서 읽지 않으므로,
 * 초안의 날짜·금액·기한이 배포 때 들어가는 설정 기본값과 같은지 여기서 본다.
 * 옛 표현은 guide-copy.test.ts 가 content/ 를 함께 훑어 잡는다.
 */
import fs from 'node:fs'
import path from 'node:path'

import { describe, expect, it } from 'vitest'

import { CORPS } from '@/lib/corps'
import { PAYMENT_DAYS, formatDateKo, formatTimeKo } from '@/lib/deadline'
import { defaultSeasonSettings } from '@/lib/plot-seed'
import { FARM_PURPOSE, FARM_ROLE, FEE_MEANING, PRINCIPLES } from '@/lib/farm-purpose'
import { PRICE_SENTENCE } from '@/lib/pricing'
import { AnnouncementInputSchema } from '@/lib/schemas/announcement'
import { formatFullDateKo, seasonDates } from '@/lib/season-calendar'
import { SITE_SEASON_YEAR } from '@/lib/site-data'

const raw = fs.readFileSync(
  path.join(process.cwd(), 'content', 'notice-2027-recruitment.md'),
  'utf8'
)
const [titleLine, ...rest] = raw.split('\n')
const title = titleLine.replace(/^제목:\s*/, '')
const content = rest.join('\n').trim()

const settings = defaultSeasonSettings(SITE_SEASON_YEAR)
const dates = seasonDates({
  seasonYear: SITE_SEASON_YEAR,
  recruitment: { open: false, opensAt: new Date(settings.RECRUITMENT_OPENS_AT).toISOString() },
  seasonOpenDate: settings.SEASON_OPEN_DATE,
  refundDeadline: settings.REFUND_DEADLINE_DATE,
})

describe('접수 공지 초안', () => {
  it('어드민 공지 입력 규칙(제목 200자, 내용 5000자)에 맞는다', () => {
    expect(titleLine).toMatch(/^제목: /)
    const parsed = AnnouncementInputSchema.safeParse({
      title,
      content,
      isPinned: true,
      isVisible: true,
    })
    expect(parsed.success).toBe(true)
  })

  it('날짜가 시즌 설정 기본값과 같다', () => {
    const { opensAt, refundDeadline, refundCutoff, openDate, endDate } = dates
    expect(content).toContain(`${formatFullDateKo(opensAt!)} ${formatTimeKo(opensAt!)}`)
    expect(content).toContain(`${formatFullDateKo(refundDeadline!)}까지 취소하시면 전액 돌려드립니다`)
    expect(content).toContain(`${formatDateKo(refundCutoff!)}부터는 환불하지 않습니다`)
    expect(content).toContain(
      `시즌은 ${formatFullDateKo(openDate!)}에 열고 ${formatDateKo(endDate)}에 끝납니다`
    )
  })

  it('크기·체험비·입금 기한이 설정과 같다', () => {
    expect(content).toContain('구획은 3평과 5평 두 가지')
    expect(content).toContain(PRICE_SENTENCE)
    expect(content).toContain(`${PAYMENT_DAYS}일째 밤 12시까지`)
  })

  it('운영 취지, 지원하는 것, 재배 원칙을 알린다', () => {
    for (const text of [FARM_PURPOSE, FARM_ROLE, FEE_MEANING]) expect(content).toContain(text)
    expect(content).toContain('로터리 작업, 농업용수, 퇴비, 삽과 호미 같은 농기구, 씨앗을 지원합니다')
    expect(content).toContain('모종은 직접 준비해 주세요')
    for (const { title } of PRINCIPLES) expect(content).toContain(`- ${title}: `)
  })

  it('계좌번호·전화번호를 적지 않는다', () => {
    for (const corp of Object.values(CORPS)) {
      expect(raw).not.toContain(corp.account)
    }
    expect(raw).not.toMatch(/\d{2,4}-\d{3,4}-\d{4}/)
  })

  it('확인은 내 텃밭에서, 문의는 전화 상담 요청으로 안내한다', () => {
    expect(content).toContain("'내 텃밭'")
    expect(content).toContain("'전화 상담 요청'")
    expect(content).toContain('전화나 문자로 계좌번호를 알려 드리거나 입금을 요구하지 않습니다')
  })
})
