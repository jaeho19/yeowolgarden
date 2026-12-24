'use client'

/**
 * 신청 관리 목록: 걸러 보기, 찾기, 취소, 환불 완료, 재신청 허용.
 * 신청은 서버가 이번 시즌 것을 모두 넘긴다(수백 건). 거르기와 찾기는 화면에서 한다.
 */
import { useMemo, useState } from 'react'
import { useRouter } from 'next/navigation'

import { CancelPanel } from '@/components/admin/applications/CancelPanel'
import {
  APPLICATION_VIEWS,
  VIEW_LABEL,
  type ApplicationViewKey,
} from '@/components/admin/applications/views'
import { postJson } from '@/components/admin/post'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import type { AdminApplicationView } from '@/lib/admin-applications'
import { CORPS } from '@/lib/corps'
import { formatDateKo, formatDateTimeKo, formatDueKo } from '@/lib/deadline'
import { formatKrw } from '@/lib/pricing'
import { APPLICATION_STATUS_LABEL, formatPhone } from '@/lib/schemas/application'
import { cn } from '@/lib/utils'

function inView(item: AdminApplicationView, view: ApplicationViewKey): boolean {
  switch (view) {
    case 'all':
      return true
    case 'pending':
      return item.status === 'PENDING_PAYMENT'
    case 'confirmed':
      return item.status === 'CONFIRMED'
    case 'refund':
      return item.refundStatus === 'DUE'
    case 'closed':
      return item.status === 'RELEASED' || item.status === 'CANCELLED'
  }
}

/** 이름·입금자명·전화번호·구획 번호로 찾는다. 세 자리까지의 숫자는 구획 번호로 본다 */
function matchesQuery(item: AdminApplicationView, raw: string): boolean {
  const query = raw.replace(/\s+/g, '')
  if (query === '') return true
  const digits = query.replace(/\D/g, '')
  if (/^\d{1,3}$/.test(query)) return item.plotNumber === Number(query)
  if (digits.length >= 4 && digits === query.replace(/-/g, '')) {
    return item.applicantPhone.includes(digits)
  }
  return [item.applicantName, item.depositorName, item.altDepositorName ?? '']
    .map((text) => text.replace(/\s+/g, ''))
    .some((text) => text.includes(query))
}

const STATUS_CLASS: Record<AdminApplicationView['status'], string> = {
  PENDING_PAYMENT: 'border-amber-500 bg-amber-50 text-amber-900',
  CONFIRMED: 'border-brand-700 text-brand-700',
  RELEASED: 'border-border text-muted-foreground',
  CANCELLED: 'border-border text-muted-foreground',
}

const BADGE = 'rounded-full border px-2.5 py-0.5 text-sm font-medium'
const ACTION = 'h-11 px-4 text-base'

interface Props {
  items: AdminApplicationView[]
  refundDeadline: string | null
  /** 서버가 그린 시각 (ms). 기한이 지났는지 볼 때 쓴다 */
  now: number
  initialQuery: string
  initialView: ApplicationViewKey
}

export function ApplicationList({
  items,
  refundDeadline,
  now,
  initialQuery,
  initialView,
}: Props) {
  const [view, setView] = useState<ApplicationViewKey>(initialView)
  const [query, setQuery] = useState(initialQuery)

  const counts = useMemo(() => {
    const out = {} as Record<ApplicationViewKey, number>
    for (const key of APPLICATION_VIEWS) {
      out[key] = items.filter((item) => inView(item, key)).length
    }
    return out
  }, [items])

  const shown = items.filter((item) => inView(item, view) && matchesQuery(item, query))

  return (
    <div>
      <div className="flex flex-wrap gap-2" role="group" aria-label="걸러 보기">
        {APPLICATION_VIEWS.map((key) => (
          <Button
            key={key}
            type="button"
            variant={view === key ? 'default' : 'outline'}
            aria-pressed={view === key}
            onClick={() => setView(key)}
            className="h-11 px-4 text-base"
          >
            {`${VIEW_LABEL[key]} ${counts[key]}`}
          </Button>
        ))}
      </div>

      <label className="mt-4 block text-base font-medium text-foreground">
        찾기
        <Input
          type="search"
          value={query}
          onChange={(event) => setQuery(event.target.value)}
          placeholder="이름, 전화번호, 구획 번호"
          className="mt-2 h-12 w-full text-base sm:max-w-md md:text-base"
        />
      </label>

      {shown.length === 0 ? (
        <p className="mt-6 text-base text-muted-foreground">
          {items.length === 0 ? '아직 신청이 없습니다.' : '맞는 신청이 없습니다.'}
        </p>
      ) : (
        <ul className="mt-6 space-y-4">
          {shown.map((item) => (
            <ApplicationCard
              key={item.id}
              item={item}
              refundDeadline={refundDeadline}
              now={now}
            />
          ))}
        </ul>
      )}
    </div>
  )
}

