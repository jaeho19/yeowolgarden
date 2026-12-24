'use client'

/**
 * 신청 폼. 이름, 휴대폰 번호, 동의 두 개.
 * 검증은 서버와 같은 스키마(applyInputSchema)로 먼저 하고 POST /api/applications 를 부른다.
 *
 * 고른 자리가 방금 나갔으면(PLOT_TAKEN) 가까운 빈 구획을 버튼으로 보여 준다.
 * 누르면 적어 둔 이름과 번호로 그 구획을 바로 신청한다.
 *
 * 참고: docs/02-design/features/site-renewal-2027.design.md 6.1, 6.2
 */
import { useState, type FormEvent, type ReactNode } from 'react'
import Link from 'next/link'
import { useRouter } from 'next/navigation'

import { LinkButton } from '@/components/public/LinkButton'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { applyInputSchema, fieldErrors, remainingErrors } from '@/lib/schemas/application'

type Fields = Partial<Record<'name' | 'phone' | 'termsAgreed' | 'privacyAgreed', string>>

interface ApiError {
  code?: string
  message?: string
  fields?: Fields
  nearby?: unknown
}

const FALLBACK = '처리하지 못했습니다. 잠시 후 다시 시도해 주세요.'
const OFFLINE = '연결이 고르지 않습니다. 잠시 후 다시 눌러 주세요.'

