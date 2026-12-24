import { expect, test, type Page } from '@playwright/test'

import {
  adminCookie,
  clearE2eApplications,
  clearE2eBank,
  corpOfPlot,
  firstAvailablePlot,
  hasIngestToken,
  memberCookie,
  openDevDb,
  refundDeadlineOf,
  sendDeposits,
  plotPrice,
  plotPriceText,
} from './helpers'

test.describe.configure({ mode: 'serial' })

const NAME = '시험이'

async function reset() {
  const client = openDevDb()
  await clearE2eApplications(client)
  await clearE2eBank(client)
  client.close()
}

test.beforeAll(reset)
test.afterAll(reset)

async function plotCode(page: Page, plotNumber: number): Promise<string | undefined> {
  const res = await page.request.get('/api/plots/status')
  const body = (await res.json()) as { plots: { n: number; s: string }[] }
  return body.plots.find((p) => p.n === plotNumber)?.s
}

/** 시험 회원이 홈페이지로 신청한다 (신청은 홈페이지에서만 받는다) */
async function applyAsMember(page: Page, plotNumber: number) {
  const res = await page.request.post('/api/applications', {
    data: {
      plotNumber,
      name: NAME,
      phone: '010-0000-0001',
      termsAgreed: true,
      privacyAgreed: true,
    },
  })
  expect(res.status()).toBe(201)
}

test('어드민이 아니면 로그인 화면으로 간다', async ({ page, context }) => {
  await page.goto('/admin/applications')
  await expect(page).toHaveURL(/\/admin\/login/)

  await context.addCookies([await memberCookie()])
  await page.goto('/admin/applications')
  await expect(page).toHaveURL(/\/admin\/login/)
})

test('신청 관리에는 신청을 넣는 버튼이 없다', async ({ page, context }) => {
  await context.addCookies([await adminCookie()])
  await page.goto('/admin/applications')

  await expect(page.getByRole('heading', { level: 1 })).toHaveText('신청 관리')
  await expect(page.getByText('신청은 홈페이지에서만 받습니다.')).toBeVisible()
  await expect(page.getByRole('link', { name: '대리 신청' })).toHaveCount(0)

  // 예전 대리 신청 주소는 없다
  const res = await page.goto('/admin/applications/new')
  expect(res?.status()).toBe(404)
})

test('입금 전 신청을 취소하면 환불 없이 구획이 풀리고 내 텃밭에 나온다', async ({
  page,
  context,
}) => {
  const client = openDevDb()
  const plot = await firstAvailablePlot(client)
  client.close()

  await context.addCookies([await memberCookie(), await adminCookie()])
  await applyAsMember(page, plot)
  expect(await plotCode(page, plot)).toBe('H')

  await page.goto(`/admin/applications?q=${plot}`)
  const card = page.getByRole('listitem').filter({ hasText: `${plot}번 구획` }).first()
  await expect(card).toContainText(NAME)
  await expect(card).toContainText('입금 대기')

  await card.getByRole('button', { name: '취소', exact: true }).click()
  await expect(card).toContainText('입금 전이라 환불할 것이 없습니다.')
  await expect(card).toContainText("신청하신 분의 '내 텃밭'에 취소됐다고 나옵니다.")
  await card.getByLabel('취소 사유 (비워도 됩니다)').fill('시험 취소')
  await card.getByRole('button', { name: '취소하기' }).click()

  await expect(card).toContainText('운영자가 취소')
  await expect(card).toContainText('취소 사유: 시험 취소')
  await expect(card.getByRole('button', { name: '취소', exact: true })).toHaveCount(0)
  expect(await plotCode(page, plot)).toBe('A')

  await page.goto('/my')
  await expect(page.getByText('신청이 취소됐습니다', { exact: true })).toBeVisible()
})

