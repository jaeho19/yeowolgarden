'use client'

/**
 * 전화 요청 하나: 요청 내용, '이 질문의 답'과 '다음에도 쓰기', 결과 표시.
 * 답은 그날 요청문에 들어가 피클이 그대로 안내한다. '다음에도 쓰기'를 고르면 이후 요청문에도 계속 들어간다.
 */
import { useState } from 'react'
import { useRouter } from 'next/navigation'

import { patchJson } from '@/components/admin/post'
import { Button } from '@/components/ui/button'
import { Textarea } from '@/components/ui/textarea'
import type { CallbackView } from '@/lib/callbacks'
import { formatDateTimeKo } from '@/lib/deadline'
import { formatPhone } from '@/lib/schemas/application'
import {
  ANSWER_MAX,
  CALLBACK_CATEGORY_LABEL,
  CALLBACK_STATUS_LABEL,
  CALLBACK_TIME_LABEL,
  type CallbackStatus,
} from '@/lib/schemas/callback'

const RESULTS: { status: CallbackStatus; label: string }[] = [
  { status: 'DONE', label: '완료' },
  { status: 'NO_ANSWER', label: '부재' },
  { status: 'NEEDS_OPERATOR', label: '직접 회신 필요' },
]

const ACTION = 'h-11 px-4 text-base'
const BADGE = 'rounded-full border px-2.5 py-0.5 text-sm'

export function CallbackCard({ item }: { item: CallbackView }) {
  const router = useRouter()
  const [answer, setAnswer] = useState(item.adminAnswer ?? '')
  const [reuse, setReuse] = useState(item.reuseAnswer)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [saved, setSaved] = useState(false)

  const answerId = `answer-${item.id}`
  const reuseId = `reuse-${item.id}`

  async function save(body: Record<string, unknown>): Promise<boolean> {
    setBusy(true)
    setError(null)
    setSaved(false)
    const res = await patchJson(`/api/admin/callback-requests/${item.id}`, body)
    setBusy(false)
    if (!res.ok) {
      setError(res.message)
      return false
    }
    router.refresh()
    return true
  }

  async function saveAnswer() {
    const trimmed = answer.trim()
    if (await save({ adminAnswer: trimmed, reuseAnswer: trimmed !== '' && reuse })) {
      setSaved(true)
    }
  }

  return (
    <li className="rounded-md border border-border bg-card p-4 sm:p-5">
      <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
        <p className="text-lg font-semibold text-foreground">
          {item.name || '이름 모름'}
          <a
            href={`tel:${item.phone}`}
            className="ml-3 tabular-nums text-brand-700 underline underline-offset-4"
          >
            {formatPhone(item.phone)}
          </a>
        </p>
        <p className="text-sm text-muted-foreground">
          {`${formatDateTimeKo(new Date(item.createdAt))} 요청`}
        </p>
      </div>

      <div className="mt-2 flex flex-wrap gap-2">
        <span
          className={
            item.category === 'OTHER'
              ? `${BADGE} border-amber-500 bg-amber-50 font-semibold text-amber-900`
              : `${BADGE} border-border text-foreground`
          }
        >
          {CALLBACK_CATEGORY_LABEL[item.category]}
        </span>
        <span className={`${BADGE} border-border text-foreground`}>
          {CALLBACK_TIME_LABEL[item.preferredTime]}
        </span>
        <span className={`${BADGE} border-brand-700 text-brand-700`}>
          {CALLBACK_STATUS_LABEL[item.status]}
        </span>
        {item.source === 'ADMIN' && (
          <span className={`${BADGE} border-border text-muted-foreground`}>직접 등록</span>
        )}
        {item.attemptCount > 0 && (
          <span className={`${BADGE} border-border text-muted-foreground`}>
            {`발신 ${item.attemptCount}회`}
            {item.lastCalledAt !== null &&
              ` · 마지막 ${formatDateTimeKo(new Date(item.lastCalledAt))}`}
          </span>
        )}
      </div>

      <p className="mt-3 whitespace-pre-wrap text-base leading-relaxed text-foreground">
        {item.question || '(문의 내용 없음)'}
      </p>

      <div className="mt-4">
        <label htmlFor={answerId} className="block text-base font-medium text-foreground">
          이 질문의 답
        </label>
        <p className="mt-1 text-sm text-muted-foreground">
          가이드라인으로 답할 수 있으면 비워 둡니다. 적은 답은 요청문에 들어가 피클이 그대로
          안내합니다.
        </p>
        <Textarea
          id={answerId}
          rows={2}
          maxLength={ANSWER_MAX}
          value={answer}
          onChange={(event) => {
            setAnswer(event.target.value)
            setSaved(false)
          }}
          className="mt-2 min-h-20 text-base md:text-base"
        />
        <div className="mt-2 flex flex-wrap items-center gap-4">
          <label htmlFor={reuseId} className="flex items-center gap-2 text-base text-foreground">
            <input
              id={reuseId}
              type="checkbox"
              checked={reuse}
              disabled={answer.trim() === ''}
              onChange={(event) => {
                setReuse(event.target.checked)
                setSaved(false)
              }}
              className="size-5 accent-[var(--primary)]"
            />
            다음에도 쓰기
          </label>
          <Button
            type="button"
            variant="outline"
            disabled={busy}
            onClick={() => void saveAnswer()}
            className={ACTION}
          >
            답 저장
          </Button>
          {saved && (
            <span role="status" className="text-base text-brand-700">
              저장했습니다
            </span>
          )}
        </div>
      </div>

      <div className="mt-4 flex flex-wrap gap-3 border-t border-border pt-4">
        {RESULTS.map((result) => (
          <Button
            key={result.status}
            type="button"
            variant={result.status === 'DONE' ? 'default' : 'outline'}
            disabled={busy || item.status === result.status}
            onClick={() => void save({ status: result.status })}
            className={ACTION}
          >
            {result.label}
          </Button>
        ))}
        {item.status !== 'NEW' && (
          <Button
            type="button"
            variant="ghost"
            disabled={busy}
            onClick={() => void save({ status: 'NEW' })}
            className={ACTION}
          >
            처리 전으로
          </Button>
        )}
      </div>

      {error && (
        <p role="alert" className="mt-3 text-base text-destructive">
          {error}
        </p>
      )}
    </li>
  )
}