function ApplicationCard({
  item,
  refundDeadline,
  now,
}: {
  item: AdminApplicationView
  refundDeadline: string | null
  now: number
}) {
  const [cancelling, setCancelling] = useState(false)
  const corp = CORPS[item.corp]
  const active = item.status === 'PENDING_PAYMENT' || item.status === 'CONFIRMED'
  const overdue = item.status === 'PENDING_PAYMENT' && item.paymentDueAt < now

  return (
    <li className="rounded-md border border-border bg-card p-4 sm:p-5">
      <div className="flex flex-wrap items-center gap-2">
        <p className="text-lg text-foreground">
          <span className="font-semibold tabular-nums">{`${item.plotNumber}번 구획`}</span>
          {` · ${item.applicantName}`}
        </p>
        <span className={cn(BADGE, STATUS_CLASS[item.status])}>
          {APPLICATION_STATUS_LABEL[item.status]}
        </span>
        {item.refundStatus === 'DUE' && (
          <span className={cn(BADGE, 'border-destructive/50 bg-destructive/10 text-foreground')}>
            환불할 것
          </span>
        )}
        {item.reapplyBlocked && (
          <span className={cn(BADGE, 'border-amber-500 bg-amber-50 text-amber-900')}>
            온라인 재신청 막힘
          </span>
        )}
      </div>

      <p className="mt-1 text-base text-muted-foreground">
        {`${corp.label} · 밭 ${item.zone}${item.pyeong !== null ? ` · ${item.pyeong}평` : ''} · ${formatKrw(item.amountKrw)} · `}
        <span className="whitespace-nowrap tabular-nums">
          {formatPhone(item.applicantPhone)}
        </span>
      </p>

      <ul className="mt-3 space-y-1 text-base text-foreground">
        <li>
          {`입금자명 ${item.depositorName}`}
          {item.altDepositorName ? ` (실제 입금자명: ${item.altDepositorName})` : ''}
        </li>
        {item.status === 'PENDING_PAYMENT' && (
          <li className={overdue ? 'font-semibold text-destructive' : undefined}>
            {`입금 기한 ${formatDueKo(new Date(item.paymentDueAt))}`}
            {overdue ? ' (기한 지남)' : ''}
          </li>
        )}
        {item.confirmedAt && item.status === 'CONFIRMED' && (
          <li>{`확정 ${formatDateTimeKo(new Date(item.confirmedAt))}`}</li>
        )}
        {item.releasedAt && item.status === 'RELEASED' && (
          <li>{`기한 만료 해제 ${formatDateTimeKo(new Date(item.releasedAt))}`}</li>
        )}
        {item.cancelledAt && item.status === 'CANCELLED' && (
          <li>
            {`취소 ${formatDateTimeKo(new Date(item.cancelledAt))} · ${
              item.cancelledBy === 'ADMIN' ? '운영자가 취소' : '본인이 취소'
            }`}
          </li>
        )}
        {item.refundStatus === 'DUE' && (
          <li className="font-semibold">{`환불할 것 ${formatKrw(item.amountKrw)}`}</li>
        )}
        {item.refundStatus === 'DONE' && (
          <li>
            {`환불 완료${item.refundedAt ? ` ${formatDateKo(new Date(item.refundedAt))}` : ''}`}
          </li>
        )}
        {item.deposits.map((deposit) => (
          <li key={`${deposit.txAt}-${deposit.depositor}`} className="text-muted-foreground">
            {`입금 ${formatDateTimeKo(new Date(deposit.txAt))} · ${formatKrw(deposit.amountKrw)} · ${deposit.depositor} · ${CORPS[deposit.corp].label} 계좌`}
          </li>
        ))}
        {item.adminNote && <li className="text-muted-foreground">{`메모: ${item.adminNote}`}</li>}
        <li className="text-sm text-muted-foreground">
          {`신청 ${formatDateTimeKo(new Date(item.createdAt))}`}
        </li>
      </ul>

      {!cancelling && (
        <div className="mt-4 flex flex-wrap gap-3">
          {active && (
            <Button
              type="button"
              variant="outline"
              onClick={() => setCancelling(true)}
              className={cn(ACTION, 'border-destructive/50 text-destructive')}
            >
              취소
            </Button>
          )}
        </div>
      )}

      {cancelling && (
        <CancelPanel
          item={item}
          refundDeadline={refundDeadline}
          onClose={() => setCancelling(false)}
        />
      )}

      {item.refundStatus === 'DUE' && <RefundDone item={item} />}
      {item.reapplyBlocked && <AllowReapply item={item} />}
    </li>
  )
}

