'use client'

/**
 * 기한 지난 미입금 목록과 일괄 해제.
 * 해제는 자동으로 하지 않는다. 운영자가 목록을 보고 누를 때만, 화면에 보인 신청만 푼다.
 */
import { useState } from 'react'
import { useRouter } from 'next/navigation'

import { postJson } from '@/components/admin/post'
import { Button } from '@/components/ui/button'
import type { OverdueState } from '@/lib/bank/overdue'
import type { OverdueView } from '@/lib/bank/overview'
import { CORPS } from '@/lib/corps'
import { formatDueKo } from '@/lib/deadline'
import { formatPhone } from '@/lib/schemas/application'

interface Props {
  items: OverdueView[]
  /** 처리하지 않은 입금(미매칭, 다른 계좌 입금) 수 */
  openCount: number
}

const STATE_LABEL: Record<OverdueState, string> = {
  RELEASABLE: '해제할 수 있음',
  WAITING_SYNC: '거래내역 반영 대기',
  DEPOSIT_UNRESOLVED: '입금 확인 필요',
}

const STATE_CLASS: Record<OverdueState, string> = {
  RELEASABLE: 'border-brand-700 text-brand-700',
  WAITING_SYNC: 'border-border text-muted-foreground',
  DEPOSIT_UNRESOLVED: 'border-amber-500 bg-amber-50 text-amber-800',
}

export function OverdueReleaseList({ items, openCount }: Props) {
  const router = useRouter()
  const [pending, setPending] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [done, setDone] = useState<string | null>(null)

  const releasable = items.filter((item) => item.state === 'RELEASABLE')

  async function release() {
    if (pending || releasable.length === 0) return
    const warning =
      openCount > 0
        ? `처리하지 않은 입금이 ${openCount}건 있습니다. 아래 신청의 입금이 아닌지 먼저 확인해 주세요.\n\n`
        : ''
    const question = `${warning}기한이 지난 신청 ${releasable.length}건을 해제할까요? 자리가 바로 풀려 다른 분이 신청할 수 있습니다.`
    if (!window.confirm(question)) return

    setPending(true)
    setError(null)
    setDone(null)
    const res = await postJson<{ released: number[]; skipped: number }>(
      '/api/admin/applications/release-overdue',
      { applicationIds: releasable.map((item) => item.id) }
    )
    setPending(false)
    if (!res.ok) {
      setError(res.message)
      return
    }
    const { released, skipped } = res.data
    setDone(
      `${released.length}건을 해제했습니다.` +
        (skipped > 0 ? ` ${skipped}건은 그새 상태가 바뀌어 그대로 두었습니다.` : '')
    )
    router.refresh()
  }

  return (
    <div>
      {items.length === 0 ? (
        <p className="text-base text-muted-foreground">
          기한이 지난 미입금 신청이 없습니다.
        </p>
      ) : (
        <ul className="divide-y divide-border rounded-md border border-border bg-card">
          {items.map((item) => (
            <li
              key={item.id}
              className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2 p-4"
            >
              <div>
                <p className="text-base text-foreground">
                  <span className="font-semibold tabular-nums">
                    {`${item.plotNumber}번 구획`}
                  </span>
                  {` · ${item.applicantName} · ${CORPS[item.corp].label}`}
                </p>
                <p className="mt-1 text-sm text-muted-foreground">
                  <span className="whitespace-nowrap tabular-nums">
                    {formatPhone(item.applicantPhone)}
                  </span>
                  {` · 입금자명 ${item.depositorName}`}
                  {item.altDepositorName
                    ? ` (실제 입금자명: ${item.altDepositorName})`
                    : ''}
                  {` · 기한 ${formatDueKo(new Date(item.paymentDueAt))}`}
                </p>
              </div>
              <span
                className={`rounded-md border px-2.5 py-1 text-sm font-medium ${STATE_CLASS[item.state]}`}
              >
                {STATE_LABEL[item.state]}
              </span>
            </li>
          ))}
        </ul>
      )}

      {items.length > 0 && openCount > 0 && (
        <p
          role="alert"
          className="mt-4 rounded-md border border-amber-500 bg-amber-50 p-3 text-base leading-relaxed text-amber-900"
        >
          {`처리하지 않은 입금이 ${openCount}건 있습니다. 위의 미매칭 입금과 다른 계좌 입금부터 확인해 주세요.`}
        </p>
      )}

      {items.length > 0 && (
        <Button
          type="button"
          variant="destructive"
          disabled={pending || releasable.length === 0}
          onClick={release}
          className="mt-4 h-11 px-5 text-base"
        >
          {pending
            ? '해제하는 중…'
            : releasable.length === 0
              ? '지금 해제할 수 있는 신청이 없습니다'
              : `해제할 수 있는 ${releasable.length}건 일괄 해제`}
        </Button>
      )}

      {error && (
        <p role="alert" className="mt-3 text-base text-destructive">
          {error}
        </p>
      )}
      {done && (
        <p role="status" className="mt-3 text-base text-foreground">
          {done}
        </p>
      )}
    </div>
  )
}
