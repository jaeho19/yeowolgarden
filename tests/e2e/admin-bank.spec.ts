import { expect, test } from '@playwright/test'
import * as XLSX from 'xlsx'

import {
  adminCookie,
  clearE2eApplications,
  clearE2eBank,
  clearE2eUploads,
  corpOfPlot,
  firstAvailablePlot,
  hasIngestToken,
  memberCookie,
  openDevDb,
  sendDeposits,
  plotPrice,
  plotPriceText,
} from './helpers'

test.describe.configure({ mode: 'serial' })

const startedAt = Date.now()

async function reset() {
  const client = openDevDb()
  await clearE2eApplications(client)
  await clearE2eBank(client)
  await clearE2eUploads(client, startedAt)
  client.close()
}

test.beforeAll(reset)
test.afterAll(reset)

test('어드민이 아니면 로그인 화면으로 간다', async ({ page, context }) => {
  await page.goto('/admin/bank')
  await expect(page).toHaveURL(/\/admin\/login/)

  // 회원으로 로그인해 있어도 마찬가지다
  await context.addCookies([await memberCookie()])
  await page.goto('/admin/bank')
  await expect(page).toHaveURL(/\/admin\/login/)
})

test('입금 대조 화면에 다섯 부분이 나온다', async ({ page, context }) => {
  await context.addCookies([await adminCookie()])
  await page.goto('/admin/bank')

  await expect(page.getByRole('heading', { level: 1 })).toHaveText('입금 대조')
  for (const title of [
    '반영 상태',
    '미매칭 입금',
    '다른 계좌 입금',
    '기한 지난 미입금',
    '파일 올리기',
  ]) {
    await expect(
      page.getByRole('heading', { level: 2, name: new RegExp(`^${title}`) })
    ).toBeVisible()
  }
  await expect(page.getByText('호정 계좌', { exact: true })).toBeVisible()
  await expect(page.getByText('케이제이팜 계좌', { exact: true })).toBeVisible()
  await expect(page.getByRole('button', { name: '올리고 대조하기' })).toBeVisible()
})

test('맞추지 못한 입금이 목록에 뜨고, 무관한 입금으로 표시하면 사라진다', async ({
  page,
  context,
  request,
}) => {
  test.skip(!hasIngestToken(), 'BANK_INGEST_TOKEN 이 없다 (.env.local)')
  const result = await sendDeposits(request, 'HOJEONG', [
    { depositor: '시험퇴비대금', amountKrw: 35_000 },
  ])
  expect(result).toMatchObject({ new: 1, matched: 0, unmatched: 1 })

  await context.addCookies([await adminCookie()])
  await page.goto('/admin/bank')
  const item = page.getByRole('listitem').filter({ hasText: '시험퇴비대금' })
  await expect(item).toContainText('35,000원')
  await expect(item).toContainText('호정 계좌')
  await expect(item).toContainText('맞는 신청이 없습니다.')

  page.once('dialog', (dialog) => dialog.accept())
  await item.getByRole('button', { name: '무관한 입금' }).click()

  await expect(page.getByText('시험퇴비대금')).toHaveCount(0)
})

test('다른 이름으로 들어온 입금을 찾아 연결하면 신청이 확정된다', async ({
  page,
  context,
  request,
}) => {
  test.skip(!hasIngestToken(), 'BANK_INGEST_TOKEN 이 없다 (.env.local)')
  const client = openDevDb()
  const plot = await firstAvailablePlot(client)
  const corp = await corpOfPlot(client, plot)
  client.close()

  // 회원이 신청하고, 가족 이름으로 입금한다
  await context.addCookies([await memberCookie()])
  const applied = await context.request.post('/api/applications', {
    data: {
      plotNumber: plot,
      name: '시험이',
      phone: '010-0000-0001',
      termsAgreed: true,
      privacyAgreed: true,
    },
  })
  expect(applied.status()).toBe(201)
  await sendDeposits(request, corp, [{ depositor: '시험가족', amountKrw: plotPrice(plot) }])

  await context.addCookies([await adminCookie()])
  await page.goto('/admin/bank')
  const item = page.getByRole('listitem').filter({ hasText: '시험가족' })
  await expect(item).toContainText(plotPriceText(plot))

  await item.getByRole('button', { name: '다른 신청 찾기' }).click()
  await item.getByLabel('신청자 이름이나 구획 번호').fill(String(plot))
  const found = item.getByRole('list', { name: '찾은 신청' })
  await expect(found).toContainText(`${plot}번 구획`)
  await expect(found).toContainText('시험이')

  page.once('dialog', (dialog) => dialog.accept())
  await found.getByRole('button', { name: '이 신청으로 확정' }).click()
  await expect(page.getByText('시험가족')).toHaveCount(0)

  // 신청자의 내 텃밭이 확정으로 바뀌었다
  await page.goto('/my')
  await expect(page.getByText('확정', { exact: true })).toBeVisible()
  await expect(page.getByText(`${plot}번 구획`, { exact: true })).toBeVisible()
})

test('거래내역 파일을 올리면 대조 결과가 나오고 못 맞춘 입금이 목록에 뜬다', async ({
  page,
  context,
}) => {
  // 농협 파일을 흉내 낸 엑셀: 머리글 위에 계좌번호, 출금 한 줄과 입금 한 줄
  const sheet = XLSX.utils.aoa_to_sheet([
    ['거래내역조회'],
    ['계좌번호', '351-1404-1415-83'],
    ['거래일시', '출금금액', '입금금액', '거래후잔액', '거래내용', '거래기록사항'],
    ['2020/01/03 09:00:00', 50000, '', 950000, '인터넷뱅킹', '시험파일출금'],
    ['2020/01/03 10:00:00', '', 35000, 985000, '타행이체', '시험파일입금'],
  ])
  const workbook = XLSX.utils.book_new()
  XLSX.utils.book_append_sheet(workbook, sheet, '거래내역')
  const buffer = XLSX.write(workbook, { bookType: 'biff8', type: 'buffer' }) as Buffer

  await context.addCookies([await adminCookie()])
  await page.goto('/admin/bank')
  await page.getByLabel('거래내역 파일').setInputFiles({
    name: 'myexcel.xls',
    mimeType: 'application/vnd.ms-excel',
    buffer,
  })
  await page.getByRole('button', { name: '올리고 대조하기' }).click()

  await expect(
    page.getByText(
      '호정 계좌: 입금 1건을 읽었습니다. 새 입금 1건 중 0건을 확정했고 1건은 맞추지 못했습니다.'
    )
  ).toBeVisible()
  const item = page.getByRole('listitem').filter({ hasText: '시험파일입금' })
  await expect(item).toContainText('35,000원')
  // 출금 줄은 넣지 않는다
  await expect(page.getByText('시험파일출금')).toHaveCount(0)
  // 방금 올렸으므로 호정 계좌의 마지막 반영이 '파일 올리기'로 찍힌다
  await expect(
    page.getByRole('listitem').filter({ hasText: '호정 계좌' }).first()
  ).toContainText('파일 올리기 · 읽은 입금 1건 · 새 입금 1건 · 확정 0건')

  // 같은 파일을 다시 올리면 새 입금이 없다
  await page.getByLabel('거래내역 파일').setInputFiles({
    name: 'myexcel.xls',
    mimeType: 'application/vnd.ms-excel',
    buffer,
  })
  await page.getByRole('button', { name: '올리고 대조하기' }).click()
  await expect(page.getByText(/새 입금 0건 중 0건을 확정했고/)).toBeVisible()
})
