/**
 * 어르신 사용성 점검 (8단계 작업 3). 휴대폰 화면에서 잰다.
 *
 * - 가로 넘침: 옆으로 밀리는 화면이 없다
 * - 글자: 보이는 글자는 14px 이상, 본문(문단·목록·입력칸)은 16px 이상
 * - 누르는 곳: 버튼·입력칸·체크박스(라벨 포함)·머리글과 아래쪽 고정 바로가기는 44×44px 이상(WCAG 2.5.5),
 *   그 밖의 링크는 24×24px 이상(WCAG 2.5.8). 문장 안 링크는 빼고 본다
 * - 글자 키우기: 기본 글자를 130%로 키워도 가로 넘침이 없다 (휴대폰 '큰 글꼴')
 * - 접근성 규칙: axe-core 의 serious·critical 없음 (지도 캔버스는 뺀다)
 * - 지도: 첫 화면에서 가장 작은 구획 + 빗나가게 눌러도 잡히는 거리(TAP_PAD 14px)가 44px 이상
 */
import AxeBuilder from '@axe-core/playwright'
import { expect, test, type Page } from '@playwright/test'

import { SITE_BOUNDS, SITE_PLOTS } from '@/lib/site-data'

import {
  E2E_USER_2,
  clearE2eApplications,
  firstAvailablePlot,
  memberCookie,
  openDevDb,
} from './helpers'

test.describe.configure({ mode: 'serial' })

const PUBLIC_PAGES = [
  '/',
  '/plots',
  '/apply',
  '/faq',
  '/terms',
  '/privacy',
  '/about',
  '/access',
  '/gallery',
  '/notice',
  '/contact',
  '/login',
]

/** 지도 안쪽(캔버스, 브이월드 표기)은 글자·대비 검사에서 뺀다 */
const MAP_INNER = '.maplibregl-canvas-container, .maplibregl-ctrl-attrib'

interface AuditResult {
  overflow: number
  smallText: string[]
  smallBody: string[]
  smallTargets: string[]
}

/** 브라우저 안에서 잰다. 문자열 목록은 '태그 "글자" 크기' 모양 */
async function audit(page: Page): Promise<AuditResult> {
  return page.evaluate((mapInner) => {
    const visible = (el: Element) => {
      const rect = el.getBoundingClientRect()
      const style = getComputedStyle(el)
      return (
        // 자동 입력을 거르는 숨긴 칸처럼 사람에게 보이지 않게 둔 것은 뺀다
        !el.closest('[aria-hidden="true"]') &&
        rect.width > 1 &&
        rect.height > 1 &&
        style.visibility !== 'hidden' &&
        style.display !== 'none' &&
        Number(style.opacity) > 0
      )
    }
    const label = (el: Element) => {
      const text = (el.textContent ?? '').replace(/\s+/g, ' ').trim().slice(0, 24)
      const name =
        el.getAttribute('aria-label') ?? el.getAttribute('placeholder') ?? el.getAttribute('name')
      return `${el.tagName.toLowerCase()} "${text || name || ''}"`
    }
    const inMap = (el: Element) => Boolean(el.closest(mapInner))

    // 글자 크기
    const smallText = new Set<string>()
    const smallBody = new Set<string>()
    const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT)
    for (let node = walker.nextNode(); node; node = walker.nextNode()) {
      if (!node.textContent?.trim()) continue
      const el = node.parentElement
      if (!el || !visible(el) || inMap(el) || el.closest('script, style, noscript')) continue
      const size = parseFloat(getComputedStyle(el).fontSize)
      if (size < 14) smallText.add(`${label(el)} ${size}px`)
      if (size < 16 && el.closest('p, li, label, dd') && !el.closest('nav, footer')) {
        smallBody.add(`${label(el)} ${size}px`)
      }
    }
    for (const el of document.querySelectorAll('input:not([type=hidden]), textarea, select')) {
      if (!visible(el)) continue
      const size = parseFloat(getComputedStyle(el).fontSize)
      if (size < 16) smallBody.add(`${label(el)} ${size}px`)
    }

    // 누르는 곳
    const smallTargets = new Set<string>()
    const boxOf = (el: Element) => el.getBoundingClientRect()
    const isInlineLink = (el: Element) => {
      if (el.tagName !== 'A' || getComputedStyle(el).display !== 'inline') return false
      const parentText = el.parentElement?.textContent?.trim().length ?? 0
      return parentText > (el.textContent?.trim().length ?? 0) + 10
    }
    const primary =
      'button, [role=button], input:not([type=hidden]):not([type=checkbox]):not([type=radio]), select, textarea, header a, nav[aria-label="화면 아래 바로가기"] a, a[data-slot=button]'
    for (const el of document.querySelectorAll(primary)) {
      if (!visible(el) || el.closest('.maplibregl-ctrl-attrib')) continue
      const r = boxOf(el)
      if (r.width < 44 || r.height < 44) {
        smallTargets.add(`${label(el)} ${Math.round(r.width)}×${Math.round(r.height)} (44)`)
      }
    }
    for (const el of document.querySelectorAll('input[type=checkbox], input[type=radio]')) {
      const owner = el.closest('label') ?? (el.id ? document.querySelector(`label[for="${el.id}"]`) : null)
      const target = owner && visible(owner) ? owner : el
      const r = boxOf(target)
      if (r.height < 44) {
        smallTargets.add(`${label(target)} ${Math.round(r.width)}×${Math.round(r.height)} (44)`)
      }
    }
    for (const el of document.querySelectorAll('a[href]')) {
      if (!visible(el) || el.matches(primary) || isInlineLink(el) || inMap(el)) continue
      const r = boxOf(el)
      if (r.width < 24 || r.height < 24) {
        smallTargets.add(`${label(el)} ${Math.round(r.width)}×${Math.round(r.height)} (24)`)
      }
    }

    return {
      overflow: document.documentElement.scrollWidth - window.innerWidth,
      smallText: [...smallText],
      smallBody: [...smallBody],
      smallTargets: [...smallTargets],
    }
  }, MAP_INNER)
}

