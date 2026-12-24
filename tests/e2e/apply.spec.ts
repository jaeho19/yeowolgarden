import { expect, test, type Page } from '@playwright/test'

import { SITE_BOUNDS, SITE_PLOTS, plotCenter, plotPyeongOf, sitePlot } from '@/lib/site-data'

import {
  clearE2eApplications,
  corpOfPlot,
  firstAvailablePlot,
  hasIngestToken,
  memberCookie,
  openDevDb,
  sendDeposits,
  plotButtonName,
  plotPrice,
  plotPriceText,
} from './helpers'

test.describe.configure({ mode: 'serial' })

let plot: number

test.beforeAll(async () => {
  const client = openDevDb()
  await clearE2eApplications(client)
  plot = await firstAvailablePlot(client)
  client.close()
})

async function statusOf(
  request: import('@playwright/test').APIRequestContext,
  plotNumber: number
): Promise<string | undefined> {
  const body = (await (await request.get('/api/plots/status')).json()) as {
    plots: { n: number; s: string }[]
  }
  return body.plots.find((p) => p.n === plotNumber)?.s
}

/** 웹 메르카토르에서의 가로·세로 위치 (0~1) */
const worldX = (lng: number) => (lng + 180) / 360
const worldY = (lat: number) =>
  (1 - Math.asinh(Math.tan((lat * Math.PI) / 180)) / Math.PI) / 2

/**
 * 지도 상자 안에서 구획 중심이 놓이는 자리(px). 지도가 처음 뜬 화면 기준이다.
 * 지도는 부지 전체를 여백 28px 을 두고 상자에 맞춘다 (components/public/SiteMap.tsx).
 */
/** 첫 화면에서 웹 메르카토르 한 단위가 몇 px 인가 */
function firstViewScale(width: number, height: number): number {
  const [[west, south], [east, north]] = SITE_BOUNDS
  const pad = 28
  return Math.min(
    (width - pad * 2) / (worldX(east) - worldX(west)),
    (height - pad * 2) / (worldY(south) - worldY(north))
  )
}

function pixelOf(plotNumber: number, width: number, height: number) {
  const plot = sitePlot(plotNumber)
  if (!plot) throw new Error(`없는 구획: ${plotNumber}`)
  const [[west, south], [east, north]] = SITE_BOUNDS
  const scale = firstViewScale(width, height)
  const [lng, lat] = plotCenter(plot)
  return {
    x: width / 2 + (worldX(lng) - (worldX(west) + worldX(east)) / 2) * scale,
    y: height / 2 + (worldY(lat) - (worldY(south) + worldY(north)) / 2) * scale,
  }
}

/** 지도가 다 뜨기를 기다리고, 머리글 바로 아래로 올린 뒤 상자의 자리를 돌려준다 */
async function openMap(page: Page) {
  await page.goto('/apply')
  // 브이월드 타일을 받아야 한다 (인터넷 연결 필요)
  const map = page.locator('[data-map-ready="true"]')
  await expect(map).toBeVisible({ timeout: 30_000 })
  await map.evaluate((el) => {
    window.scrollTo(0, el.getBoundingClientRect().top + window.scrollY - 72)
  })
  const box = await map.boundingBox()
  if (!box) throw new Error('지도 상자가 없다')
  return box
}

test('지도가 제 크기로 뜨고 범례가 보인다', async ({ page }) => {
  const box = await openMap(page)

  await expect(page.getByRole('heading', { level: 1 })).toHaveText('자리 고르기')
  await expect(page.getByRole('list', { name: '구획 색 안내' })).toContainText(
    '선택 가능'
  )
  await expect(page.getByRole('button', { name: '기울여 보기' })).toBeVisible()

  // 지도 그림이 상자를 가득 채운다
  expect(box.height).toBeGreaterThan(400)
  const canvas = await page.locator('canvas.maplibregl-canvas').boundingBox()
  expect(canvas?.height).toBeCloseTo(box.height, -1)
  expect(canvas?.width).toBeCloseTo(box.width, -1)
})

/** SiteMap 과 같은 값: 이보다 작게 보이는 구획은 누르면 먼저 확대하고, 확대하면 이만큼 보인다 */
const MIN_TAP_PLOT_PX = 24
const ZOOMED_PLOT_PX = 34

/** 첫 화면에서 가장 작은 구획의 짧은 변 (px) */
function smallestEdgePx(width: number, height: number): number {
  const scale = firstViewScale(width, height)
  let smallest = Infinity
  for (const plot of SITE_PLOTS) {
    for (let i = 1; i < plot.ring.length; i++) {
      const [lng1, lat1] = plot.ring[i - 1]
      const [lng2, lat2] = plot.ring[i]
      const edge = Math.hypot(
        (worldX(lng2) - worldX(lng1)) * scale,
        (worldY(lat2) - worldY(lat1)) * scale
      )
      if (edge > 0.5) smallest = Math.min(smallest, edge)
    }
  }
  return smallest
}

