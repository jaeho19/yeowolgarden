'use client'

/**
 * 전화 상담 요청 폼. 이름, 휴대폰 번호, 통화하기 좋은 시간, 문의 종류, 궁금한 내용, 동의.
 * 검증은 서버와 같은 스키마(callbackRequestSchema)로 먼저 하고 POST /api/callback-requests 를 부른다.
 * 사람에게 보이지 않는 칸(website)은 자동 입력 프로그램을 거르는 데 쓴다.
 *
 * 참고: docs/02-design/features/site-renewal-2027.design.md 8.1
 */
import { useState, type FormEvent, type ReactNode } from 'react'

import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Textarea } from '@/components/ui/textarea'
import { fieldErrors, remainingErrors } from '@/lib/schemas/application'
import {
  CALLBACK_CATEGORY,
  CALLBACK_CATEGORY_LABEL,
  CALLBACK_TIME,
  CALLBACK_TIME_LABEL,
  QUESTION_MAX,
  callbackRequestSchema,
  type CallbackCategory,
  type CallbackTime,
} from '@/lib/schemas/callback'

type Field = 'name' | 'phone' | 'preferredTime' | 'category' | 'question' | 'consent'
type Fields = Partial<Record<Field, string>>

const FALLBACK = '처리하지 못했습니다. 잠시 후 다시 시도해 주세요.'
const OFFLINE = '연결이 고르지 않습니다. 잠시 후 다시 눌러 주세요.'
const OPTION =
  'flex min-h-12 cursor-pointer items-center gap-3 rounded-md border border-border px-4 py-2 text-base text-foreground has-[:checked]:border-brand-700 has-[:checked]:bg-secondary'

