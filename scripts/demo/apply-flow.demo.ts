/**
 * 시연 영상: 자리 고르기 → 신청 → 내 텃밭(입금 안내) → 입금 확인 → 확정.
 * 호정 땅(밭 1, 3평)과 케이제이팜 땅(밭 8, 5평)을 하나씩 신청해, 법인마다 다른 계좌와 금액이 나오는지 보인다.
 * 마지막에 운영자 화면(신청 관리)에서 크기·금액을 보인다.
 *
 * 개발 서버와 개발용 DB(local.db)에서만 돈다. 로그인은 화면 테스트처럼 시험 회원 세션을 넣고,
 * 입금은 운영자 PC의 자동 조회가 하는 일(POST /api/bank/ingest)을 시험 입금으로 대신한다.
 * 끝나면 시험 회원·신청·입금이 지워진다(tests/e2e/global-setup.ts).
 *
 * 사용: pnpm exec playwright test --config scripts/demo/playwright.demo.config.ts
 * mp4: ffmpeg -i <video.webm> -vf "scale=824:-2:flags=lanczos" -c:v libx264 -crf 20 -pix_fmt yuv420p <out.mp4>
 */
import { expect, test, type Locator, type Page } from '@playwright/test'

import { CORPS } from '@/lib/corps'
import { formatKrw, priceOf } from '@/lib/pricing'
import { SITE_BOUNDS, plotCenter, sitePlot } from '@/lib/site-data'

import {
  E2E_USER_2,
  E2E_USER_ID,
  adminCookie,
  hasIngestToken,
  memberCookie,
  sendDeposits,
} from '../../tests/e2e/helpers'

/** 호정 땅의 3평 구획(밭 1)과 케이제이팜 땅의 5평 구획(밭 8) */
const HOJEONG_PLOT = 10
const KJFARM_PLOT = 115

/* ─────────────────────────────────────────────────────────
 * 자막과 누른 자리 표시. 모든 페이지에 넣는다
 * ─────────────────────────────────────────────────────── */
function overlay() {
  const KEY = 'demo-caption'
  function draw() {
    if (!document.body) return
    let box = document.getElementById(KEY)
    if (!box) {
      box = document.createElement('div')
      box.id = KEY
      box.setAttribute('aria-hidden', 'true')
      box.style.cssText =
        'position:fixed;left:8px;right:8px;top:8px;z-index:2147483647;pointer-events:none;' +
        'background:rgba(17,24,39,.9);color:#fff;font:600 16px/1.45 "Malgun Gothic",system-ui,sans-serif;' +
        'padding:9px 13px;border-radius:10px;box-shadow:0 4px 14px rgba(0,0,0,.35);white-space:pre-line'
      document.body.appendChild(box)
      // 개발 서버의 표시(왼쪽 아래 N, Compiling)는 영상에서 감춘다
      const style = document.createElement('style')
      style.textContent = 'nextjs-portal{display:none!important}'
      document.head.appendChild(style)
    }
    const text = sessionStorage.getItem(KEY) ?? ''
    if (box.textContent !== text) box.textContent = text
    box.style.display = text ? 'block' : 'none'
  }
  ;(window as unknown as { __demoCaption: (t: string) => void }).__demoCaption = (text) => {
    sessionStorage.setItem(KEY, text)
    draw()
  }
  setInterval(draw, 250)

  let last = 0
  function ripple(x: number, y: number) {
    const now = Date.now()
    if (now - last < 200 || !document.body) return
    last = now
    const dot = document.createElement('div')
    dot.style.cssText =
      `position:fixed;left:${x - 22}px;top:${y - 22}px;width:44px;height:44px;border-radius:50%;` +
      'border:4px solid #ef4444;background:rgba(239,68,68,.25);z-index:2147483646;pointer-events:none;' +
      'transition:transform .6s ease-out,opacity .6s ease-out'
    document.body.appendChild(dot)
    requestAnimationFrame(() => {
      dot.style.transform = 'scale(1.6)'
      dot.style.opacity = '0'
    })
    setTimeout(() => dot.remove(), 900)
  }
  window.addEventListener(
    'touchstart',
    (event) => {
      const touch = event.touches[0]
      if (touch) ripple(touch.clientX, touch.clientY)
    },
    { capture: true, passive: true }
  )
  window.addEventListener('pointerdown', (event) => ripple(event.clientX, event.clientY), true)
}

