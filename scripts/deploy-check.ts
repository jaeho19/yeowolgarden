/**
 * 실제 배포 전에 코드에 들어 있어야 하는 값을 본다.
 * Netlify 실제 배포(netlify.toml 의 [context.production])에서 db:deploy 보다 먼저 돈다.
 * 문제가 있으면 DB를 건드리기 전에 빌드가 멈추고 지금 사이트가 그대로 남는다.
 *   pnpm check:deploy
 *
 * 지금 보는 것: 개인정보 처리방침 시행일 (lib/privacy-policy.ts, 배포하는 날로 넣는다)
 *
 * CONTEXT 가 production 이 아니면 건너뛴다. 이 PC에서 돌려 보려면 --force
 */
import { privacyEffectiveProblem } from '../lib/privacy-policy'

function main(): number {
  const force = process.argv.includes('--force')
  const context = process.env.CONTEXT
  if (!force && context !== 'production') {
    console.log(`[check:deploy] 실제 배포가 아니라 건너뜁니다 (CONTEXT=${context ?? '없음'})`)
    return 0
  }

  const problems = [privacyEffectiveProblem()].filter((p): p is string => p !== null)
  if (problems.length > 0) {
    for (const problem of problems) console.error(`[check:deploy] 멈춤: ${problem}`)
    return 1
  }
  console.log('[check:deploy] 통과')
  return 0
}

process.exit(main())
