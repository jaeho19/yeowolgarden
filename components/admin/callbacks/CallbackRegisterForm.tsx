'use client'

/**
 * 요청 직접 등록: 운영자가 받은 전화나 현장에서 번호를 받아 넣는다.
 * 이름과 문의 내용은 비워도 된다. "AI 비서가 다시 전화드린다"고 알린 뒤에 등록한다.
 */
import { useState, type FormEvent } from 'react'
import { useRouter } from 'next/navigation'

import { postJson } from '@/components/admin/post'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Textarea } from '@/components/ui/textarea'
import { fieldErrors } from '@/lib/schemas/application'
import {
  CALLBACK_CATEGORY,
  CALLBACK_CATEGORY_LABEL,
  CALLBACK_TIME,
  CALLBACK_TIME_LABEL,
  QUESTION_MAX,
  adminCallbackSchema,
  type CallbackCategory,
  type CallbackTime,
} from '@/lib/schemas/callback'

type Fields = Partial<Record<'name' | 'phone' | 'category' | 'question' | 'consent', string>>

const FIELD = 'mt-2 h-12 w-full text-base md:text-base'
const SELECT =
  'mt-2 block h-12 w-full rounded-md border border-border bg-background px-3 text-base text-foreground'

export function CallbackRegisterForm() {
  const router = useRouter()
  const [name, setName] = useState('')
  const [phone, setPhone] = useState('')
  const [category, setCategory] = useState<CallbackCategory | ''>('')
  const [preferredTime, setPreferredTime] = useState<CallbackTime>('ANY')
  const [question, setQuestion] = useState('')
  const [consent, setConsent] = useState(false)
  const [fields, setFields] = useState<Fields>({})
  const [error, setError] = useState<string | null>(null)
  const [done, setDone] = useState<string | null>(null)
  const [pending, setPending] = useState(false)

  async function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (pending) return
    setError(null)
    setDone(null)

    const input = { name, phone, category, preferredTime, question, consent }
    const parsed = adminCallbackSchema.safeParse(input)
    if (!parsed.success) {
      setFields(fieldErrors(parsed.error.issues))
      return
    }
    setFields({})
    setPending(true)
    const res = await postJson<{ id: string; appended: boolean }>(
      '/api/admin/callback-requests',
      input
    )
    setPending(false)
    if (!res.ok) {
      setError(res.message)
      return
    }
    setDone(
      res.data.appended
        ? '같은 번호의 처리 전 요청이 있어 거기에 덧붙였습니다.'
        : '등록했습니다. 오늘 요청문에 들어갑니다.'
    )
    setName('')
    setPhone('')
    setCategory('')
    setPreferredTime('ANY')
    setQuestion('')
    setConsent(false)
    router.refresh()
  }

  return (
    <form
      onSubmit={onSubmit}
      noValidate
      className="space-y-5 rounded-md border border-border bg-card p-4 sm:p-5"
    >
      <div className="grid gap-5 sm:grid-cols-2">
        <label className="block text-base font-medium text-foreground">
          전화번호
          <Input
            type="tel"
            inputMode="numeric"
            placeholder="010-1234-5678"
            value={phone}
            onChange={(event) => setPhone(event.target.value)}
            aria-invalid={Boolean(fields.phone)}
            className={FIELD}
          />
          {fields.phone && <FieldError message={fields.phone} />}
        </label>
        <label className="block text-base font-medium text-foreground">
          이름 (모르면 비워 둡니다)
          <Input
            type="text"
            value={name}
            onChange={(event) => setName(event.target.value)}
            aria-invalid={Boolean(fields.name)}
            className={FIELD}
          />
          {fields.name && <FieldError message={fields.name} />}
        </label>
        <label className="block text-base font-medium text-foreground">
          문의 종류
          <select
            value={category}
            onChange={(event) => setCategory(event.target.value as CallbackCategory | '')}
            aria-invalid={Boolean(fields.category)}
            className={SELECT}
          >
            <option value="">고르기</option>
            {CALLBACK_CATEGORY.map((value) => (
              <option key={value} value={value}>
                {CALLBACK_CATEGORY_LABEL[value]}
              </option>
            ))}
          </select>
          {fields.category && <FieldError message={fields.category} />}
        </label>
        <label className="block text-base font-medium text-foreground">
          통화하기 좋은 시간
          <select
            value={preferredTime}
            onChange={(event) => setPreferredTime(event.target.value as CallbackTime)}
            className={SELECT}
          >
            {CALLBACK_TIME.map((value) => (
              <option key={value} value={value}>
                {CALLBACK_TIME_LABEL[value]}
              </option>
            ))}
          </select>
        </label>
      </div>

      <label className="block text-base font-medium text-foreground">
        궁금한 내용 (비워도 됩니다)
        <Textarea
          rows={3}
          maxLength={QUESTION_MAX}
          value={question}
          onChange={(event) => setQuestion(event.target.value)}
          className="mt-2 min-h-20 text-base md:text-base"
        />
      </label>

      <div>
        <label className="flex items-start gap-3 text-base text-foreground">
          <input
            type="checkbox"
            checked={consent}
            onChange={(event) => setConsent(event.target.checked)}
            aria-invalid={Boolean(fields.consent)}
            className="mt-0.5 size-6 shrink-0 accent-[var(--primary)]"
          />
          <span>
            &ldquo;여월농장 AI 비서가 02로 시작하는 번호로 다시 전화드리겠습니다&rdquo;라고
            알렸습니다
          </span>
        </label>
        {fields.consent && <FieldError message={fields.consent} />}
      </div>

      {error && <FieldError message={error} />}
      {done && (
        <p role="status" className="text-base text-brand-700">
          {done}
        </p>
      )}

      <Button type="submit" disabled={pending} className="h-12 px-6 text-base">
        {pending ? '등록하는 중…' : '등록하기'}
      </Button>
    </form>
  )
}

function FieldError({ message }: { message: string }) {
  return (
    <span role="alert" className="mt-1 block text-base font-normal text-destructive">
      {message}
    </span>
  )
}
