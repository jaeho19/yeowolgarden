'use client'

/**
 * 접수 스위치. 신청은 스위치가 켜져 있고 접수 시작 시각이 지나야 받는다.
 * 누르기 전에 한 번 더 묻는다.
 */
import { useState } from 'react'
import { useRouter } from 'next/navigation'

import { postJson } from '@/components/admin/post'
import { Button } from '@/components/ui/button'

interface Props {
  initialOpen: boolean
  /** 화면에 보여 줄 지금 상태 설명 (예: '접수 중입니다.') */
  statusLine: string
}

const ACTION = 'h-11 px-4 text-base'

export function RecruitmentToggle({ initialOpen, statusLine }: Props) {
  const router = useRouter()
  const [open, setOpen] = useState(initialOpen)
  const [asking, setAsking] = useState(false)
  const [pending, setPending] = useState(false)
  const [error, setError] = useState<string | null>(null)

  async function toggle() {
    if (pending) return
    const next = !open
    setPending(true)
    setError(null)
    const res = await postJson<{ open: boolean }>('/api/admin/settings/recruitment', {
      open: next,
    })
    setPending(false)
    if (!res.ok) {
      setError(res.message)
      return
    }
    setOpen(res.data.open)
    setAsking(false)
    router.refresh()
  }

  return (
    <section className="rounded-md border border-border bg-card p-4 sm:p-6">
      <h2 className="text-lg font-semibold text-foreground">접수 스위치</h2>
      <p className="mt-2 inline-flex items-center gap-2 text-xl font-bold text-foreground">
        <span
          aria-hidden
          className={open ? 'size-3 rounded-full bg-brand-500' : 'size-3 rounded-full bg-destructive'}
        />
        {open ? '켜짐' : '꺼짐'}
      </p>
      <p className="mt-1 text-base text-foreground">{statusLine}</p>
      <p className="mt-1 text-sm text-muted-foreground">
        켜져 있고 접수 시작 시각이 지나야 신청을 받습니다. 끄면 신청을 받지
        않습니다(이미 들어온 신청은 그대로입니다).
      </p>

      {asking ? (
        <div className="mt-4 rounded-md border border-border bg-secondary p-4">
          <p className="text-base text-foreground">
            {open ? '접수를 끌까요? 바로 신청을 받지 않습니다.' : '접수를 켤까요?'}
          </p>
          <div className="mt-3 flex flex-wrap gap-3">
            <Button
              type="button"
              variant={open ? 'destructive' : 'default'}
              disabled={pending}
              onClick={toggle}
              className={ACTION}
            >
              {pending ? '바꾸는 중…' : open ? '네, 끕니다' : '네, 켭니다'}
            </Button>
            <Button
              type="button"
              variant="outline"
              disabled={pending}
              onClick={() => setAsking(false)}
              className={ACTION}
            >
              그만두기
            </Button>
          </div>
        </div>
      ) : (
        <Button
          type="button"
          variant={open ? 'outline' : 'default'}
          onClick={() => setAsking(true)}
          className={`mt-4 ${ACTION}`}
        >
          {open ? '접수 끄기' : '접수 켜기'}
        </Button>
      )}

      {error && (
        <p role="alert" className="mt-3 text-base text-destructive">
          {error}
        </p>
      )}
    </section>
  )
}