async function say(page: Page, text: string, holdMs = 2800) {
  await page.evaluate((t) => {
    ;(window as unknown as { __demoCaption: (t: string) => void }).__demoCaption(t)
  }, text)
  await page.waitForTimeout(holdMs)
}

/** 자막에 가리지 않게 화면 위에서 offset 만큼 아래로 부드럽게 올린다 */
async function scrollTo(page: Page, target: Locator, offset = 110) {
  await target.evaluate((el, off) => {
    window.scrollTo({
      top: el.getBoundingClientRect().top + window.scrollY - off,
      behavior: 'smooth',
    })
  }, offset)
  await page.waitForTimeout(1300)
}

async function tap(page: Page, target: Locator, pauseMs = 700) {
  await target.scrollIntoViewIfNeeded()
  await page.waitForTimeout(pauseMs)
  await target.tap()
}

/* ─────────────────────────────────────────────────────────
 * 지도에서 구획 자리 (tests/e2e/apply.spec.ts 와 같은 계산)
 * ─────────────────────────────────────────────────────── */
const worldX = (lng: number) => (lng + 180) / 360
const worldY = (lat: number) => (1 - Math.asinh(Math.tan((lat * Math.PI) / 180)) / Math.PI) / 2

function pixelOf(plotNumber: number, width: number, height: number) {
  const plot = sitePlot(plotNumber)
  if (!plot) throw new Error(`없는 구획: ${plotNumber}`)
  const [[west, south], [east, north]] = SITE_BOUNDS
  const pad = 28
  const scale = Math.min(
    (width - pad * 2) / (worldX(east) - worldX(west)),
    (height - pad * 2) / (worldY(south) - worldY(north))
  )
  const [lng, lat] = plotCenter(plot)
  return {
    x: width / 2 + (worldX(lng) - (worldX(west) + worldX(east)) / 2) * scale,
    y: height / 2 + (worldY(lat) - (worldY(south) + worldY(north)) / 2) * scale,
  }
}

/** 지도에서 그 자리를 한 번 눌러 확대하고, 가운데의 구획을 누른다 */
async function pickOnMap(page: Page, plotNumber: number, zoomCaption: string) {
  const map = page.locator('[data-map-ready="true"]')
  await expect(map).toBeVisible({ timeout: 30_000 })
  await scrollTo(page, map, 110)
  const box = await map.boundingBox()
  if (!box) throw new Error('지도 상자가 없다')
  const point = pixelOf(plotNumber, box.width, box.height)
  await page.touchscreen.tap(box.x + point.x, box.y + point.y)
  await say(page, zoomCaption, 2600)
  await page.touchscreen.tap(box.x + box.width / 2, box.y + box.height / 2)
  await expect(page.getByTestId('plot-panel')).toContainText(`${plotNumber}번 구획`)
}

/** 신청서를 채운다 */
async function fillForm(
  page: Page,
  input: { name: string; phone: string }
) {
  const name = page.getByLabel('이름', { exact: true })
  await scrollTo(page, name, 140)
  await name.tap()
  await name.pressSequentially(input.name, { delay: 120 })
  const phone = page.getByLabel('휴대폰 번호', { exact: true })
  await phone.tap()
  await phone.pressSequentially(input.phone, { delay: 70 })

  const terms = page.getByLabel('이용약관에 동의합니다')
  await scrollTo(page, terms, 160)
  await tap(page, terms, 400)
  await tap(page, page.getByLabel('개인정보 수집·이용에 동의합니다'), 400)
}

/** 내 텃밭의 입금 안내를 확인하고 자막과 함께 보인다 */
async function showPending(page: Page, plotNumber: number, name: string, corpKey: 'HOJEONG' | 'KJFARM') {
  const corp = CORPS[corpKey]
  const pyeong = sitePlot(plotNumber)!.pyeong
  const amount = formatKrw(priceOf(pyeong))
  await expect(page).toHaveURL(/\/my$/)
  await expect(page.getByText('입금 대기', { exact: true })).toBeVisible()
  await expect(page.getByText(`${corp.bank} ${corp.account}`)).toBeVisible()
  await expect(page.locator('dl').getByText(corp.holder, { exact: true })).toBeVisible()
  await expect(page.getByText(amount, { exact: true })).toBeVisible()
  await expect(page.getByText(`${name}${plotNumber}`, { exact: true })).toBeVisible()

  await page.evaluate(() => window.scrollTo({ top: 0, behavior: 'smooth' }))
  await say(page, `내 텃밭: '입금 대기'\n${plotNumber}번 구획 · ${pyeong}평입니다.`, 3400)
  await scrollTo(page, page.getByText('입금 계좌', { exact: true }), 150)
  await say(
    page,
    `${corp.label} 땅의 구획이라 ${corp.label} 계좌가 나옵니다.\n금액 ${amount} · 입금자명 ${name}${plotNumber}`,
    4200
  )
}

