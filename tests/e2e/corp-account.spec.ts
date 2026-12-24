import { expect, test, type Page } from '@playwright/test'

import { CORPS, CORP_KEYS, type CorpKey } from '@/lib/corps'
import { formatKrw, priceOf } from '@/lib/pricing'
import { sitePlot } from '@/lib/site-data'

import {
  E2E_USER_3,
  E2E_USER_4,
  clearE2eApplications,
  memberCookie,
  openDevDb,
} from './helpers'

/**
 * 구획이 놓인 땅의 법인이 계약 상대이고, 입금 안내도 그 법인 계좌로 나간다(약관 제1조).
 * 호정 땅(112, 112-1, 112-2)과 케이제이팜 땅(111, 111-1, 111-2)의 구획을 하나씩 신청해 본다.
 */
async function reset() {
  const client = openDevDb()
  await clearE2eApplications(client)
  client.close()
}

test.beforeAll(reset)
test.afterAll(reset)

/** 그 법인 땅에서 지금 고를 수 있는 첫 구획 */
async function firstAvailableOf(corp: CorpKey): Promise<number> {
  const client = openDevDb()
  try {
    const result = await client.execute({
      sql: "SELECT plot_number FROM plots WHERE status = 'AVAILABLE' AND corp = ? AND season_year = (SELECT CAST(value AS INTEGER) FROM settings WHERE key = 'CURRENT_SEASON_YEAR') ORDER BY plot_number LIMIT 1",
      args: [corp],
    })
    if (result.rows.length === 0) throw new Error(`${corp} 땅에 고를 수 있는 구획이 없다`)
    return Number(result.rows[0].plot_number)
  } finally {
    client.close()
  }
}

/** dt 이름으로 같은 줄의 dd 를 찾는다 */
function rowValue(page: Page, label: string) {
  return page
    .locator('dt', { hasText: new RegExp(`^${label}$`) })
    .locator('xpath=following-sibling::dd[1]')
}

const USER_OF: Record<CorpKey, string> = { HOJEONG: E2E_USER_3, KJFARM: E2E_USER_4 }
/** 한 번호로는 한 구획만 신청할 수 있어 사람마다 번호를 달리한다 */
const PHONE_OF: Record<CorpKey, string> = { HOJEONG: '010-0000-0003', KJFARM: '010-0000-0004' }

for (const corpKey of CORP_KEYS) {
  const corp = CORPS[corpKey]
  const other = CORPS[CORP_KEYS.find((key) => key !== corpKey)!]

  test(`${corp.label} 땅의 구획은 ${corp.label} 계좌로 안내한다`, async ({ page, context }) => {
    const plot = await firstAvailableOf(corpKey)
    expect(sitePlot(plot)?.corp).toBe(corpKey)
    const amount = formatKrw(priceOf(sitePlot(plot)!.pyeong))
    await context.addCookies([await memberCookie(USER_OF[corpKey])])

    // 신청 화면: 받는 곳이 그 법인이다
    await page.goto(`/apply/${plot}`)
    await expect(rowValue(page, '받는 곳')).toHaveText(corp.name)
    await expect(rowValue(page, '체험비')).toHaveText(`${amount} (한 시즌)`)

    await page.getByLabel('이름', { exact: true }).fill('시험이')
    await page.getByLabel('휴대폰 번호', { exact: true }).fill(PHONE_OF[corpKey])
    await page.getByLabel('이용약관에 동의합니다').check()
    await page.getByLabel('개인정보 수집·이용에 동의합니다').check()
    await page.getByRole('button', { name: '신청하기' }).click()

    // 내 텃밭: 그 법인의 계좌·예금주와 구획 크기의 금액. 다른 법인의 계좌는 나오지 않는다
    await expect(page).toHaveURL(/\/my$/)
    await expect(page.getByText('입금 대기', { exact: true })).toBeVisible()
    await expect(page.getByText(`${corp.bank} ${corp.account}`, { exact: true })).toBeVisible()
    await expect(rowValue(page, '예금주')).toHaveText(corp.holder)
    await expect(rowValue(page, '금액')).toHaveText(amount)
    await expect(page.getByText(other.account)).toHaveCount(0)
  })
}
