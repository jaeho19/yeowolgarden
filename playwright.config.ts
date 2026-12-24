import { defineConfig, devices } from '@playwright/test'

/**
 * 화면 테스트. 개발 서버(http://localhost:3000)와 개발용 DB(local.db)를 쓴다.
 * 개발 서버가 떠 있으면 그대로 쓰고, 없으면 띄운다.
 * 로그인은 tests/e2e/helpers.ts 가 회원 세션 쿠키를 직접 만들어 넣는다.
 */
export default defineConfig({
  testDir: './tests/e2e',
  globalSetup: './tests/e2e/global-setup.ts',
  fullyParallel: false,
  workers: 1,
  timeout: 60_000,
  expect: { timeout: 10_000 },
  reporter: 'list',
  use: {
    baseURL: 'http://localhost:3000',
    trace: 'retain-on-failure',
  },
  projects: [
    {
      // 휴대폰 화면을 기준으로 본다
      name: 'mobile',
      use: {
        ...devices['Pixel 7'],
        // 지도(WebGL2)가 화면 없는 브라우저에서도 그려지게 한다
        launchOptions: {
          args: [
            '--use-gl=angle',
            '--use-angle=swiftshader',
            '--enable-unsafe-swiftshader',
            '--ignore-gpu-blocklist',
          ],
        },
      },
    },
  ],
  webServer: {
    command: 'pnpm dev',
    url: 'http://localhost:3000/login',
    reuseExistingServer: true,
    timeout: 120_000,
  },
})
