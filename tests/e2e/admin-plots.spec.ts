import { expect, test, type Page } from '@playwright/test'

import { SITE_PLOTS } from '@/lib/site-data'

import {
  adminCookie,
  firstAvailablePlot,
  memberCookie,
  openDevDb,
  restorePlot,
  snapshotPlot,
  type PlotSnapshot,
  plotButtonName,
} from './helpers'

test.describe.configure({ mode: 'serial' })

const startedAt = Date.now()
let snap: PlotSnapshot | null = null

test.beforeAll(async () => {
  const client = openDevDb()
  snap = await snapshotPlot(client, await firstAvailablePlot(client))
  client.close()
})

test.afterAll(async () => {
  if (!snap) return
  const client = openDevDb()
  await restorePlot(client, snap, startedAt)
  client.close()
})

async function plotCode(page: Page, plotNumber: number): Promise<string | undefined> {
  const res = await page.request.get('/api/plots/status')
  const body = (await res.json()) as { plots: { n: number; s: string }[] }
  return body.plots.find((p) => p.n === plotNumber)?.s
}

/** 목록으로 바꾼다. 지도를 띄우지 못했으면 이미 목록이다 */
async function showList(page: Page) {
  const toggle = page.getByRole('button', { name: '목록으로 보기' })
  if (await toggle.isVisible()) await toggle.click()
}

test('어드민이 아니면 로그인 화면으로 간다', async ({ page, context }) => {
  await page.goto('/admin/plots')
  await expect(page).toHaveURL(/\/admin\/login/)

  await context.addCookies([await memberCookie()])
  await page.goto('/admin/plots')
  await expect(page).toHaveURL(/\/admin\/login/)
})

test('구획 현황에 상태별 숫자와 보기 방식 버튼이 나온다', async ({ page, context }) => {
  await context.addCookies([await adminCookie()])
  await page.goto('/admin/plots')

  await expect(page.getByRole('heading', { level: 1 })).toHaveText('구획 현황')
  const counts = page.getByRole('list', { name: '구획 수' })
  await expect(counts).toContainText(`전체 ${SITE_PLOTS.length}`)
  for (const label of ['선택 가능', '입금 대기', '확정', '준비 중']) {
    await expect(counts).toContainText(label)
  }
  await expect(page.getByRole('button', { name: '지도로 보기' })).toBeVisible()
  await expect(page.getByRole('button', { name: '목록으로 보기' })).toBeVisible()
})

test('구획을 잠그면 준비 중이 되고, 풀면 다시 선택 가능하다', async ({ page, context }) => {
  const n = snap!.plotNumber
  await context.addCookies([await adminCookie()])
  await page.goto('/admin/plots')
  await showList(page)

  await page.getByRole('button', { name: plotButtonName(n, '선택 가능'), exact: true }).click()
  const panel = page.getByTestId('admin-plot-panel')
  await expect(panel).toContainText(`${n}번 구획 · 선택 가능`)

  await panel.getByRole('button', { name: '준비 중으로 잠그기' }).click()
  await expect(panel).toContainText('잠갔습니다.')
  await expect(panel).toContainText(`${n}번 구획 · 준비 중`)
  expect(await plotCode(page, n)).toBe('B')

  await panel.getByRole('button', { name: '잠금 풀기' }).click()
  await expect(panel).toContainText('잠금을 풀었습니다.')
  await expect(panel).toContainText(`${n}번 구획 · 선택 가능`)
  expect(await plotCode(page, n)).toBe('A')
})

test('메모를 적으면 새로고침해도 남고, 지울 수 있다', async ({ page, context }) => {
  const n = snap!.plotNumber
  await context.addCookies([await adminCookie()])
  await page.goto(`/admin/plots?plot=${n}`)

  const panel = page.getByTestId('admin-plot-panel')
  const memo = panel.getByLabel('메모 (어드민에만 보입니다)')
  await memo.fill('시험 메모: 물 빠짐 확인')
  await panel.getByRole('button', { name: '메모 저장' }).click()
  await expect(panel).toContainText('메모를 저장했습니다.')

  await page.reload()
  await expect(panel.getByLabel('메모 (어드민에만 보입니다)')).toHaveValue(
    '시험 메모: 물 빠짐 확인'
  )

  // 공개 상태 응답에는 메모가 없다
  const publicBody = await (await page.request.get('/api/plots/status')).text()
  expect(publicBody).not.toContain('시험 메모')

  await panel.getByLabel('메모 (어드민에만 보입니다)').fill('')
  await panel.getByRole('button', { name: '메모 저장' }).click()
  await expect(panel).toContainText('메모를 지웠습니다.')
})

test('대시보드에 처리할 일, 구획, 거래내역 반영이 나온다', async ({ page, context }) => {
  await context.addCookies([await adminCookie()])
  await page.goto('/admin')

  await expect(page.getByRole('heading', { level: 1 })).toHaveText('대시보드')
  await expect(page.getByRole('heading', { level: 2, name: '처리할 일' })).toBeVisible()
  await expect(page.getByRole('heading', { level: 2, name: `구획 ${SITE_PLOTS.length}개` })).toBeVisible()
  await expect(page.getByRole('heading', { level: 2, name: '거래내역 반영' })).toBeVisible()
  await expect(page.getByRole('link', { name: /^환불할 것/ })).toHaveAttribute(
    'href',
    '/admin/applications?view=refund'
  )
})
