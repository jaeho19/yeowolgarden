/**
 * 공개 페이지의 문구 (7단계). 문장의 기준은 운영 가이드라인이고, 날짜는 어드민 설정에서 읽는다.
 * 문장을 하나하나 맞추는 일은 tests/unit/guide-copy.test.ts 가 한다. 여기서는 화면에 제대로 나오는지 본다.
 */
import { expect, test, type Page } from '@playwright/test'

import { privacyEffectiveLabel } from '@/lib/privacy-policy'
import { SITE_PLOTS } from '@/lib/site-data'

import { openDevDb, refundDeadlineOf } from './helpers'

const PAGES = ['/', '/plots', '/faq', '/terms', '/privacy', '/about', '/access', '/notice', '/contact']

const OLD_WORDS = ['300구획', '구좌', '인접', '동호회', '신청번호', '신청 조회', '분양', '주말 텃밭', '부삽', '(유)호정']

/** 'YYYY-MM-DD' → { y, m, d } (앞의 0 없이) */
function ymd(date: string) {
  const [y, m, d] = date.split('-').map(Number)
  return { y, m, d }
}

async function bodyText(page: Page): Promise<string> {
  return page.locator('body').innerText()
}

test('옛 방식의 표현이 어느 공개 페이지에도 없다', async ({ page }) => {
  for (const path of PAGES) {
    await page.goto(path)
    const text = await bodyText(page)
    for (const word of OLD_WORDS) {
      expect(text, `${path} 에 '${word}'`).not.toContain(word)
    }
  }
})

test('홈: 규모·체험비와 자리 고르기·내 텃밭, 시즌 일정', async ({ page }) => {
  await page.goto('/')

  await expect(page.getByText(`${SITE_PLOTS.length}구획`, { exact: true })).toBeVisible()
  await expect(page.getByText('3평·5평', { exact: true })).toBeVisible()
  await expect(page.getByText('3평 10만 원', { exact: true }).first()).toBeVisible()
  await expect(page.getByText('5평 15만 원', { exact: true }).first()).toBeVisible()
  for (const label of ['신청 시작', '환불 마감', '개장', '시즌 끝']) {
    await expect(page.getByText(label, { exact: true })).toBeVisible()
  }

  // 휴대폰: 버튼은 화면 아래에 한 번만 있다
  const bottom = page.getByRole('navigation', { name: '화면 아래 바로가기' })
  await expect(bottom.getByRole('link', { name: '자리 고르기' })).toHaveAttribute('href', '/apply')
  await expect(bottom.getByRole('link', { name: '내 텃밭' })).toHaveAttribute('href', '/my')
  const main = page.getByRole('main')
  await expect(main.getByRole('link', { name: /자리 고르기/ })).toHaveCount(0)

  // 넓은 화면: 아래 버튼이 없고 첫 화면 글 옆에 있다
  await page.setViewportSize({ width: 1280, height: 800 })
  await expect(bottom).toBeHidden()
  await expect(main.getByRole('link', { name: '자리 고르기 →' })).toHaveAttribute('href', '/apply')
  await expect(main.getByRole('link', { name: '내 텃밭' })).toHaveAttribute('href', '/my')
})

test('휴대폰 메뉴에 자리 고르기와 내 텃밭이 있다', async ({ page }) => {
  await page.goto('/plots')
  await page.getByRole('button', { name: '메뉴 열기' }).click()

  const menu = page.getByRole('navigation', { name: '모바일 메뉴' })
  await expect(menu.getByRole('link', { name: '자리 고르기' })).toHaveAttribute('href', '/apply')
  await expect(menu.getByRole('link', { name: '내 텃밭' })).toHaveAttribute('href', '/my')
})

test('하단에 두 법인과 전화 상담 요청이 있다', async ({ page }) => {
  await page.goto('/')
  const footer = page.getByRole('contentinfo')

  await expect(footer).toContainText('농업회사법인 유한회사 호정')
  await expect(footer).toContainText('농업회사법인 주식회사 케이제이팜')
  const shortcuts = footer.getByRole('navigation', { name: '바로가기' })
  await expect(shortcuts.getByRole('link', { name: '전화 상담 요청' })).toHaveAttribute(
    'href',
    '/contact'
  )
  await expect(shortcuts.getByRole('link', { name: '내 텃밭' })).toHaveAttribute('href', '/my')
})

