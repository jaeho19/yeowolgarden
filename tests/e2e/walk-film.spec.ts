/** 홈 첫 화면 바로 아래의 '역에서 걸어오는 길' 영상 */
import { expect, test, type Page } from '@playwright/test'

const section = (page: Page) => page.getByRole('region', { name: '역에서 걸어오는 길' })
const seek = (page: Page, seconds: number) =>
  section(page)
    .locator('video')
    .evaluate((video: HTMLVideoElement, at) => {
      video.currentTime = at
    }, seconds)

test('첫 화면 바로 아래에 있고, 화면에 들어올 때 휴대폰용 영상을 받아 튼다', async ({ page }) => {
  await page.goto('/')
  await expect(page.locator('main section').nth(0)).toContainText('자연을 느낀다')
  await expect(page.locator('main section').nth(1)).toHaveAttribute('aria-labelledby', 'walk-film-heading')

  const film = section(page)
  await expect(film.locator('video')).toHaveCount(0)

  await film.scrollIntoViewIfNeeded()
  await expect(film.getByRole('button', { name: '영상 멈춤' })).toBeVisible()
  await expect(film.locator('video')).toHaveAttribute('src', '/film/walk-2027-tall.mp4')
  await expect(film.getByRole('link', { name: '오시는 길 보기 →' })).toHaveAttribute('href', '/access')

  // 자막은 영상 시각을 따라간다
  const caption = film.getByTestId('walk-caption')
  await expect(caption).toContainText('부천종합운동장역')
  await seek(page, 7)
  await expect(caption).toContainText('5번 출구')
  await seek(page, 58.5)
  await expect(caption).toContainText('7월')
  await expect(film.getByRole('button', { name: '처음부터 다시 보기' })).toBeVisible()
  await film.getByRole('button', { name: '처음부터 다시 보기' }).click()
  await expect(caption).toContainText('부천종합운동장역')
})

test('영상 오른쪽 위 키맵의 점이 걸어온 만큼 농장 쪽으로 움직인다', async ({ page }) => {
  await page.goto('/')
  const film = section(page)
  await film.scrollIntoViewIfNeeded()
  await expect(film.getByRole('button', { name: '영상 멈춤' })).toBeVisible()

  const map = film.getByTestId('walk-key-map')
  const [box, frame] = await Promise.all([map.boundingBox(), film.locator('video').boundingBox()])
  expect(box!.x + box!.width).toBeLessThanOrEqual(frame!.x + frame!.width)
  expect(box!.x).toBeGreaterThan(frame!.x + frame!.width / 2)
  expect(box!.y - frame!.y).toBeLessThan(24)

  /** 키맵에서 지금 자리의 높이. 북쪽(농장)으로 갈수록 작아진다 */
  const y = async () =>
    Number((await map.locator('g[transform^="translate"]').getAttribute('transform'))!.match(/translate\(\S+ (\S+)\)/)![1])
  await seek(page, 10)
  const start = await y()
  await seek(page, 30)
  await expect.poll(y).toBeLessThan(start - 100)
  const middle = await y()
  await seek(page, 54)
  await expect.poll(y).toBeLessThan(middle - 100)
})

test('사용자가 멈추면 화면을 벗어났다 돌아와도 멈춰 있고, 멈추지 않았으면 이어서 흐른다', async ({ page }) => {
  await page.goto('/')
  const film = section(page)
  await film.scrollIntoViewIfNeeded()
  await expect(film.getByRole('button', { name: '영상 멈춤' })).toBeVisible()

  await page.getByRole('contentinfo').scrollIntoViewIfNeeded()
  await expect(film.getByRole('button', { name: '영상 재생' })).toBeAttached()
  await film.scrollIntoViewIfNeeded()
  await expect(film.getByRole('button', { name: '영상 멈춤' })).toBeVisible()

  await film.getByRole('button', { name: '영상 멈춤' }).click()
  await page.getByRole('contentinfo').scrollIntoViewIfNeeded()
  await film.scrollIntoViewIfNeeded()
  await page.waitForTimeout(500)
  await expect(film.getByRole('button', { name: '영상 재생' })).toBeVisible()
})

test('움직임을 줄이도록 설정한 기기에서는 눌러야 영상을 받는다', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await page.goto('/')
  const film = section(page)
  await film.scrollIntoViewIfNeeded()
  await page.waitForTimeout(500)
  await expect(film.locator('video')).toHaveCount(0)
  await expect(film.getByTestId('walk-caption')).toContainText('부천종합운동장역')

  await film.getByRole('button', { name: '영상 재생' }).click()
  await expect(film.getByRole('button', { name: '영상 멈춤' })).toBeVisible()
})
