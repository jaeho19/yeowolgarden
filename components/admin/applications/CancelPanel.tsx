'use client'

/**
 * 어드민 취소 확인. 누르기 전에 무엇이 일어나는지(환불 여부, 구획이 풀린다)를 적는다.
 * 환불 여부는 환불 마감일로 정해지고 운영자가 바꾸지 않는다(운영자, 2026-12-08).
 */
import { useState } from 'react'
import { useRouter } from 'next/navigation'

import { postJson } from '@/components/admin/post'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import type { AdminApplicationView } from '@/lib/admin-applications'
import { formatDateKo, parseKstDate } from '@/lib/deadline'
import { formatKrw } from '@/lib/pricing'
import { refundStatusOnCancel } from '@/lib/refund'
import { NOTE_MAX } from '@/lib/schemas/admin'

interface Props {
  item: AdminApplicationView
  refundDeadline: string | null
  onClose: () => void
}

/** 취소하면 일어나는 일 */
export function cancelOutcome(
  item: Pick<AdminApplicationView, 'status' | 'plotNumber' | 'amountKrw'>,
  refundDeadline: string | null,
  at: Date
): string[] {
  if (item.status !== 'PENDING_PAYMENT' && item.status !== 'CONFIRMED') return []
  const lines: string[] = []
  const deadline = refundDeadline ? parseKstDate(refundDeadline) : null
  const deadlineText = deadline ? `(${formatDateKo(deadline)})` : ''
  if (item.status === 'PENDING_PAYMENT') {
    lines.push('입금 전이라 환불할 것이 없습니다.')
  } else if (refundStatusOnCancel('CONFIRMED', at, refundDeadline) === 'DUE') {
    lines.push(
      `환불 마감일${deadlineText}까지의 취소라 ${formatKrw(item.amountKrw)}을 환불할 것으로 표시합니다. 입금한 계좌로 돌려 드린 뒤 [환불 완료로 표시]를 눌러 주세요.`
    )
    if (!deadline) lines.push('환불 마감일이 아직 설정되지 않아 환불할 것으로 봅니다.')
  } else {
    lines.push(`환불 마감일${deadlineText}이 지나 환불하지 않습니다.`)
  }
  lines.push(`취소하면 ${item.plotNumber}번 구획이 바로 풀려 다른 분이 신청할 수 있습니다.`)
  lines.push("신청하신 분의 '내 텃밭'에 취소됐다고 나옵니다.")
  return lines
}

export function CancelPanel({ item, refundDeadline, onClose }: Props) {
  const router = useRouter()
  const [reason, setReason] = useState('')
  const [pending, setPending] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const lines = cancelOutcome(item, refundDeadline, new Date())

  async function cancel() {
    if (pending) return
    setPending(true)
    setError(null)
    const res = await postJson<{ plotNumber: number; refundStatus: 'NONE' | 'DUE' }>(
      `/api/admin/applications/${item.id}/cancel`,
      { reason }
    )
    setPending(false)
    if (!res.ok) {
      setError(res.message)
      return
    }
    onClose()
    router.refresh()
  }

  return (
    <div
      role="region"
      aria-label={`${item.plotNumber}번 구획 신청 취소`}
      className="mt-4 rounded-md border border-destructive/40 bg-destructive/5 p-4"
    >
      <p className="text-base font-semibold text-foreground">
        {`${item.plotNumber}번 구획 ${item.applicantName} 님의 신청을 취소할까요?`}
      </p>
      <ul className="mt-2 space-y-1 text-base leading-relaxed text-foreground">
        {lines.map((line) => (
          <li key={line}>{line}</li>
        ))}
      </ul>

      <label className="mt-4 block text-base font-medium text-foreground">
        취소 사유 (비워도 됩니다)
        <Input
          type="text"
          maxLength={NOTE_MAX}
          value={reason}
          onChange={(event) => setReason(event.target.value)}
          placeholder="예: 본인 요청(전화)"
          className="mt-2 h-12 w-full text-base md:text-base"
        />
      </label>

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
          className="h-11 px-5 text-base"
        >
          {pending ? '취소하는 중…' : '취소하기'}
        </Button>
        <Button
          type="button"
          variant="outline"
          disabled={pending}
          onClick={onClose}
          className="h-11 px-5 text-base"
        >
          그만두기
        </Button>
      </div>
    </div>
  )
}
