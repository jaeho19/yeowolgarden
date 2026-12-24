import type { Metadata } from 'next'
import { headers } from 'next/headers'
import { redirect } from 'next/navigation'

import { SocialLoginButton } from '@/components/public/SocialLoginButton'
import { isKakaoTalkInApp, kakaoTalkExternalUrl } from '@/lib/in-app-browser'
import { getMember } from '@/lib/member-guard'
import { MEMBER_HOME, safeNextPath } from '@/lib/safe-next'

import { loginWithGoogle, loginWithKakao } from './actions'

export const metadata: Metadata = {
  title: '로그인',
  robots: { index: false, follow: false },
}

const SITE_URL =
  process.env.NEXT_PUBLIC_SITE_URL ?? 'https://yeowolfarm.netlify.app'

export default async function LoginPage({
  searchParams,
}: {
  searchParams: Promise<{
    next?: string | string[]
    error?: string | string[]
  }>
}) {
  const params = await searchParams
  const next = safeNextPath(params.next, MEMBER_HOME)
  if (await getMember()) redirect(next)

  const inKakaoTalk = isKakaoTalkInApp((await headers()).get('user-agent'))
  const failed = typeof params.error === 'string' && params.error.length > 0
  const thisPage = `${SITE_URL}/login?next=${encodeURIComponent(next)}`

  return (
    <section className="py-12 sm:py-20" aria-labelledby="login-heading">
      <div className="mx-auto max-w-md px-4 sm:px-6">
        <h1
          id="login-heading"
          className="font-heading text-h2 font-bold leading-tight tracking-tight text-foreground"
        >
          로그인
        </h1>

        {failed && (
          <p
            role="alert"
            className="mt-6 rounded-md border border-destructive/40 bg-destructive/10 p-4 text-base text-destructive"
          >
            로그인하지 못했습니다. 다시 시도해 주세요.
          </p>
        )}

        <div className="mt-8 space-y-4">
          <form action={loginWithKakao}>
            <input type="hidden" name="next" value={next} />
            <SocialLoginButton provider="kakao" />
          </form>

          {inKakaoTalk ? (
            <div className="rounded-xl border border-border bg-card p-4">
              <p className="text-base leading-relaxed text-foreground">
                구글로 로그인하려면 크롬·삼성 인터넷에서 열어 주세요.
              </p>
              <a
                href={kakaoTalkExternalUrl(thisPage)}
                className="mt-3 flex h-12 w-full items-center justify-center rounded-lg border border-border bg-background text-base font-medium text-foreground hover:bg-muted"
              >
                다른 브라우저로 열기
              </a>
            </div>
          ) : (
            <form action={loginWithGoogle}>
              <input type="hidden" name="next" value={next} />
              <SocialLoginButton provider="google" />
            </form>
          )}
        </div>

        <p className="mt-8 text-base leading-relaxed text-muted-foreground">
          로그인은 본인 확인에만 씁니다. 카카오·구글에서 이름이나 연락처를 받아
          오지 않습니다.
        </p>
      </div>
    </section>
  )
}