/** 운영자 PC의 자동 조회가 보내는 것과 같은 시험 입금 */
async function deposit(page: Page, plotNumber: number, name: string, corpKey: 'HOJEONG' | 'KJFARM') {
  const amountKrw = priceOf(sitePlot(plotNumber)!.pyeong)
  await say(
    page,
    `(시연) 운영자 PC가 ${CORPS[corpKey].label} 통장을 조회해\n'${name}${plotNumber}' ${formatKrw(amountKrw)} 입금을 홈페이지로 보냅니다.`,
    3600
  )
  const result = await sendDeposits(page.request, corpKey, [
    { depositor: `${name}${plotNumber}`, amountKrw },
  ])
  expect(result).toMatchObject({ new: 1, matched: 1, unmatched: 0 })
  await page.reload()
  await expect(page.getByText('확정', { exact: true })).toBeVisible()
  await expect(page.getByText(/입금을 확인했습니다/)).toBeVisible()
  await page.evaluate(() => window.scrollTo({ top: 0, behavior: 'smooth' }))
  await say(page, `입금이 확인되면 내 텃밭이 '확정'으로 바뀝니다.\n문자는 보내지 않고, 로그인해서 여기서 봅니다.`, 4200)
  await scrollTo(page, page.getByText(/입금을 확인했습니다/), 150)
  await page.waitForTimeout(2200)
}

