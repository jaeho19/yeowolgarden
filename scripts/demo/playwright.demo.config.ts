import { defineConfig, devices } from '@playwright/test'

/**
 * 시연 영상 만들기. 화면 테스트와 같은 개발 서버(http://localhost:3000)와 개발용 DB(local.db)를 쓰고,
 * 끝나면 시험 회원·신청·입금을 지우고 접수 설정을 되돌린다(tests/e2e/global-setup.ts).
 *
 * 사용: pnpm exec playwright test --config scripts/demo/playwright.demo.config.ts
 * 영상: test-results/demo/ 아래 video.webm (mp4 로 바꾸는 법은 apply-flow.demo.ts 머리말)
 */
export default defineConfig({
  testDir: '.',
  testMatch: '*.demo.ts',
  globalSetup: '../../tests/e2e/global-setup.ts',
  outputDir: '../../test-results/demo',
  workers: 1,
  timeout: 300_000,
  expect: { timeout: 15_000 },
  reporter: 'list',
  use: {
    ...devices['Pixel 7'],
    baseURL: 'http://localhost:3000',
    video: { mode: 'on', size: { width: 412, height: 915 } },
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
})
