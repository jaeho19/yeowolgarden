'use client'

/**
 * 구획 현황에서 고른 구획 하나: 누가 잡고 있는지, 잠그기·풀기, 메모, 신청 보기로 가는 버튼.
 * 신청이 있는 구획은 잠그지 않는다. 신청을 먼저 취소한다.
 */
import { useState } from 'react'
import { useRouter } from 'next/navigation'

import { patchJson } from '@/components/admin/post'
import { LinkButton } from '@/components/public/LinkButton'
import { Button } from '@/components/ui/button'
import { Textarea } from '@/components/ui/textarea'
import type { AdminPlotView } from '@/lib/admin-plots'
import { CORPS } from '@/lib/corps'
import { formatDueKo } from '@/lib/deadline'
import { NOTE_MAX } from '@/lib/schemas/admin'
import {
  APPLICATION_STATUS_LABEL,
  PLOT_STATUS_LABEL,
  formatPhone,
} from '@/lib/schemas/application'
import { SITE_ZONES } from '@/lib/site-data'

const ACTION = 'h-11 px-4 text-base'

export function PlotDetailPanel({ plot }: { plot: AdminPlotView }) {
  const router = useRouter()
  const [notes, setNotes] = useState(plot.notes ?? '')
  const [pending, setPending] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [saved, setSaved] = useState<string | null>(null)

  const zone = SITE_ZONES.find((z) => z.zone === plot.zone)
  const app = plot.application
  const notesChanged = notes.trim() !== (plot.notes ?? '')

  async function patch(body: { blocked?: boolean; notes?: string }, done: string) {
    if (pending) return
    setPending(true)
    setError(null)
    setSaved(null)
    const res = await patchJson(`/api/admin/plots/${plot.id}`, body)
    setPending(false)
    if (!res.ok) {
      setError(res.message)
      return
    }
    setSaved(done)
    router.refresh()
  }

  return (
    <div className="space-y-4">
      <div>
        <p className="text-lg text-foreground">
          <strong className="font-semibold tabular-nums">{`${plot.plotNumber}번 구획`}</strong>
          {` · ${PLOT_STATUS_LABEL[plot.status]}`}
        </p>
        <p className="mt-1 text-sm text-muted-foreground">
          {`밭 ${plot.zone}${zone ? ` · ${zone.name}` : ''} · ${CORPS[plot.corp].label} · ${plot.parcel}`}
        </p>
      </div>

      {app && (
        <div className="rounded-md border border-border bg-card p-3 text-base text-foreground">
          <p>
            {`${app.applicantName} · `}
            <span className="whitespace-nowrap tabular-nums">
              {formatPhone(app.applicantPhone)}
            </span>
          </p>
          <p className="mt-1 text-muted-foreground">
            {APPLICATION_STATUS_LABEL[app.status]}
            {app.status === 'PENDING_PAYMENT'
              ? ` · 입금 기한 ${formatDueKo(new Date(app.paymentDueAt))}`
              : ''}
          </p>
          <div className="mt-3 flex flex-wrap gap-3">
            <LinkButton
              href={`/admin/applications?q=${plot.plotNumber}`}
              variant="outline"
              className={ACTION}
            >
              신청 보기
            </LinkButton>
          </div>
        </div>
      )}

      <div className="flex flex-wrap gap-3">
        {plot.status === 'AVAILABLE' && (
          <Button
            type="button"
            variant="outline"
            disabled={pending}
            onClick={() => patch({ blocked: true }, '잠갔습니다. 공개 화면에 준비 중으로 나옵니다.')}
            className={ACTION}
          >
            준비 중으로 잠그기
          </Button>
        )}
        {plot.status === 'BLOCKED' && (
          <Button
            type="button"
            disabled={pending}
            onClick={() => patch({ blocked: false }, '잠금을 풀었습니다. 이제 신청할 수 있습니다.')}
            className={ACTION}
          >
            잠금 풀기
          </Button>
        )}
      </div>
      {(plot.status === 'HELD' || plot.status === 'CONFIRMED') && (
        <p className="text-sm text-muted-foreground">
          신청이 있는 구획은 잠글 수 없습니다. 잠그려면 신청을 먼저 취소해 주세요.
        </p>
      )}

      <div>
        <label className="block text-base font-medium text-foreground">
          메모 (어드민에만 보입니다)
          <Textarea
            rows={2}
            maxLength={NOTE_MAX}
            value={notes}
            onChange={(event) => setNotes(event.target.value)}
            placeholder="예: 물 빠짐 나쁨"
            className="mt-2 min-h-16 text-base md:text-base"
          />
        </label>
        <Button
          type="button"
          variant="outline"
          disabled={pending || !notesChanged}
          onClick={() =>
            patch({ notes }, notes.trim() === '' ? '메모를 지웠습니다.' : '메모를 저장했습니다.')
          }
          className={`mt-2 ${ACTION}`}
        >
          메모 저장
        </Button>
      </div>

      {error && (
        <p role="alert" className="text-base text-destructive">
          {error}
        </p>
      )}
      {saved && (
        <p role="status" className="text-base text-brand-700">
          {saved}
        </p>
      )}
    </div>
  )
}
