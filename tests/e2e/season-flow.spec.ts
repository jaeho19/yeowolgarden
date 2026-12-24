/**
 * 한 시즌 흐름 (8단계 작업 4). 다른 화면 테스트가 따로 보는 것을 사람 둘로 이어 본다.
 *
 * 1. 두 회원이 같은 구획을 거의 동시에 신청하면 한 사람만 되고, 다른 사람은 가까운 빈 구획을 안내받는다
 * 2. 다른 회원의 목록 화면에서 그 구획이 '입금 대기'로 보인다
 * 3. 기한이 지난 미입금은 두 계좌가 기한 뒤에 반영된 뒤 어드민이 일괄 해제하고, 구획이 다시 풀린다
 */
import { devices, expect, test, type Browser, type Page } from '@playwright/test'

import { PLOT_CODE_LABEL } from '@/lib/schemas/application'

import {
  E2E_USER_2,
  E2E_USER_ID,
  adminCookie,
  clearE2eApplications,
  clearE2eBank,
  firstAvailablePlot,
  hasIngestToken,
  memberCookie,
  openDevDb,
  sendDeposits,
  setPaymentDue,
  plotButtonName,
} from './helpers'

test.describe.configure({ mode: 'serial' })

let plot: number

async function reset() {
  const client = openDevDb()
  await clearE2eApplications(client)
  await clearE2eBank(client)
  client.close()
}

test.beforeAll(async () => {
  await reset()
  const client = openDevDb()
  plot = await firstAvailablePlot(client)
  client.close()
})
test.afterAll(reset)

async function memberPage(browser: Browser, userId: string): Promise<Page> {
  const context = await browser.newContext({
    ...devices['Pixel 7'],
    baseURL: test.info().project.use.baseURL,
  })
  await context.addCookies([await memberCookie(userId)])
  return context.newPage()
}

async function fillApply(page: Page, name: string, phone: string) {
  await page.goto(`/apply/${plot}`)
  await page.getByLabel('이름').fill(name)
  await page.getByLabel('휴대폰 번호').fill(phone)
  await page.getByLabel('이용약관에 동의합니다').check()
  await page.getByLabel('개인정보 수집·이용에 동의합니다').check()
}

test('두 사람이 같은 구획을 동시에 신청하면 한 사람만 되고, 다른 사람은 가까운 빈 구획을 안내받는다', async ({
  browser,
}) => {
  const first = await memberPage(browser, E2E_USER_ID)
  const second = await memberPage(browser, E2E_USER_2)
  await fillApply(first, '시험하나', '010-0000-0201')
  await fillApply(second, '시험둘', '010-0000-0202')

  await Promise.all([
    first.getByRole('button', { name: '신청하기' }).click(),
    second.getByRole('button', { name: '신청하기' }).click(),
  ])

  const won = async (page: Page) => {
    await page.waitForURL(/\/my$/, { timeout: 5_000 }).catch(() => undefined)
    return page.url().endsWith('/my')
  }
  const results = await Promise.all([won(first), won(second)])
  expect(results.filter(Boolean)).toHaveLength(1)

  const loser = results[0] ? second : first
  await expect(loser.getByText(`${plot}번 구획은 방금 다른 분이 먼저 신청했습니다.`)).toBeVisible()
  await expect(loser.getByText(/가까운 빈 구획입니다/)).toBeVisible()

  // 졌던 사람이 목록으로 보면 그 구획이 입금 대기다
  await loser.goto('/apply')
  await loser.getByRole('button', { name: '목록으로 보기' }).click()
  await expect(
    loser.getByRole('button', { name: plotButtonName(plot, PLOT_CODE_LABEL.H), exact: true })
  ).toBeDisabled()

  // 이 뒤 시험을 위해 신청한 사람을 회원 1로 맞춘다
  if (!results[0]) {
    await reset()
    await fillApply(first, '시험하나', '010-0000-0201')
    await first.getByRole('button', { name: '신청하기' }).click()
    await first.waitForURL(/\/my$/)
  }
  await first.context().close()
  await second.context().close()
})

test('기한이 지난 미입금은 두 계좌가 반영된 뒤 일괄 해제되고 구획이 다시 풀린다', async ({
  page,
  context,
  request,
}) => {
  test.skip(!hasIngestToken(), '.env.local 에 BANK_INGEST_TOKEN 이 없다')

  // 입금 기한을 시험 반영 시각(2020-01-01)보다 앞으로 당긴다
  const client = openDevDb()
  await setPaymentDue(client, E2E_USER_ID, new Date('2019-12-31T00:00:00+09:00'))
  client.close()

  await context.addCookies([await adminCookie(), await memberCookie()])
  await page.goto('/admin/bank')
  const release = page.getByRole('button', { name: /일괄 해제|해제할 수 있는 신청이 없습니다/ })

  // 한 계좌만 반영됐으면 아직 풀지 않는다
  await sendDeposits(request, 'HOJEONG', [])
  await page.reload()
  await expect(release).toHaveText('지금 해제할 수 있는 신청이 없습니다')

  // 두 계좌가 모두 기한 뒤에 반영되면 풀 수 있다
  await sendDeposits(request, 'KJFARM', [])
  await page.reload()
  await expect(release).toHaveText(/해제할 수 있는 \d+건 일괄 해제/)
  page.once('dialog', (dialog) => void dialog.accept())
  await release.click()
  await expect(page.getByText(/\d+건을 해제했습니다\./)).toBeVisible()

  const status = (await (await request.get('/api/plots/status')).json()) as {
    plots: { n: number; s: string }[]
  }
  expect(status.plots.find((p) => p.n === plot)?.s).toBe('A')

  await page.goto('/my')
  await expect(page.getByText('자리가 풀렸습니다')).toBeVisible()
})