export function CallbackForm() {
  const [name, setName] = useState('')
  const [phone, setPhone] = useState('')
  const [preferredTime, setPreferredTime] = useState<CallbackTime | ''>('')
  const [category, setCategory] = useState<CallbackCategory | ''>('')
  const [question, setQuestion] = useState('')
  const [consent, setConsent] = useState(false)
  const [website, setWebsite] = useState('')
  const [fields, setFields] = useState<Fields>({})
  const [error, setError] = useState<string | null>(null)
  const [pending, setPending] = useState(false)
  const [sent, setSent] = useState(false)

  const input = { name, phone, preferredTime, category, question, consent, website }

  /** 빨간 안내가 있는 칸을 바르게 고치면 다시 누르지 않아도 그 안내를 지운다 */
  function recheck(change: Partial<typeof input>) {
    const parsed = callbackRequestSchema.safeParse({ ...input, ...change })
    setFields(remainingErrors(fields, parsed.error?.issues))
  }

  async function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (pending) return
    setError(null)

    const parsed = callbackRequestSchema.safeParse(input)
    if (!parsed.success) {
      setFields(fieldErrors(parsed.error.issues))
      return
    }
    setFields({})
    setPending(true)

    try {
      const res = await fetch('/api/callback-requests', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(input),
      })
      if (res.ok) {
        setSent(true)
        return
      }
      const body = (await res.json().catch(() => null)) as {
        error?: { message?: string; fields?: Fields }
      } | null
      if (body?.error?.fields) setFields(body.error.fields)
      setError(body?.error?.message ?? FALLBACK)
    } catch {
      setError(OFFLINE)
    } finally {
      setPending(false)
    }
  }

  if (sent) {
    return (
      <div role="status" className="rounded-md border border-brand-700/40 bg-secondary p-6">
        <p className="text-lg font-semibold text-foreground">요청을 받았습니다.</p>
        <p className="mt-2 text-base leading-relaxed text-foreground">
          하루 이틀 안에, 오전 9시부터 오후 6시 사이에 02로 시작하는 번호로 여월농장 AI
          비서가 전화드립니다. 같은 번호로 남기신 요청이 있으면 한 번에 안내해 드립니다.
        </p>
        <p className="mt-2 text-base font-semibold leading-relaxed text-foreground">
          여월농장은 전화로 계좌번호를 알려 드리거나 입금을 요청하지 않습니다.
        </p>
      </div>
    )
  }

  return (
    <form onSubmit={onSubmit} noValidate className="space-y-7">
      <div>
        <label htmlFor="callback-name" className="mb-2 block text-base font-medium text-foreground">
          이름
        </label>
        <Input
          id="callback-name"
          name="name"
          type="text"
          autoComplete="name"
          enterKeyHint="next"
          value={name}
          onChange={(event) => {
            setName(event.target.value)
            recheck({ name: event.target.value })
          }}
          aria-invalid={Boolean(fields.name)}
          className="h-14 text-lg md:text-lg"
        />
        <FieldError message={fields.name} />
      </div>

      <div>
        <label htmlFor="callback-phone" className="mb-2 block text-base font-medium text-foreground">
          휴대폰 번호
        </label>
        <Input
          id="callback-phone"
          name="phone"
          type="tel"
          inputMode="numeric"
          autoComplete="tel"
          enterKeyHint="next"
          placeholder="예) 010-1234-5678"
          value={phone}
          onChange={(event) => {
            setPhone(event.target.value)
            recheck({ phone: event.target.value })
          }}
          aria-invalid={Boolean(fields.phone)}
          className="h-14 text-lg md:text-lg"
        />
        <FieldError message={fields.phone} />
      </div>

      <Choices legend="통화하기 좋은 시간" error={fields.preferredTime}>
        {CALLBACK_TIME.map((value) => (
          <label key={value} className={OPTION}>
            <input
              type="radio"
              name="preferredTime"
              value={value}
              checked={preferredTime === value}
              onChange={() => {
                setPreferredTime(value)
                recheck({ preferredTime: value })
              }}
              className="size-5 shrink-0 accent-[var(--primary)]"
            />
            {CALLBACK_TIME_LABEL[value]}
          </label>
        ))}
      </Choices>

      <Choices legend="문의 종류" error={fields.category}>
        {CALLBACK_CATEGORY.map((value) => (
          <label key={value} className={OPTION}>
            <input
              type="radio"
              name="category"
              value={value}
              checked={category === value}
              onChange={() => {
                setCategory(value)
                recheck({ category: value })
              }}
              className="size-5 shrink-0 accent-[var(--primary)]"
            />
            {CALLBACK_CATEGORY_LABEL[value]}
          </label>
        ))}
      </Choices>

      <div>
        <label
          htmlFor="callback-question"
          className="mb-2 block text-base font-medium text-foreground"
        >
          궁금한 내용
        </label>
        <Textarea
          id="callback-question"
          name="question"
          rows={4}
          maxLength={QUESTION_MAX}
          value={question}
          onChange={(event) => {
            setQuestion(event.target.value)
            recheck({ question: event.target.value })
          }}
          aria-invalid={Boolean(fields.question)}
          aria-describedby="callback-question-help"
          className="min-h-28 text-lg md:text-lg"
        />
        <p id="callback-question-help" className="mt-2 text-sm text-muted-foreground">
          {`'기타'를 고르셨으면 꼭 적어 주세요. ${question.length}/${QUESTION_MAX}자`}
        </p>
        <FieldError message={fields.question} />
      </div>

      {/* 사람에게는 보이지 않는 칸. 자동 입력 프로그램만 채운다 */}
      <div aria-hidden="true" className="absolute -left-[10000px] h-px w-px overflow-hidden">
        <label htmlFor="callback-website">이 칸은 비워 두세요</label>
        <input
          id="callback-website"
          name="website"
          type="text"
          tabIndex={-1}
          autoComplete="off"
          value={website}
          onChange={(event) => setWebsite(event.target.value)}
        />
      </div>

      <div className="border-t border-border pt-6">
        <label htmlFor="callback-consent" className="flex items-start gap-3 text-base text-foreground">
          <input
            id="callback-consent"
            type="checkbox"
            checked={consent}
            onChange={(event) => {
              setConsent(event.target.checked)
              recheck({ consent: event.target.checked })
            }}
            aria-invalid={Boolean(fields.consent)}
            className="mt-0.5 size-6 shrink-0 accent-[var(--primary)]"
          />
          <span>여월농장 AI 비서가 02로 시작하는 번호로 전화드리는 것에 동의합니다.</span>
        </label>
        {fields.consent && (
          <p role="alert" className="mt-1 ml-9 text-base text-destructive">
            {fields.consent}
          </p>
        )}
        <p className="mt-3 text-sm leading-relaxed text-muted-foreground">
          이름과 번호는 전화 상담 회신에만 씁니다.
        </p>
      </div>

      {error && (
        <p
          role="alert"
          className="rounded-md border border-destructive/40 bg-destructive/10 p-4 text-base text-destructive"
        >
          {error}
        </p>
      )}

      <Button type="submit" disabled={pending} className="h-14 w-full text-lg">
        {pending ? '보내는 중…' : '상담 요청 남기기'}
      </Button>
    </form>
  )
}

function FieldError({ message }: { message?: string }) {
  if (!message) return null
  return (
    <p role="alert" className="mt-2 text-base text-destructive">
      {message}
    </p>
  )
}

function Choices({
  legend,
  error,
  children,
}: {
  legend: string
  error?: string
  children: ReactNode
}) {
  return (
    <fieldset aria-invalid={Boolean(error)}>
      <legend className="mb-2 text-base font-medium text-foreground">{legend}</legend>
      <div className="grid gap-2 sm:grid-cols-2">{children}</div>
      <FieldError message={error} />
    </fieldset>
  )
}
