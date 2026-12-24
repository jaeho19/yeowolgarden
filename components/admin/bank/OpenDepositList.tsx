'use client'

/**
 * 처리할 입금 목록 (미매칭, 다른 계좌 입금).
 * 추정 후보에서 고르거나 이름·구획 번호로 찾아 신청에 연결한다. 무관한 입금은 목록에서 뺀다.
 */
import { useState } from 'react'
import { useRouter } from 'next/navigation'

import { postJson } from '@/components/admin/post'
import { Button } from '@/components/ui/button'
import type { MatchApplication } from '@/lib/bank/match'
import type { OpenDepositView } from '@/lib/bank/overview'
import { CORPS } from '@/lib/corps'
import { formatDateTimeKo } from '@/lib/deadline'
import { formatKrw } from '@/lib/pricing'
import { APPLICATION_STATUS_LABEL } from '@/lib/schemas/application'
import { BANK_MATCH_REASON_LABEL } from '@/lib/schemas/bank'

interface Props {
  items: OpenDepositView[]
  /** 직접 찾아 연결할 수 있는 신청 (입금 대기, 해제) */
  linkable: MatchApplication[]
  emptyText: string
}

const ACTION = 'h-10 px-4 text-sm'
const SEARCH_LIMIT = 8

const squeeze = (value: string) => value.replace(/\s+/g, '')

/** 이름(실제 입금자명 포함)이나 구획 번호로 찾는다 */
function search(list: MatchApplication[], query: string): MatchApplication[] {
  const q = squeeze(query)
  if (q === '') return []
  const plotNumber = /^\d+$/.test(q) ? Number(q) : null
  return list
    .filter((app) =>
      plotNumber !== null
        ? app.plotNumber === plotNumber
        : squeeze(app.applicantName).includes(q) ||
          squeeze(app.altDepositorName ?? '').includes(q)
    )
    .slice(0, SEARCH_LIMIT)
}

function nameOf(deposit: OpenDepositView): string {
  return deposit.depositor || '(입금자명 없음)'
}

