'use client'

/**
 * "다른 이름으로 입금했어요". 통장에 찍힌 실제 입금자명을 적는다.
 * 다음 입금 확인 때 그 이름으로도 찾는다. 입금 대기일 때만 보인다.
 */
import { useState, type FormEvent } from 'react'
import { useRouter } from 'next/navigation'

import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { altDepositorSchema } from '@/lib/schemas/application'

const FALLBACK = '저장하지 못했습니다. 잠시 후 다시 시도해 주세요.'

export function AltDepositorForm({ current }: { current: string | null }) {
  const router = useRouter()
  const [open, setOpen] = useState(false)
  const [value, setValue] = useState(current ?? '')
  const [pending, setPending] = useState(false)
  const [error, setError] = useState<string | null>(null)

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (pending) return

    const parsed = altDepositorSchema.safeParse({ altDepositorName: value })
    if (!parsed.success) {
      setError(parsed.error.issues[0]?.message ?? FALLBACK)
      return
    }
    setPending(true)
    setError(null)
    try {
      const res = await fetch('/api/my/application/depositor', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ altDepositorName: value }),
      })
      if (!res.ok) {
        const body = (await res.json().catch(() => null)) as {
          error?: { message?: string }
        } | null
        setError(body?.error?.message ?? FALLBACK)
        setPending(false)
        return
      }
      setOpen(false)
      setPending(false)
      router.refresh()
    } catch {
      setError(FALLBACK)
      setPending(false)
    }
  }

  if (!open) {
    return (
      <div className="flex flex-wrap items-center gap-3">
        {current && (
          <p className="text-base text-foreground">
            실제 입금자명: <strong className="font-semibold">{current}</strong>
          </p>
        )}
        <Button
          type="button"
          variant="outline"
          onClick={() => setOpen(true)}
          className="h-11 px-4 text-base"
        >
          {current ? '입금자명 바꾸기' : '다른 이름으로 입금했어요'}
        </Button>
      </div>
    )
  }

  return (
    <form onSubmit={save} noValidate className="rounded-md border border-border p-5">
      <label
        htmlFor="alt-depositor"
        className="block text-base font-medium text-foreground"
      >
        통장에 찍힌 입금자명
      </label>
      <p className="mt-1 text-sm leading-relaxed text-muted-foreground">
        가족 이름처럼 다른 이름으로 보냈다면 그 이름을 적어 주세요. 다음 입금
        확인 때 그 이름으로도 찾습니다. 비워 두고 저장하면 지워집니다.
      </p>
      <Input
        id="alt-depositor"
        name="altDepositorName"
        type="text"
        autoComplete="off"
        maxLength={20}
        value={value}
        onChange={(event) => setValue(event.target.value)}
        aria-invalid={Boolean(error)}
        className="mt-3 h-12 text-lg md:text-lg"
      />
      {error && (
        <p role="alert" className="mt-2 text-base text-destructive">
          {error}
        </p>
      )}
      <div className="mt-4 flex flex-wrap gap-3">
        <Button type="submit" disabled={pending} className="h-11 px-4 text-base">
          {pending ? '저장하는 중…' : '저장'}
        </Button>
        <Button
          type="button"
          variant="outline"
          disabled={pending}
          onClick={() => setOpen(false)}
          className="h-11 px-4 text-base"
        >
          닫기
        </Button>
      </div>
    </form>
  )
}