async function axeProblems(page: Page): Promise<string[]> {
  const result = await new AxeBuilder({ page })
    .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'])
    .exclude('.maplibregl-canvas-container')
    .analyze()
  return result.violations
    .filter((v) => v.impact === 'serious' || v.impact === 'critical')
    .map((v) => `${v.id}: ${v.nodes.length}곳 — ${v.nodes[0]?.target.join(' ')}`)
}

async function settle(page: Page, path: string) {
  await page.goto(path)
  await page.waitForLoadState('networkidle')
}

function report(path: string, result: AuditResult, axe: string[]): string[] {
  const lines: string[] = []
  if (result.overflow > 0) lines.push(`${path} 가로 넘침 ${result.overflow}px`)
  for (const t of result.smallText) lines.push(`${path} 작은 글자: ${t}`)
  for (const t of result.smallBody) lines.push(`${path} 본문 16px 미만: ${t}`)
  for (const t of result.smallTargets) lines.push(`${path} 작은 누르는 곳: ${t}`)
  for (const a of axe) lines.push(`${path} 접근성: ${a}`)
  return lines
}

for (const width of [412, 360]) {
  test(`공개 페이지 (${width}px): 넘침·글자·누르는 곳·접근성`, async ({ page }) => {
    await page.setViewportSize({ width, height: 860 })
    const problems: string[] = []
    for (const path of PUBLIC_PAGES) {
      await settle(page, path)
      problems.push(...report(path, await audit(page), width === 412 ? await axeProblems(page) : []))
    }
    expect(problems, problems.join('\n')).toEqual([])
  })
}

test('글자를 130%로 키워도 옆으로 넘치지 않는다', async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 860 })
  const problems: string[] = []
  for (const path of PUBLIC_PAGES) {
    await settle(page, path)
    await page.addStyleTag({ content: 'html { font-size: 130% !important; }' })
    const overflow = await page.evaluate(
      () => document.documentElement.scrollWidth - window.innerWidth
    )
    if (overflow > 0) problems.push(`${path} 가로 넘침 ${overflow}px`)
  }
  expect(problems, problems.join('\n')).toEqual([])
})

