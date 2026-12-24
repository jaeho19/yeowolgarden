'use client'

import { useFormStatus } from 'react-dom'

import { cn } from '@/lib/utils'

type Provider = 'kakao' | 'google'

// 색과 문구는 카카오·구글의 로그인 버튼 지침을 따른다
const STYLE: Record<Provider, string> = {
  kakao: 'bg-[#FEE500] text-[#191919] hover:bg-[#F2D900]',
  google: 'border border-[#747775] bg-white text-[#1F1F1F] hover:bg-[#F2F2F2]',
}

const LABEL: Record<Provider, string> = {
  kakao: '카카오 로그인',
  google: 'Google 계정으로 로그인',
}

function KakaoSymbol() {
  return (
    <svg viewBox="0 0 24 24" className="size-6" aria-hidden>
      <path
        fill="#191919"
        d="M12 3C6.48 3 2 6.54 2 10.9c0 2.8 1.86 5.27 4.66 6.67l-.95 3.52c-.08.31.27.56.54.38l4.18-2.77c.51.06 1.04.1 1.57.1 5.52 0 10-3.54 10-7.9S17.52 3 12 3z"
      />
    </svg>
  )
}

function GoogleSymbol() {
  return (
    <svg viewBox="0 0 48 48" className="size-6" aria-hidden>
      <path
        fill="#EA4335"
        d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5z"
      />
      <path
        fill="#4285F4"
        d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.26 5.48-4.78 7.18l7.73 6c4.51-4.18 7.09-10.36 7.09-17.65z"
      />
      <path
        fill="#FBBC05"
        d="M10.53 28.59c-.48-1.45-.76-2.99-.76-4.59s.27-3.14.76-4.59l-7.98-6.19C.92 16.46 0 20.12 0 24c0 3.88.92 7.54 2.56 10.78l7.97-6.19z"
      />
      <path
        fill="#34A853"
        d="M24 48c6.48 0 11.93-2.13 15.89-5.81l-7.73-6c-2.15 1.45-4.92 2.3-8.16 2.3-6.26 0-11.57-4.22-13.47-9.91l-7.98 6.19C6.51 42.62 14.62 48 24 48z"
      />
    </svg>
  )
}

/** 로그인 폼 안에 두는 제출 버튼. 누른 뒤에는 다시 눌리지 않는다. */
export function SocialLoginButton({ provider }: { provider: Provider }) {
  const { pending } = useFormStatus()

  return (
    <button
      type="submit"
      disabled={pending}
      aria-busy={pending}
      className={cn(
        'flex h-14 w-full items-center justify-center gap-3 rounded-xl text-lg font-semibold transition-colors',
        'outline-none focus-visible:ring-3 focus-visible:ring-ring/50 disabled:opacity-60',
        STYLE[provider]
      )}
    >
      {provider === 'kakao' ? <KakaoSymbol /> : <GoogleSymbol />}
      {pending ? '이동하는 중…' : LABEL[provider]}
    </button>
  )
}