export function ApplyForm({ plotNumber }: { plotNumber: number }) {
  const router = useRouter()
  const [name, setName] = useState('')
  const [phone, setPhone] = useState('')
  const [terms, setTerms] = useState(false)
  const [privacy, setPrivacy] = useState(false)
  const [fields, setFields] = useState<Fields>({})
  const [error, setError] = useState<string | null>(null)
  /** 방금 다른 사람이 가져간 구획과 그 주변의 빈 구획 */
  const [taken, setTaken] = useState<{ plot: number; nearby: number[] } | null>(
    null
  )
  const [pending, setPending] = useState(false)

  const written = { name, phone, termsAgreed: terms, privacyAgreed: privacy }

  async function submit(target: number) {
    if (pending) return
    setError(null)

    const input = { plotNumber: target, ...written }
    const parsed = applyInputSchema.safeParse(input)
    if (!parsed.success) {
      setFields(fieldErrors(parsed.error.issues))
      return
    }
    setFields({})
    setPending(true)

    try {
      const res = await fetch('/api/applications', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(input),
      })
      if (res.ok) {
        // 이동이 끝날 때까지 버튼을 잠근 채로 둔다
        router.replace('/my')
        router.refresh()
        return
      }

      const body = (await res.json().catch(() => null)) as {
        error?: ApiError
      } | null
      const failure = body?.error ?? {}

      if (failure.code === 'UNAUTHORIZED') {
        router.push(`/login?next=${encodeURIComponent(`/apply/${plotNumber}`)}`)
        return
      }
      if (failure.code === 'ALREADY_APPLIED') {
        router.replace('/my')
        return
      }
      if (failure.code === 'PLOT_TAKEN') {
        const nearby = Array.isArray(failure.nearby)
          ? failure.nearby.filter((n): n is number => typeof n === 'number')
          : []
        setTaken({ plot: target, nearby })
      } else {
        if (failure.fields) setFields(failure.fields)
        setError(failure.message ?? FALLBACK)
      }
      setPending(false)
    } catch {
      setError(OFFLINE)
      setPending(false)
    }
  }

  /** 빨간 안내가 있는 칸을 바르게 고치면 다시 누르지 않아도 그 안내를 지운다 */
  function recheck(change: Partial<typeof written>) {
    const parsed = applyInputSchema.safeParse({ plotNumber, ...written, ...change })
    setFields(remainingErrors(fields, parsed.error?.issues))
  }

  function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    void submit(plotNumber)
  }

  return (
    <form onSubmit={onSubmit} noValidate className="space-y-7">
      <div>
        <label
          htmlFor="apply-name"
          className="mb-2 block text-base font-medium text-foreground"
        >
          이름
        </label>
        <Input
          id="apply-name"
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
          aria-describedby="apply-name-help"
          className="h-14 text-lg md:text-lg"
        />
        <p id="apply-name-help" className="mt-2 text-sm text-muted-foreground">
          텃밭을 실제로 가꾸실 분의 이름을 적어 주세요.
        </p>
        <FieldError message={fields.name} />
      </div>

      <div>
        <label
          htmlFor="apply-phone"
          className="mb-2 block text-base font-medium text-foreground"
        >
          휴대폰 번호
        </label>
        <Input
          id="apply-phone"
          name="phone"
          type="tel"
          inputMode="numeric"
          autoComplete="tel"
          enterKeyHint="done"
          placeholder="예) 010-1234-5678"
          value={phone}
          onChange={(event) => {
            setPhone(event.target.value)
            recheck({ phone: event.target.value })
          }}
          aria-invalid={Boolean(fields.phone)}
          aria-describedby="apply-phone-help"
          className="h-14 text-lg md:text-lg"
        />
        <p id="apply-phone-help" className="mt-2 text-sm text-muted-foreground">
          실제로 가꾸실 분의 번호를 적어 주세요. 가족이 대신 신청하실 때도 같습니다.
        </p>
        <FieldError message={fields.phone} />
      </div>

      <fieldset className="space-y-4 border-t border-border pt-6">
        <legend className="sr-only">동의</legend>
        <Agreement
          id="apply-terms"
          checked={terms}
          onChange={(checked) => {
            setTerms(checked)
            recheck({ termsAgreed: checked })
          }}
          href="/terms"
          linkLabel="이용약관 보기"
          error={fields.termsAgreed}
        >
          이용약관에 동의합니다
        </Agreement>
        <Agreement
          id="apply-privacy"
          checked={privacy}
          onChange={(checked) => {
            setPrivacy(checked)
            recheck({ privacyAgreed: checked })
          }}
          href="/privacy"
          linkLabel="개인정보 처리방침 보기"
          error={fields.privacyAgreed}
        >
          개인정보 수집·이용에 동의합니다
        </Agreement>
        <p className="text-sm leading-relaxed text-muted-foreground">
          이름과 휴대폰 번호는 참여 신청 확인과 입금 확인에 씁니다. 시즌이 끝나고 1년
          뒤에 지웁니다.
        </p>
      </fieldset>

      {error && (
        <p
          role="alert"
          className="rounded-md border border-destructive/40 bg-destructive/10 p-4 text-base text-destructive"
        >
          {error}
        </p>
      )}

      {taken ? (
        <div
          role="alert"
          className="rounded-md border border-border bg-secondary p-5"
        >
          <p className="text-lg font-medium text-foreground">
            {taken.plot}번 구획은 방금 다른 분이 먼저 신청했습니다.
          </p>
          {taken.nearby.length > 0 ? (
            <>
              <p className="mt-2 text-base leading-relaxed text-muted-foreground">
                가까운 빈 구획입니다. 누르면 적으신 이름과 번호로 바로
                신청합니다.
              </p>
              <div className="mt-4 flex flex-wrap gap-3">
                {taken.nearby.map((n) => (
                  <Button
                    key={n}
                    type="button"
                    disabled={pending}
                    onClick={() => void submit(n)}
                    className="h-12 px-5 text-lg"
                  >
                    {n}번 구획으로 신청
                  </Button>
                ))}
              </div>
            </>
          ) : (
            <p className="mt-2 text-base text-muted-foreground">
              지금은 남은 구획이 없습니다.
            </p>
          )}
          <LinkButton
            href={
              taken.nearby.length > 0
                ? `/apply?near=${taken.nearby.join(',')}&plot=${taken.nearby[0]}`
                : '/apply'
            }
            variant="outline"
            className="mt-4 h-11 px-4 text-base"
          >
            지도에서 다시 고르기
          </LinkButton>
        </div>
      ) : (
        <Button
          type="submit"
          disabled={pending}
          className="h-14 w-full text-lg"
        >
          {pending ? '신청하는 중…' : '신청하기'}
        </Button>
      )}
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

function Agreement({
  id,
  checked,
  onChange,
  href,
  linkLabel,
  error,
  children,
}: {
  id: string
  checked: boolean
  onChange: (checked: boolean) => void
  href: string
  linkLabel: string
  error?: string
  children: ReactNode
}) {
  return (
    <div>
      <label
        htmlFor={id}
        className="flex min-h-11 items-center gap-3 py-1 text-base text-foreground"
      >
        <input
          id={id}
          type="checkbox"
          checked={checked}
          onChange={(event) => onChange(event.target.checked)}
          aria-invalid={Boolean(error)}
          className="size-6 shrink-0 accent-[var(--primary)]"
        />
        <span>{children}</span>
      </label>
      <Link
        href={href}
        target="_blank"
        className="ml-9 inline-flex min-h-11 items-center text-sm text-brand-700 underline underline-offset-4"
      >
        {linkLabel}
      </Link>
      {error && (
        <p role="alert" className="mt-1 ml-9 text-base text-destructive">
          {error}
        </p>
      )}
    </div>
  )
}
