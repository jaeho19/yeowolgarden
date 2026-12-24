'use client'

/**
 * 신청 취소. 한 번 더 물어본 뒤 POST /api/my/application/cancel 을 부른다.
 * 입금 대기일 때만 보인다.
 */
import { useState } from 'react'
import { useRouter } from 'next/navigation'

import { Button } from '@/components/ui/button'

const FALLBACK = '취소하지 못했습니다. 잠시 후 다시 시도해 주세요.'

export function CancelApplication({ plotNumber }: { plotNumber: number }) {
  const router = useRouter()
  const [confirming, setConfirming] = useState(false)
  const [pending, setPending] = useState(false)
  const [error, setError] = useState<string | null>(null)

  async function cancel() {
    if (pending) return
    setPending(true)
    setError(null)
    try {
      const res = await fetch('/api/my/application/cancel', { method: 'POST' })
      if (!res.ok) {
        const body = (await res.json().catch(() => null)) as {
          error?: { message?: string }
        } | null
        setError(body?.error?.message ?? FALLBACK)
        setPending(false)
        return
      }
      // 화면을 다시 받으면 '취소' 상태가 나온다
      router.refresh()
    } catch {
      setError(FALLBACK)
      setPending(false)
    }
  }

  if (!confirming) {
    return (
      <Button
        type="button"
        variant="outline"
        onClick={() => setConfirming(true)}
        className="h-11 px-4 text-base"
      >
        신청 취소
      </Button>
    )
  }

  return (
    <div
      role="group"
      aria-label="신청 취소 확인"
      className="w-full rounded-md border border-border p-5"
    >
      <p className="text-base leading-relaxed text-foreground">
        {plotNumber}번 구획 신청을 취소할까요? 취소하면 자리가 바로 풀려 다른
        분이 신청할 수 있습니다.
      </p>
      <p className="mt-2 text-sm leading-relaxed text-muted-foreground">
        신청을 취소하거나 입금 기한을 넘긴 것이 두 번이 되면 온라인으로 다시
        신청할 수 없습니다.
      </p>
      {error && (
        <p role="alert" className="mt-3 text-base text-destructive">
          {error}
        </p>
      )}
      <div className="mt-4 flex flex-wrap gap-3">
        <Button
          type="button"
          variant="destructive"
          disabled={pending}
          onClick={cancel}
          className="h-11 px-4 text-base"
        >
          {pending ? '취소하는 중…' : '취소합니다'}
        </Button>
        <Button
          type="button"
          variant="outline"
          disabled={pending}
          onClick={() => setConfirming(false)}
          className="h-11 px-4 text-base"
        >
          그대로 둡니다
        </Button>
      </div>
    </div>
  )
}
