'use client'

/**
 * 접수 시작 시각, 환불 마감일, 개장일. 모두 한국 시각으로 적는다.
 * 환불 마감일 당일까지의 확정 취소는 전액 환불, 다음 날 0시부터는 환불 없음.
 * 비우면 미정이고, 그동안의 취소는 환불할 것으로 본다.
 */
import { useState, type FormEvent } from 'react'
import { useRouter } from 'next/navigation'

import { postJson } from '@/components/admin/post'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { seasonScheduleSchema } from '@/lib/schemas/admin'
import { fieldErrors } from '@/lib/schemas/application'

type Fields = Partial<Record<'opensAt' | 'refundDeadline' | 'seasonOpenDate', string>>

const FIELD = 'mt-2 h-12 w-full text-base sm:max-w-xs md:text-base'

export function SeasonScheduleForm({
  initialOpensAt,
  initialRefundDeadline,
  initialSeasonOpenDate,
}: {
  /** 'YYYY-MM-DDTHH:mm' (한국 시각). 설정이 없으면 '' */
  initialOpensAt: string
  /** 'YYYY-MM-DD'. 미정이면 '' */
  initialRefundDeadline: string
  /** 'YYYY-MM-DD'. 미정이면 '' */
  initialSeasonOpenDate: string
}) {
  const router = useRouter()
  const [opensAt, setOpensAt] = useState(initialOpensAt)
  const [refundDeadline, setRefundDeadline] = useState(initialRefundDeadline)
  const [seasonOpenDate, setSeasonOpenDate] = useState(initialSeasonOpenDate)
  const [fields, setFields] = useState<Fields>({})
  const [error, setError] = useState<string | null>(null)
  const [saved, setSaved] = useState(false)
  const [pending, setPending] = useState(false)

  async function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (pending) return
    setError(null)
    setSaved(false)

    const input = { opensAt, refundDeadline, seasonOpenDate }
    const parsed = seasonScheduleSchema.safeParse(input)
    if (!parsed.success) {
      setFields(fieldErrors(parsed.error.issues))
      return
    }
    setFields({})
    setPending(true)
    const res = await postJson('/api/admin/settings/season', input)
    setPending(false)
    if (!res.ok) {
      setError(res.message)
      return
    }
    setSaved(true)
    router.refresh()
  }

  return (
    <form
      onSubmit={onSubmit}
      noValidate
      className="space-y-5 rounded-md border border-border bg-card p-4 sm:p-6"
    >
      <h2 className="text-lg font-semibold text-foreground">시즌 일정</h2>

      <div>
        <label className="block text-base font-medium text-foreground">
          접수 시작 시각 (한국 시각)
          <Input
            type="datetime-local"
            value={opensAt}
            onChange={(event) => setOpensAt(event.target.value)}
            aria-invalid={Boolean(fields.opensAt)}
            className={FIELD}
          />
        </label>
        {fields.opensAt && <FieldError message={fields.opensAt} />}
      </div>

      <div>
        <label className="block text-base font-medium text-foreground">
          환불 마감일 (비우면 미정)
          <Input
            type="date"
            value={refundDeadline}
            onChange={(event) => setRefundDeadline(event.target.value)}
            aria-invalid={Boolean(fields.refundDeadline)}
            className={FIELD}
          />
        </label>
        {fields.refundDeadline && <FieldError message={fields.refundDeadline} />}
        <p className="mt-2 text-sm leading-relaxed text-muted-foreground">
          확정된 신청을 이 날까지 취소하면 전액 환불, 다음 날 0시부터는 환불하지 않습니다.
          약관과 안내 화면에 이 날짜가 나옵니다. 비어 있으면 환불할 것으로 봅니다.
        </p>
      </div>

      <div>
        <label className="block text-base font-medium text-foreground">
          개장일 (비우면 미정)
          <Input
            type="date"
            value={seasonOpenDate}
            onChange={(event) => setSeasonOpenDate(event.target.value)}
            aria-invalid={Boolean(fields.seasonOpenDate)}
            className={FIELD}
          />
        </label>
        {fields.seasonOpenDate && <FieldError message={fields.seasonOpenDate} />}
        <p className="mt-2 text-sm leading-relaxed text-muted-foreground">
          &apos;내 텃밭&apos;과 안내 화면에 나오는 날짜입니다.
        </p>
      </div>

      {error && <FieldError message={error} />}
      {saved && (
        <p role="status" className="text-base text-brand-700">
          저장했습니다.
        </p>
      )}

      <Button type="submit" disabled={pending} className="h-12 px-6 text-base">
        {pending ? '저장하는 중…' : '저장'}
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
