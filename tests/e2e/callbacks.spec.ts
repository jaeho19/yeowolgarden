import { expect, test, type Page } from '@playwright/test'

import {
  adminCookie,
  clearE2eCallbacks,
  countOtherCallTargets,
  memberCookie,
  openDevDb,
} from './helpers'

test.describe.configure({ mode: 'serial' })

async function reset() {
  const client = openDevDb()
  await clearE2eCallbacks(client)
  client.close()
}

test.beforeAll(reset)
test.afterAll(reset)

let seq = 0
/**
 * 시험마다 다른 접속 주소로 보낸다. 공개 API의 요청 제한(주소당 한 시간에 5번)이
 * 앞선 실행과 섞이지 않게 한다
 */
async function freshAddress(page: Page) {
  seq += 1
  await page.setExtraHTTPHeaders({ 'x-forwarded-for': `e2e-${Date.now()}-${seq}` })
}

async function fillRequest(
  page: Page,
  { phone, category, question }: { phone: string; category: string; question: string }
) {
  await page.getByLabel('이름', { exact: true }).fill('시험신청')
  await page.getByLabel('휴대폰 번호').fill(phone)
  await page.getByRole('radio', { name: '오전 (9시~12시)' }).check()
  await page.getByRole('radio', { name: category }).check()
  await page.getByLabel('궁금한 내용').fill(question)
  await page.getByRole('checkbox', { name: /AI 비서가 02로 시작하는 번호로/ }).check()
}

test('요청 화면에 질문 5개와 안내가 먼저 나온다', async ({ page }) => {
  await page.goto('/contact')

  await expect(page.getByRole('heading', { level: 1 })).toHaveText('전화 상담 요청')
  for (const q of [
    '신청은 언제부터인가요?',
    '어떻게 신청하나요?',
    '체험비는 얼마인가요?',
    '계좌번호를 알려 주세요.',
    '입금했는데 확인이 됐나요?',
  ]) {
    await expect(page.getByText(q, { exact: true })).toBeVisible()
  }
  await expect(page.getByText('요청을 남기시면 하루 이틀 안에 전화드립니다.')).toBeVisible()
  await expect(
    page.getByText('여월농장은 전화로 계좌번호를 알려 드리거나 입금을 요청하지 않습니다.')
  ).toBeVisible()
  // 휴대폰 아래쪽 고정 '자리 고르기' 버튼이 폼을 가리지 않는다
  await expect(page.getByRole('navigation', { name: '화면 아래 바로가기' })).toHaveCount(0)
})

test('빈 칸으로 보내면 입력란마다 알려 준다', async ({ page }) => {
  await page.goto('/contact')

  await page.getByRole('button', { name: '상담 요청 남기기' }).click()

  await expect(page.getByText('이름을 두 글자 이상 적어 주세요.')).toBeVisible()
  await expect(page.getByText(/휴대폰 번호를 다시 확인해 주세요/)).toBeVisible()
  await expect(page.getByText('통화하기 좋은 시간을 골라 주세요.')).toBeVisible()
  await expect(page.getByText('문의 종류를 골라 주세요.')).toBeVisible()
  await expect(page.getByText('AI 비서의 전화에 동의해 주세요.')).toBeVisible()

  // 한 칸을 고치면 그 칸의 안내만 사라진다
  await page.getByLabel('이름', { exact: true }).fill('시험신청')
  await expect(page.getByText('이름을 두 글자 이상 적어 주세요.')).toHaveCount(0)
  await expect(page.getByText('문의 종류를 골라 주세요.')).toBeVisible()
  await fillRequest(page, { phone: '010-0000-0001', category: '기타', question: '시험' })
  await expect(page.locator('form').getByRole('alert')).toHaveCount(0)
})

test('요청을 남기면 받았다고 나오고, 같은 번호로 다시 남기면 한 요청에 덧붙는다', async ({
  page,
}) => {
  await freshAddress(page)
  await page.goto('/contact')
  await fillRequest(page, {
    phone: '010-0000-0001',
    category: '기타',
    question: '시험 문의입니다',
  })
  await page.getByRole('button', { name: '상담 요청 남기기' }).click()
  await expect(page.getByText('요청을 받았습니다.')).toBeVisible()

  await page.goto('/contact')
  await fillRequest(page, {
    phone: '010-0000-0001',
    category: '체험비·입금',
    question: '두 번째 시험 문의',
  })
  await page.getByRole('button', { name: '상담 요청 남기기' }).click()
  await expect(page.getByText('요청을 받았습니다.')).toBeVisible()

  const client = openDevDb()
  const result = await client.execute(
    "SELECT category, question FROM callback_requests WHERE phone = '01000000001'"
  )
  client.close()
  expect(result.rows).toHaveLength(1)
  expect(String(result.rows[0].category)).toBe('OTHER')
  expect(String(result.rows[0].question)).toMatch(/^시험 문의입니다 \[추가 .+ · 체험비·입금\] 두 번째 시험 문의$/)
})