test('지도에서 누른 곳이 먼저 크게 보이고, 구획을 누르면 아래 패널에 그 구획이 나온다', async ({
  page,
}) => {
  let box = await openMap(page)
  const panel = page.getByTestId('plot-panel')
  const firstView = smallestEdgePx(box.width, box.height)
  expect(firstView).toBeLessThan(MIN_TAP_PLOT_PX)
  const factor = ZOOMED_PLOT_PX / firstView

  // 첫 화면에서 27번을 누르면 고르지 않고 그 자리를 확대한다
  const exact = pixelOf(27, box.width, box.height)
  await page.touchscreen.tap(box.x + exact.x, box.y + exact.y)
  await page.waitForTimeout(1000)
  await expect(panel).not.toContainText('27번 구획')

  // 확대한 화면의 한가운데가 27번이다
  await page.touchscreen.tap(box.x + box.width / 2, box.y + box.height / 2)
  await expect(panel).toContainText('27번 구획')
  await expect(panel.getByRole('link', { name: '이 자리 신청' })).toHaveAttribute(
    'href',
    '/apply/27'
  )

  // 확대한 뒤에는 구획 밖을 살짝 빗나가게 눌러도 가장 가까운 구획이 잡힌다.
  // 1번은 부지 북쪽 끝이라 위쪽 바깥에는 다른 구획이 없다
  box = await openMap(page)
  const one = pixelOf(1, box.width, box.height)
  await page.touchscreen.tap(box.x + one.x, box.y + one.y)
  await page.waitForTimeout(1000)
  // 확대한 화면에서 1번 구획의 중심에서 위쪽 끝까지의 거리(px)
  const plotOne = sitePlot(1)!
  const [, centerLat] = plotCenter(plotOne)
  const topOffset =
    (worldY(centerLat) - Math.min(...plotOne.ring.map(([, lat]) => worldY(lat)))) *
    firstViewScale(box.width, box.height) *
    factor
  await page.touchscreen.tap(box.x + box.width / 2, box.y + box.height / 2 - topOffset - 8)
  await expect(panel).toContainText('1번 구획')
})

test('두 번 연달아 눌러도 한 번 누른 것처럼 크게 보인다', async ({ page }) => {
  const panel = page.getByTestId('plot-panel')
  for (const gap of [80, 300]) {
    const box = await openMap(page)
    const target = pixelOf(27, box.width, box.height)
    await page.touchscreen.tap(box.x + target.x, box.y + target.y)
    await page.waitForTimeout(gap)
    await page.touchscreen.tap(box.x + target.x, box.y + target.y)
    await page.waitForTimeout(1000)
    await expect(panel).toContainText('초록색 구획을 눌러')

    // 27번이 한가운데 있고 다 커졌으면, 옆의 33번은 그 배율만큼 떨어져 있다
    const factor = ZOOMED_PLOT_PX / smallestEdgePx(box.width, box.height)
    const next = pixelOf(33, box.width, box.height)
    await page.touchscreen.tap(
      box.x + box.width / 2 + (next.x - target.x) * factor,
      box.y + box.height / 2 + (next.y - target.y) * factor
    )
    await expect(panel).toContainText('33번 구획')
  }
})

test('로그인 없이 목록에서 고르면 로그인 화면으로 간다', async ({ page }) => {
  await page.goto('/apply')
  await page.getByRole('button', { name: '목록으로 보기' }).click()
  await page
    .getByRole('button', { name: plotButtonName(plot, '선택 가능'), exact: true })
    .click()

  const panel = page.getByTestId('plot-panel')
  await expect(panel).toContainText(`${plot}번 구획`)
  await expect(panel).toContainText(`${plotPyeongOf(plot)}평`)
  await expect(panel).toContainText(plotPriceText(plot))

  await panel.getByRole('link', { name: '이 자리 신청' }).click()

  await expect(page).toHaveURL(new RegExp(`/login\\?next=%2Fapply%2F${plot}$`))
  await expect(page.getByRole('button', { name: '카카오 로그인' })).toBeVisible()
})