test('자리 고르기부터 확정까지 (호정 3평, 케이제이팜 5평)', async ({ page, context }) => {
  test.skip(!hasIngestToken(), 'BANK_INGEST_TOKEN 이 없다 (.env.local)')
  expect(sitePlot(HOJEONG_PLOT)).toMatchObject({ corp: 'HOJEONG', pyeong: 3, zone: 1 })
  expect(sitePlot(KJFARM_PLOT)).toMatchObject({ corp: 'KJFARM', pyeong: 5, zone: 8 })
  await context.addInitScript(overlay)

  /* ── 1. 홈 → 자리 고르기 ───────────────────────────── */
  await page.goto('/')
  await say(page, '여월농장 시연 ①\n홈페이지에 들어갑니다.', 2600)
  const start = page
    .getByRole('navigation', { name: '화면 아래 바로가기' })
    .getByRole('link', { name: '자리 고르기' })
  await scrollTo(page, page.getByText('3평 10만 원', { exact: true }), 330)
  await say(page, '구획은 3평과 5평 두 가지입니다.\n[자리 고르기]를 누릅니다.', 3000)
  await tap(page, start)

  /* ── 2. 지도에서 고르기 → 이 자리 신청 ─────────────── */
  await expect(page).toHaveURL(/\/apply$/)
  await say(page, '② 자리 고르기\n지도 위에 크기와 비용이 적혀 있습니다.', 3000)
  await pickOnMap(page, HOJEONG_PLOT, '누른 곳이 먼저 크게 보입니다.\n이제 원하는 구획을 누릅니다.')
  const panel = page.getByTestId('plot-panel')
  await expect(panel).toContainText(`${HOJEONG_PLOT}번 구획 · 3평 · 100,000원`)
  await say(page, `아래에 '${HOJEONG_PLOT}번 구획 · 3평 · 100,000원'이 나옵니다.\n[이 자리 신청]을 누릅니다.`, 3600)
  await tap(page, panel.getByRole('link', { name: '이 자리 신청' }))

  /* ── 로그인 ───────────────────────────────────────── */
  await expect(page).toHaveURL(/\/login\?next=/)
  await say(page, '로그인 화면입니다. 카카오나 구글로 로그인합니다.\n(시연에서는 시험 회원으로 로그인합니다)', 3800)
  await context.addCookies([await memberCookie(E2E_USER_ID)])
  await page.goto(`/apply/${HOJEONG_PLOT}`)

  /* ── 3. 신청서: 체험비·지원하는 것·받는 곳 ──────────── */
  await expect(page.getByRole('heading', { level: 1 })).toHaveText(`${HOJEONG_PLOT}번 구획 신청`)
  await expect(page.locator('dl').getByText(CORPS.HOJEONG.name, { exact: true })).toBeVisible()
  await scrollTo(page, page.getByRole('heading', { level: 1 }), 110)
  await say(
    page,
    `③ 신청서\n면적 3평 · 체험비 100,000원(한 시즌)\n지원: 로터리 작업, 농업용수, 퇴비, 농기구, 씨앗\n받는 곳: ${CORPS.HOJEONG.name}`,
    5200
  )
  await fillForm(page, {
    name: '홍길동',
    phone: '010-0000-0001',
  })
  await say(page, '이름과 번호를 적고 약관에 동의한 뒤\n[신청하기]를 누릅니다.', 2800)
  await tap(page, page.getByRole('button', { name: '신청하기' }))

  /* ── 4. 내 텃밭: 입금 안내 → 입금 확인 → 확정 ──────── */
  await showPending(page, HOJEONG_PLOT, '홍길동', 'HOJEONG')
  await deposit(page, HOJEONG_PLOT, '홍길동', 'HOJEONG')

  /* ── 5. 케이제이팜 땅의 5평 구획 ───────────────────── */
  await context.clearCookies()
  await context.addCookies([await memberCookie(E2E_USER_2)])
  await page.goto('/apply')
  await say(page, '여월농장 시연 ②\n다른 분이 케이제이팜 땅(밭 8)의 5평 구획을 고릅니다.', 3400)
  await pickOnMap(page, KJFARM_PLOT, '남쪽 밭을 눌러 크게 본 뒤\n구획을 누릅니다.')
  await expect(panel).toContainText(`${KJFARM_PLOT}번 구획 · 5평 · 150,000원`)
  await say(page, `'${KJFARM_PLOT}번 구획 · 5평 · 150,000원'\n[이 자리 신청]을 누릅니다.`, 3200)
  await tap(page, panel.getByRole('link', { name: '이 자리 신청' }))

  await expect(page.getByRole('heading', { level: 1 })).toHaveText(`${KJFARM_PLOT}번 구획 신청`)
  await expect(page.locator('dl').getByText(CORPS.KJFARM.name, { exact: true })).toBeVisible()
  await scrollTo(page, page.getByRole('heading', { level: 1 }), 110)
  await say(page, `받는 곳이 ${CORPS.KJFARM.name}로 바뀌었습니다.\n체험비는 5평이라 150,000원입니다.`, 4200)
  await fillForm(page, {
    name: '김영희',
    phone: '010-0000-0002',
  })
  await tap(page, page.getByRole('button', { name: '신청하기' }))
  await showPending(page, KJFARM_PLOT, '김영희', 'KJFARM')
  await deposit(page, KJFARM_PLOT, '김영희', 'KJFARM')

  /* ── 6. 운영자 화면: 신청 관리 ─────────────────────── */
  await context.addCookies([await adminCookie()])
  // 시연 신청만 보이게 시험 번호(010-0000-)로 찾는다. 이 PC에서 직접 넣어 본 신청은 영상에 넣지 않는다
  await page.goto('/admin/applications?q=010-0000')
  // 카드 안의 줄도 listitem 이라 '번 구획'이 든 바깥 카드만 고른다
  const cards = page
    .getByRole('listitem')
    .filter({ hasText: /\d+번 구획/ })
    .filter({ hasText: '입금자명' })
  await expect(cards.filter({ hasText: `${HOJEONG_PLOT}번 구획` })).toContainText(`홍길동${HOJEONG_PLOT}`)
  await expect(cards.filter({ hasText: `${KJFARM_PLOT}번 구획` })).toContainText(`김영희${KJFARM_PLOT}`)
  await say(page, '운영자 화면 · 신청 관리\n법인·크기·금액과 입금자명이 보입니다.', 3000)
  await scrollTo(page, cards.first(), 120)
  await page.waitForTimeout(3500)
  await scrollTo(page, cards.nth(1), 120)
  await page.waitForTimeout(3500)
  await say(page, '시연 끝. 시연에 쓴 회원·신청·입금은 지웁니다.', 2600)
})