/**
 * 두 번 놓쳐 온라인 재신청이 막힌 회원을 풀어 준다. 문의(전화 상담 요청)를 받은 뒤에 쓴다.
 * 한 번 더 묻는다.
 */
function AllowReapply({ item }: { item: AdminApplicationView }) {
  const router = useRouter()
  const [asking, setAsking] = useState(false)
  const [pending, setPending] = useState(false)
  const [error, setError] = useState<string | null>(null)

  async function allow() {
    if (pending) return
    setPending(true)
    setError(null)
    const res = await postJson<{ plotNumber: number; waived: number }>(
      `/api/admin/applications/${item.id}/allow-reapply`
    )
    setPending(false)
    if (!res.ok) {
      setError(res.message)
      return
    }
    setAsking(false)
    router.refresh()
  }

  return (
    <div className="mt-4">
      <p className="text-base text-foreground">
        이번 시즌에 두 번 놓쳐 홈페이지에서 다시 신청할 수 없습니다. 문의가 오면 풀어 주세요.
      </p>
      {asking ? (
        <div className="mt-3 rounded-md border border-border bg-secondary p-4">
          <p className="text-base text-foreground">
            {`${item.applicantName} 님이 홈페이지에서 다시 신청할 수 있게 합니다. 지금까지 놓친 신청은 세지 않습니다.`}
          </p>
          <div className="mt-3 flex flex-wrap gap-3">
            <Button type="button" disabled={pending} onClick={allow} className={ACTION}>
              {pending ? '허용하는 중…' : '네, 허용합니다'}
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
        <Button type="button" onClick={() => setAsking(true)} className={cn(ACTION, 'mt-3')}>
          다시 신청할 수 있게 하기
        </Button>
      )}
      {error && (
        <p role="alert" className="mt-3 text-base text-destructive">
          {error}
        </p>
      )}
    </div>
  )
}

/** 환불을 마쳤다고 표시한다. 한 번 더 묻는다 */
function RefundDone({ item }: { item: AdminApplicationView }) {
  const router = useRouter()
  const [asking, setAsking] = useState(false)
  const [pending, setPending] = useState(false)
  const [error, setError] = useState<string | null>(null)

  async function done() {
    if (pending) return
    setPending(true)
    setError(null)
    const res = await postJson<{ plotNumber: number }>(
      `/api/admin/applications/${item.id}/refund-done`
    )
    setPending(false)
    if (!res.ok) {
      setError(res.message)
      return
    }
    setAsking(false)
    router.refresh()
  }

  return (
    <div className="mt-4">
      {asking ? (
        <div className="rounded-md border border-border bg-secondary p-4">
          <p className="text-base text-foreground">
            {`${item.applicantName} 님에게 ${formatKrw(item.amountKrw)}을 돌려 드렸나요?`}
          </p>
          <div className="mt-3 flex flex-wrap gap-3">
            <Button type="button" disabled={pending} onClick={done} className={ACTION}>
              {pending ? '표시하는 중…' : '네, 돌려 드렸습니다'}
            </Button>
            <Button
              type="button"
              variant="outline"
              disabled={pending}
              onClick={() => setAsking(false)}
              className={ACTION}
            >
              아직입니다
            </Button>
          </div>
        </div>
      ) : (
        <Button type="button" onClick={() => setAsking(true)} className={ACTION}>
          환불 완료로 표시
        </Button>
      )}
      {error && (
        <p role="alert" className="mt-3 text-base text-destructive">
          {error}
        </p>
      )}
    </div>
  )
}