test('확정 신청을 취소하면 환불할 것이 되고, 환불 완료로 표시한다', async ({
  page,
  context,
  request,
}) => {
  test.skip(!hasIngestToken(), 'BANK_INGEST_TOKEN 이 없다 (.env.local)')
  const client = openDevDb()
  const plot = await firstAvailablePlot(client)
  const corp = await corpOfPlot(client, plot)
  const refundDeadline = await refundDeadlineOf(client)
  client.close()
  test.skip(
    refundDeadline !== null &&
      Date.parse(`${refundDeadline}T00:00:00+09:00`) + 86_400_000 <= Date.now(),
    '개발용 DB의 환불 마감일이 지나 환불 대상이 생기지 않는다'
  )

  await context.addCookies([await memberCookie(), await adminCookie()])
  await applyAsMember(page, plot)

  const result = await sendDeposits(request, corp, [
    { depositor: `${NAME}${plot}`, amountKrw: plotPrice(plot) },
  ])
  expect(result).toMatchObject({ new: 1, matched: 1 })
  expect(await plotCode(page, plot)).toBe('C')

  await page.goto(`/admin/applications?q=${plot}`)
  const card = page.getByRole('listitem').filter({ hasText: `${plot}번 구획` }).first()
  await expect(card).toContainText('확정')
  await card.getByRole('button', { name: '취소', exact: true }).click()
  await expect(card).toContainText('환불할 것으로 표시합니다')
  await card.getByRole('button', { name: '취소하기' }).click()
  await expect(card).toContainText(`환불할 것 ${plotPriceText(plot)}`)

  await page.goto('/my')
  await expect(page.getByText('환불 진행 중입니다.')).toBeVisible()

  await page.goto('/admin/applications?view=refund')
  const due = page.getByRole('listitem').filter({ hasText: `${plot}번 구획` }).first()
  await due.getByRole('button', { name: '환불 완료로 표시' }).click()
  await due.getByRole('button', { name: '네, 돌려 드렸습니다' }).click()

  await page.getByRole('button', { name: /^전체 \d+$/ }).click()
  const done = page.getByRole('listitem').filter({ hasText: `${plot}번 구획` }).first()
  await expect(done).toContainText('환불 완료')
  await expect(done.getByRole('button', { name: '환불 완료로 표시' })).toHaveCount(0)
  expect(await plotCode(page, plot)).toBe('A')
})

test('두 번 놓친 회원은 온라인 재신청이 막히고, 운영자가 풀어 주면 다시 고를 수 있다', async ({
  page,
  context,
}) => {
  const client = openDevDb()
  const plot = await firstAvailablePlot(client)
  client.close()

  await context.addCookies([await memberCookie(), await adminCookie()])

  // 신청하고 입금 전에 직접 취소하기를 두 번
  for (let i = 0; i < 2; i += 1) {
    await applyAsMember(page, plot)
    const res = await page.request.post('/api/my/application/cancel')
    expect(res.status()).toBe(200)
  }

  // 세 번째 신청은 막힌다
  const blocked = await page.request.post('/api/applications', {
    data: {
      plotNumber: plot,
      name: NAME,
      phone: '010-0000-0001',
      termsAgreed: true,
      privacyAgreed: true,
    },
  })
  expect(blocked.status()).toBe(403)
  await page.goto('/my')
  await expect(page.getByText(/온라인 신청이 제한됐습니다/)).toBeVisible()
  await expect(page.getByRole('link', { name: '다시 고르기' })).toHaveCount(0)

  // 어드민: 막힌 표시가 가장 최근 취소 한 건에만 붙고, 풀어 준다
  await page.goto(`/admin/applications?q=${plot}`)
  const cards = page.getByRole('listitem').filter({ hasText: `${plot}번 구획` })
  await expect(cards.filter({ hasText: '온라인 재신청 막힘' })).toHaveCount(1)
  const card = cards.filter({ hasText: '온라인 재신청 막힘' })
  await card.getByRole('button', { name: '다시 신청할 수 있게 하기' }).click()
  await expect(card).toContainText('지금까지 놓친 신청은 세지 않습니다.')
  await card.getByRole('button', { name: '네, 허용합니다' }).click()
  await expect(cards.filter({ hasText: '온라인 재신청 막힘' })).toHaveCount(0)

  // 회원은 다시 고를 수 있다
  await page.goto('/my')
  await expect(page.getByRole('link', { name: '다시 고르기' })).toBeVisible()
  await applyAsMember(page, plot)
})