test('신청하고 내 텃밭에서 확인한 뒤 취소한다', async ({
  page,
  context,
  request,
}) => {
  await context.addCookies([await memberCookie()])

  // 신청 화면
  await page.goto(`/apply/${plot}`)
  await expect(page.getByRole('heading', { level: 1 })).toHaveText(
    `${plot}번 구획 신청`
  )
  await expect(page.getByText(/밤 12시까지 입금하면 됩니다\./)).toBeVisible()

  // 빈 채로 누르면 입력란 아래에 안내가 나오고 넘어가지 않는다
  await page.getByRole('button', { name: '신청하기' }).click()
  await expect(page.getByText('이름을 두 글자 이상 적어 주세요.')).toBeVisible()
  await expect(page.getByText('이용약관에 동의해 주세요.')).toBeVisible()

  await page.getByLabel('이름', { exact: true }).fill('시')
  await expect(page.getByText('이름을 두 글자 이상 적어 주세요.')).toBeVisible()
  await page.getByLabel('이름', { exact: true }).fill('시험이')
  await page.getByLabel('휴대폰 번호', { exact: true }).fill('010-0000-0001')
  await page.getByLabel('이용약관에 동의합니다').check()
  await page.getByLabel('개인정보 수집·이용에 동의합니다').check()
  // 바르게 고치면 다시 누르지 않아도 안내가 사라진다
  await expect(page.getByText('이름을 두 글자 이상 적어 주세요.')).toHaveCount(0)
  await expect(page.getByText(/휴대폰 번호를 다시 확인해 주세요/)).toHaveCount(0)
  await expect(page.getByText('이용약관에 동의해 주세요.')).toHaveCount(0)
  await expect(page.getByText('개인정보 수집·이용에 동의해 주세요.')).toHaveCount(0)
  await page.getByRole('button', { name: '신청하기' }).click()

  // 내 텃밭: 입금 대기
  await expect(page).toHaveURL(/\/my$/)
  await expect(page.getByText('입금 대기', { exact: true })).toBeVisible()
  await expect(page.getByText(`${plot}번 구획`, { exact: true })).toBeVisible()
  await expect(page.getByText(`시험이${plot}`, { exact: true })).toBeVisible()
  await expect(page.getByText(/밤 12시까지$/)).toBeVisible()
  await expect(page.getByText(plotPriceText(plot), { exact: true })).toBeVisible()
  await expect(
    page.getByText('여월농장은 전화나 문자로 입금을 요구하지 않습니다.')
  ).toBeVisible()
  expect(await statusOf(request, plot)).toBe('H')

  // 이미 신청한 사람이 신청 화면에 오면 내 텃밭으로 돌아온다
  await page.goto(`/apply/${plot}`)
  await expect(page).toHaveURL(/\/my$/)

  // 다른 이름으로 입금했어요
  await page.getByRole('button', { name: '다른 이름으로 입금했어요' }).click()
  await page.getByLabel('통장에 찍힌 입금자명').fill('김영희')
  await page.getByRole('button', { name: '저장', exact: true }).click()
  await expect(page.getByText('실제 입금자명:')).toContainText('김영희')

  // 취소
  await page.getByRole('button', { name: '신청 취소' }).click()
  await page.getByRole('button', { name: '취소합니다' }).click()
  await expect(page.getByText('신청을 취소했습니다', { exact: true })).toBeVisible()
  await expect(page.getByRole('link', { name: '다시 고르기' })).toBeVisible()
  expect(await statusOf(request, plot)).toBe('A')
})

test('입금이 들어오면 내 텃밭이 확정으로 바뀐다', async ({
  page,
  context,
  request,
}) => {
  test.skip(!hasIngestToken(), 'BANK_INGEST_TOKEN 이 없다 (.env.local)')
  await context.addCookies([await memberCookie()])

  // 앞 테스트에서 취소했으므로 다시 신청할 수 있다
  await page.goto(`/apply/${plot}`)
  await page.getByLabel('이름', { exact: true }).fill('시험이')
  await page.getByLabel('휴대폰 번호', { exact: true }).fill('010-0000-0001')
  await page.getByLabel('이용약관에 동의합니다').check()
  await page.getByLabel('개인정보 수집·이용에 동의합니다').check()
  await page.getByRole('button', { name: '신청하기' }).click()
  await expect(page).toHaveURL(/\/my$/)
  await expect(page.getByText('입금 대기', { exact: true })).toBeVisible()

  // 밤 9시 자동 조회가 하는 일: 안내한 입금자명으로 10만 원이 들어왔다고 보낸다
  const client = openDevDb()
  const corp = await corpOfPlot(client, plot)
  client.close()
  const result = await sendDeposits(request, corp, [
    { depositor: `시험이${plot}`, amountKrw: plotPrice(plot) },
  ])
  expect(result).toMatchObject({ new: 1, matched: 1, unmatched: 0, done: true })

  await page.reload()
  await expect(page.getByText('확정', { exact: true })).toBeVisible()
  await expect(page.getByText(/입금을 확인했습니다\./)).toBeVisible()
  await expect(page.getByRole('button', { name: '신청 취소' })).toHaveCount(0)
  expect(await statusOf(request, plot)).toBe('C')
})