test('오시는 길: 약도와 걷는 거리, 걸어오는 순서가 있다', async ({ page }) => {
  await page.goto('/access')

  await expect(page.getByRole('img', { name: /5번 출구에서 소사로를 따라/ })).toBeVisible()
  await expect(page.getByText('지도 자료 © OpenStreetMap 기여자')).toBeVisible()
  await expect(
    page.getByText('부천종합운동장역 7호선 5번 출구에서 약 900m · 도보 약 12분')
  ).toBeVisible()
  const walk = page.getByRole('region', { name: '역에서 걸어오는 길' })
  await expect(walk.getByRole('listitem')).toHaveCount(7)
  await expect(walk.getByRole('listitem').first()).toContainText('부천종합운동장역')
  await expect(walk.getByRole('listitem').last()).toContainText('여월농장')
})

test('갤러리: 사진을 누르면 크게 보고 옆 사진으로 넘긴다', async ({ page }) => {
  await page.goto('/gallery')
  await expect(page.getByRole('heading', { level: 1, name: '5월의 여월농장' })).toBeVisible()

  await page.getByRole('button', { name: /숲을 낀 텃밭 흙길 크게 보기/ }).click()
  const viewer = page.getByRole('dialog')
  await expect(viewer.getByText('2 / 7')).toBeVisible()
  await viewer.getByRole('button', { name: '다음 이미지' }).click()
  await expect(viewer.getByText('3 / 7')).toBeVisible()
  await page.keyboard.press('Escape')
  await expect(viewer).toBeHidden()
})

test('참여 안내: 계좌번호는 적지 않고 입금자명과 확인 시각을 알린다', async ({ page }) => {
  await page.goto('/plots')

  await expect(page.getByRole('heading', { level: 1 })).toContainText('지도에서 직접 고릅니다')
  await expect(page.getByText('예: 홍길동27')).toBeVisible()
  await expect(page.getByText(/그 뒤에는 매일 밤 9시에 확인합니다/)).toBeVisible()
  await expect(page.getByText('여월농장은 전화나 문자로 입금을 요구하지 않습니다.')).toBeVisible()

  const text = await bodyText(page)
  expect(text).not.toMatch(/351-1404/)
})

test('자주 묻는 질문과 약관의 환불 날짜가 설정과 같다', async ({ page }) => {
  const client = openDevDb()
  const deadline = await refundDeadlineOf(client)
  client.close()

  await page.goto('/faq')
  for (const group of ['여월농장', '신청', '체험비·입금·환불', '이용', '재배', '문의']) {
    await expect(page.getByRole('heading', { level: 2, name: group, exact: true })).toBeVisible()
  }
  await page.getByRole('button', { name: '환불이 되나요?' }).click()
  if (deadline) {
    const { y, m, d } = ymd(deadline)
    await expect(
      page.getByText(`${y}년 ${m}월 ${d}일까지 취소하시면 전액 돌려드립니다.`, { exact: false })
    ).toBeVisible()
  } else {
    await expect(page.getByText(/환불 마감일은 정해지면 공지사항으로 알려 드립니다/)).toBeVisible()
  }

  await page.goto('/terms')
  await expect(page.getByRole('heading', { level: 2, name: /^제\d+조/ })).toHaveCount(10)
  await expect(page.getByRole('cell', { name: '112, 112-1, 112-2' })).toBeVisible()
  await expect(page.getByRole('cell', { name: '111, 111-1, 111-2' })).toBeVisible()
  if (deadline) {
    const { y, m, d } = ymd(deadline)
    await expect(page.getByText(new RegExp(`확정된 신청을 ${y}년 ${m}월 ${d}일\\(.\\)까지 취소하면 전액 환불한다`))).toBeVisible()
    await expect(page.getByText(/0시부터는 환불하지 않는다\. 예외는 없다\./)).toBeVisible()
  }
})

test('개인정보 처리방침: 받지 않는 것과 맡기는 곳', async ({ page }) => {
  await page.goto('/privacy')

  await expect(page.getByText('받지 않는 것', { exact: true })).toBeVisible()
  await expect(page.getByText(/주민등록번호와 이메일은 받지 않습니다/)).toBeVisible()
  await expect(page.getByRole('cell', { name: 'Turso' })).toBeVisible()
  await expect(page.getByRole('cell', { name: '일본 (도쿄의 서버)' })).toBeVisible()
  // 피클의 나라는 비워 두지 않는다 (8단계: 피클 처리방침에서 확인)
  await expect(page.getByRole('row', { name: /피클/ }).getByRole('cell').last()).toHaveText('미국')
  await expect(page.getByText(/시즌이 끝나고\(11월 30일\) 1년 동안 보관한 뒤 지웁니다/)).toBeVisible()

  // 시행일은 배포하는 날 넣는다. 넣기 전에는 시행일 줄이 없다 (lib/privacy-policy.ts)
  const effective = privacyEffectiveLabel()
  if (effective) {
    await expect(page.getByText(`시행일: ${effective}`)).toBeVisible()
  } else {
    await expect(page.getByText(/시행일:/)).toHaveCount(0)
  }
})
