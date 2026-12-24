/** 홈 첫 화면의 '농장 전경' 그림 */
import { expect, test, type Page } from '@playwright/test'

const hero = (page: Page) => page.getByRole('region', { name: /멀리 가지 않아도/ })
const range = (page: Page) => hero(page).getByRole('slider', { name: '달 고르기' })

test('화면이 다 뜬 뒤 휴대폰용 영상을 받아 틀고, 막대가 따라 움직인다', async ({ page }) => {
  await page.goto('/')
  await expect(hero(page).getByRole('button', { name: '농장 전경 멈춤' })).toBeVisible()
  await expect(hero(page).locator('video')).toHaveAttribute('src', '/film/farm-2027-natural-960.mp4')
  const before = await range(page).inputValue()
  await expect(async () => expect(await range(page).inputValue()).not.toBe(before)).toPass()
})

test('달을 고르면 그 달에서 멈추고, 화면을 벗어났다 돌아와도 멈춰 있다', async ({ page }) => {
  await page.goto('/')
  await expect(hero(page).getByRole('button', { name: '농장 전경 멈춤' })).toBeVisible()

  await range(page).fill('10.5')
  await expect(range(page)).toHaveAttribute('aria-valuetext', '10월')
  await expect(hero(page).getByRole('button', { name: '농장 전경 재생' })).toBeVisible()
  const at = () => hero(page).locator('video').evaluate((video: HTMLVideoElement) => video.currentTime)
  await expect(async () => expect(await at()).toBeCloseTo(6.9, 1)).toPass()

  await page.getByRole('contentinfo').scrollIntoViewIfNeeded()
  await hero(page).scrollIntoViewIfNeeded()
  await page.waitForTimeout(400)
  expect(await at()).toBeCloseTo(6.9, 1)

  await hero(page).getByRole('button', { name: '농장 전경 재생' }).click()
  await expect(hero(page).getByRole('button', { name: '농장 전경 멈춤' })).toBeVisible()
})

test('움직임을 줄이도록 설정한 기기에서는 그림만 보이고, 달을 골라야 영상을 받는다', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await page.goto('/')
  await expect(hero(page).getByRole('img', { name: /7월의 농장/ })).toBeVisible()
  await page.waitForTimeout(500)
  await expect(hero(page).locator('video')).toHaveCount(0)

  await range(page).fill('4.5')
  await expect(range(page)).toHaveAttribute('aria-valuetext', '4월')
  await expect(hero(page).locator('video')).toHaveCount(1)
  await expect(hero(page).getByRole('button', { name: '농장 전경 재생' })).toBeVisible()
})