test('어드민이 아니면 로그인 화면으로 간다', async ({ page, context }) => {
  await page.goto('/admin/callbacks')
  await expect(page).toHaveURL(/\/admin\/login/)

  await context.addCookies([await memberCookie()])
  await page.goto('/admin/callbacks')
  await expect(page).toHaveURL(/\/admin\/login/)
})

test('답을 적고, 요청문을 복사하고, 발신함으로 표시하고, 완료로 표시한다', async ({
  page,
  context,
}) => {
  const client = openDevDb()
  const others = await countOtherCallTargets(client)
  client.close()
  test.skip(others > 0, '개발용 DB에 시험 번호가 아닌 처리 전 요청이 있다 (발신함 표시가 그 요청까지 센다)')

  await context.addCookies([await adminCookie()])
  await context.grantPermissions(['clipboard-read', 'clipboard-write'])
  page.on('dialog', (dialog) => void dialog.accept())
  await page.goto('/admin/callbacks')

  await expect(page.getByRole('heading', { level: 1 })).toHaveText('전화 요청')
  for (const title of [
    '오늘 요청문',
    '직접 회신 필요',
    '처리 전',
    '두 번 부재',
    '다음에도 쓰는 문답',
    '요청 직접 등록',
    '완료',
  ]) {
    await expect(
      page.getByRole('heading', { level: 2, name: new RegExp(`^${title}`) })
    ).toBeVisible()
  }
  await expect(page.getByText(/요약본에 아직 정하지 않은 항목이 5개/)).toBeVisible()

  const targets = page.locator('section[aria-labelledby="targets-heading"]')
  const card = targets.getByRole('listitem').filter({ hasText: '시험신청' })
  await expect(card).toContainText('010-0000-0001')
  await expect(card).toContainText('기타')

  await card.getByLabel('이 질문의 답').fill('시험 답입니다.')
  await card.getByRole('checkbox', { name: '다음에도 쓰기' }).check()
  await card.getByRole('button', { name: '답 저장' }).click()
  await expect(card.getByText('저장했습니다')).toBeVisible()
  await expect(
    page.locator('section[aria-labelledby="reused-heading"]').getByText('시험 답입니다.')
  ).toBeVisible()

  await page.getByRole('button', { name: '오늘 요청문 복사' }).click()
  await expect(page.getByText('복사했습니다. 피클 앱에 붙여 넣어 주세요.')).toBeVisible()
  const copied = await page.evaluate(() => navigator.clipboard.readText())
  expect(copied).toContain('# 여월농장 전화 상담 회신 요청')
  expect(copied).toContain('시험신청 · 010-0000-0001')
  expect(copied).toContain('운영자 답: 시험 답입니다.')
  expect(copied).toContain('## 운영자가 더한 문답')
  expect(copied).toContain('### 통화를 시작할 때')
  expect(copied).not.toMatch(/\d{3}-\d{4}-\d{4}-\d{2}/)

  await page.getByRole('button', { name: '발신함으로 표시' }).click()
  await expect(page.getByText(/1명을 발신함으로 표시했습니다/)).toBeVisible()
  await expect(card).toContainText('발신 1회')

  await card.getByRole('button', { name: '완료' }).click()
  const done = page.locator('section[aria-labelledby="done-heading"]')
  await expect(done.getByRole('listitem').filter({ hasText: '시험신청' })).toBeVisible()
  await expect(targets.getByRole('listitem').filter({ hasText: '시험신청' })).toHaveCount(0)
})

test('번호만 받아 직접 등록한다', async ({ page, context }) => {
  await context.addCookies([await adminCookie()])
  await page.goto('/admin/callbacks')

  const form = page.locator('section[aria-labelledby="register-heading"]')
  await form.getByLabel('전화번호').fill('010-0000-0002')
  await form.getByLabel('문의 종류').selectOption({ label: '체험비·입금' })
  await form.getByRole('checkbox').check()
  await form.getByRole('button', { name: '등록하기' }).click()
  await expect(form.getByText('등록했습니다. 오늘 요청문에 들어갑니다.')).toBeVisible()

  const card = page
    .locator('section[aria-labelledby="targets-heading"]')
    .getByRole('listitem')
    .filter({ hasText: '010-0000-0002' })
  await expect(card).toContainText('이름 모름')
  await expect(card).toContainText('직접 등록')
})