export function OpenDepositList({ items, linkable, emptyText }: Props) {
  const router = useRouter()
  const [busy, setBusy] = useState<string | null>(null)
  const [errors, setErrors] = useState<Record<string, string>>({})
  const [searching, setSearching] = useState<string | null>(null)
  const [query, setQuery] = useState('')

  async function run(depositId: string, url: string, body?: unknown) {
    setBusy(depositId)
    setErrors((prev) => ({ ...prev, [depositId]: '' }))
    const res = await postJson(url, body)
    setBusy(null)
    if (!res.ok) {
      setErrors((prev) => ({ ...prev, [depositId]: res.message }))
      return
    }
    setSearching(null)
    setQuery('')
    router.refresh()
  }

  function link(deposit: OpenDepositView, app: MatchApplication) {
    const what = `${nameOf(deposit)} ${formatKrw(deposit.amountKrw)}`
    const whom = `${app.plotNumber}번 구획 ${app.applicantName} 님`
    const message =
      app.status === 'RELEASED'
        ? `${what} 입금으로 ${whom}의 해제된 신청을 되살려 확정할까요?`
        : `${what} 입금을 ${whom}의 신청으로 확정할까요?`
    if (!window.confirm(message)) return
    void run(deposit.id, `/api/admin/bank/transactions/${deposit.id}/link`, {
      applicationId: app.id,
    })
  }

  function ignore(deposit: OpenDepositView) {
    const what = `${nameOf(deposit)} ${formatKrw(deposit.amountKrw)}`
    if (
      !window.confirm(
        `${what} 입금을 참여 신청과 무관한 입금으로 표시할까요? 목록에서 빠집니다.`
      )
    ) {
      return
    }
    void run(deposit.id, `/api/admin/bank/transactions/${deposit.id}/ignore`)
  }

  function toggleSearch(depositId: string) {
    setQuery('')
    setSearching((current) => (current === depositId ? null : depositId))
  }

  if (items.length === 0) {
    return <p className="text-base text-muted-foreground">{emptyText}</p>
  }

  return (
    <ul className="space-y-4">
      {items.map((deposit) => {
        const disabled = busy !== null
        const found = searching === deposit.id ? search(linkable, query) : []
        const candidate = (app: MatchApplication) => (
          <li
            key={app.id}
            className="flex flex-wrap items-center justify-between gap-3 rounded-md bg-muted/40 px-3 py-2"
          >
            <p className="text-base text-foreground">
              <span className="font-semibold tabular-nums">
                {`${app.plotNumber}번 구획`}
              </span>
              {` · ${app.applicantName} · ${CORPS[app.corp].label} · ${APPLICATION_STATUS_LABEL[app.status]}`}
              {app.altDepositorName && (
                <span className="block text-sm text-muted-foreground">
                  {`실제 입금자명: ${app.altDepositorName}`}
                </span>
              )}
            </p>
            {app.status === 'CONFIRMED' ? (
              <span className="text-sm text-muted-foreground">이미 확정됨</span>
            ) : (
              <Button
                type="button"
                disabled={disabled}
                onClick={() => link(deposit, app)}
                className={ACTION}
              >
                {app.status === 'RELEASED' ? '되살려 확정' : '이 신청으로 확정'}
              </Button>
            )}
          </li>
        )

        return (
          <li
            key={deposit.id}
            className="rounded-md border border-border bg-card p-4 sm:p-5"
          >
            <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
              <p className="text-lg font-semibold text-foreground">
                {nameOf(deposit)}
                <span className="ml-3 tabular-nums">
                  {formatKrw(deposit.amountKrw)}
                </span>
              </p>
              <p className="text-sm text-muted-foreground">
                {`${formatDateTimeKo(new Date(deposit.txAt))} · ${CORPS[deposit.corp].label} 계좌`}
                {deposit.bankMemo ? ` · ${deposit.bankMemo}` : ''}
              </p>
            </div>

            <p className="mt-2 text-base leading-relaxed text-foreground">
              {deposit.status === 'WRONG_ACCOUNT'
                ? '다른 법인 구획의 신청으로 보입니다. 확인한 뒤 확정해 주세요.'
                : deposit.reason
                  ? `${BANK_MATCH_REASON_LABEL[deposit.reason]}.`
                  : '맞추지 못했습니다.'}
            </p>

            {deposit.candidates.length > 0 && (
              <ul className="mt-3 space-y-2" aria-label="추정 후보">
                {deposit.candidates.map(candidate)}
              </ul>
            )}

            <div className="mt-4 flex flex-wrap gap-3">
              <Button
                type="button"
                variant="outline"
                disabled={disabled}
                aria-expanded={searching === deposit.id}
                onClick={() => toggleSearch(deposit.id)}
                className={ACTION}
              >
                다른 신청 찾기
              </Button>
              <Button
                type="button"
                variant="outline"
                disabled={disabled}
                onClick={() => ignore(deposit)}
                className={ACTION}
              >
                무관한 입금
              </Button>
            </div>

            {searching === deposit.id && (
              <div className="mt-4">
                <label className="block text-sm font-medium text-foreground">
                  신청자 이름이나 구획 번호
                  <input
                    type="search"
                    value={query}
                    onChange={(event) => setQuery(event.target.value)}
                    autoFocus
                    className="mt-2 block h-11 w-full max-w-sm rounded-md border border-border bg-background px-3 text-base text-foreground"
                  />
                </label>
                {squeeze(query) !== '' && found.length === 0 && (
                  <p className="mt-2 text-sm text-muted-foreground">
                    입금 대기 중이거나 해제된 신청 중에 맞는 것이 없습니다.
                  </p>
                )}
                {found.length > 0 && (
                  <ul className="mt-3 space-y-2" aria-label="찾은 신청">
                    {found.map(candidate)}
                  </ul>
                )}
              </div>
            )}

            {errors[deposit.id] && (
              <p role="alert" className="mt-3 text-base text-destructive">
                {errors[deposit.id]}
              </p>
            )}
          </li>
        )
      })}
    </ul>
  )
}