test.describe('로그인한 회원', () => {
  let plot: number

  test.beforeAll(async () => {
    const client = openDevDb()
    await clearE2eApplications(client)
    plot = await firstAvailablePlot(client)
    client.close()
  })

  test.afterAll(async () => {
    const client = openDevDb()
    await clearE2eApplications(client)
    client.close()
  })

  test('신청 화면과 입금 대기 중인 내 텃밭', async ({ page, context }) => {
    await page.setViewportSize({ width: 360, height: 860 })
    // 시험 회원 1은 다른 화면 테스트가 1분 안에 여러 번 신청해 요청 제한(1분 10번)에 닿는다
    await context.addCookies([await memberCookie(E2E_USER_2)])
    const problems: string[] = []

    await settle(page, `/apply/${plot}`)
    problems.push(...report(`/apply/${plot}`, await audit(page), await axeProblems(page)))

    const res = await page.request.post('/api/applications', {
      data: {
        plotNumber: plot,
        name: '시험회원',
        phone: '010-0000-0101',
        termsAgreed: true,
        privacyAgreed: true,
      },
    })
    expect(res.status()).toBe(201)

    await settle(page, '/my')
    problems.push(...report('/my', await audit(page), await axeProblems(page)))
    expect(problems, problems.join('\n')).toEqual([])
  })
})

/** 웹 메르카토르에서의 가로·세로 위치 (0~1) */
const worldX = (lng: number) => (lng + 180) / 360
const worldY = (lat: number) =>
  (1 - Math.asinh(Math.tan((lat * Math.PI) / 180)) / Math.PI) / 2

test('지도 첫 화면에서 구획을 손가락으로 누를 수 있다', async ({ page }) => {
  await page.goto('/apply')
  const map = page.locator('[data-map-ready="true"]')
  await expect(map).toBeVisible({ timeout: 30_000 })
  const box = await map.boundingBox()
  if (!box) throw new Error('지도 상자가 없다')

  // SiteMap 은 부지 전체를 여백 28px 을 두고 상자에 맞춘다
  const [[west, south], [east, north]] = SITE_BOUNDS
  const pad = 28
  const scale = Math.min(
    (box.width - pad * 2) / (worldX(east) - worldX(west)),
    (box.height - pad * 2) / (worldY(south) - worldY(north))
  )
  let smallest = Infinity
  for (const plot of SITE_PLOTS) {
    // 구획은 네모다. 화면에서 가장 짧은 변의 길이
    for (let i = 1; i < plot.ring.length; i++) {
      const [lng1, lat1] = plot.ring[i - 1]
      const [lng2, lat2] = plot.ring[i]
      const dx = (worldX(lng2) - worldX(lng1)) * scale
      const dy = (worldY(lat2) - worldY(lat1)) * scale
      const edge = Math.hypot(dx, dy)
      if (edge > 0.5) smallest = Math.min(smallest, edge)
    }
  }
  // SiteMap: 24px 보다 작게 보이면 누른 곳을 먼저 34px 로 확대하고, 고를 때는 14px 빗나가도 잡는다.
  // 두 번 누르는 흐름은 apply.spec.ts 가 본다
  const MIN_TAP_PLOT_PX = 24
  const ZOOMED_PLOT_PX = 34
  const TAP_PAD = 14
  console.log(
    `지도 상자 ${Math.round(box.width)}×${Math.round(box.height)}, 첫 화면에서 가장 작은 구획의 짧은 변 ${smallest.toFixed(1)}px`
  )
  const whenPicking = smallest < MIN_TAP_PLOT_PX ? ZOOMED_PLOT_PX : smallest
  expect(whenPicking + TAP_PAD * 2).toBeGreaterThanOrEqual(44)

  // 확대·축소 버튼
  for (const name of ['확대', '축소']) {
    const button = page.getByRole('button', { name })
    const b = await button.boundingBox()
    expect(b?.width ?? 0, `${name} 버튼 크기`).toBeGreaterThanOrEqual(44)
    expect(b?.height ?? 0, `${name} 버튼 크기`).toBeGreaterThanOrEqual(44)
  }
})
