'use client'

/**
 * '다음에도 쓰기'로 고른 문답. 매일 요청문의 '운영자가 더한 문답'에 들어간다.
 * 가이드라인에 옮겨 적었거나 더 맞지 않으면 요청문에서 뺀다.
 */
import { useState } from 'react'
import { useRouter } from 'next/navigation'

import { patchJson } from '@/components/admin/post'
import { Button } from '@/components/ui/button'
import type { ReusedAnswerView } from '@/lib/callbacks'

export function ReusedAnswerList({ items }: { items: ReusedAnswerView[] }) {
  const router = useRouter()
  const [busy, setBusy] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)

  async function remove(id: string) {
    setBusy(id)
    setError(null)
    const res = await patchJson(`/api/admin/callback-requests/${id}`, { reuseAnswer: false })
    setBusy(null)
    if (!res.ok) {
      setError(res.message)
      return
    }
    router.refresh()
  }

  if (items.length === 0) {
    return <p className="text-base text-muted-foreground">다음에도 쓰는 문답이 없습니다.</p>
  }

  return (
    <>
      <ul className="space-y-3">
        {items.map((item) => (
          <li
            key={item.id}
            className="flex flex-wrap items-start justify-between gap-3 rounded-md border border-border bg-card p-4"
          >
            <div className="min-w-0 flex-1 text-base leading-relaxed text-foreground">
              <p>
                <span className="font-semibold">질문 </span>
                {item.question || '(문의 내용 없음)'}
              </p>
              <p className="mt-1">
                <span className="font-semibold">답 </span>
                {item.answer}
              </p>
            </div>
            <Button
              type="button"
              variant="outline"
              disabled={busy !== null}
              onClick={() => void remove(item.id)}
              className="h-11 px-4 text-base"
            >
              요청문에서 빼기
            </Button>
          </li>
        ))}
      </ul>
      {error && (
        <p role="alert" className="mt-3 text-base text-destructive">
          {error}
        </p>
      )}
    </>
  )
}
