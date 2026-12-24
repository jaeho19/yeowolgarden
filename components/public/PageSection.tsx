import type { ReactNode } from 'react'

import { cn } from '@/lib/utils'

interface PageSectionProps {
  id: string
  title: string
  /** 제목 아래 짧은 설명 */
  lead?: ReactNode
  /** 바탕. 위아래 구역과 색으로 나눈다 */
  tone?: 'paper' | 'warm' | 'leaf'
  children: ReactNode
  className?: string
}

const TONE = { paper: '', warm: 'bg-secondary', leaf: 'bg-brand-50' } as const

/** 하위 페이지의 구역. 제목은 늘 왼쪽 같은 선에서 시작하고 내용은 오른쪽 칸에 둔다 */
export function PageSection({ id, title, lead, tone = 'paper', children, className }: PageSectionProps) {
  return (
    <section className={cn('py-14 lg:py-24', TONE[tone], className)} aria-labelledby={id}>
      <div className="mx-auto grid max-w-7xl gap-8 px-4 sm:px-6 lg:grid-cols-[minmax(0,4fr)_minmax(0,8fr)] lg:gap-14 lg:px-8">
        <div>
          <h2
            id={id}
            className="font-heading text-h2 font-bold leading-tight tracking-tight text-balance text-foreground"
          >
            {title}
          </h2>
          {lead && (
            <div className="mt-4 max-w-[34em] text-base leading-relaxed text-pretty text-muted-foreground">
              {lead}
            </div>
          )}
        </div>
        <div className="min-w-0">{children}</div>
      </div>
    </section>
  )
}

export interface InfoRow {
  label: string
  children: ReactNode
}

/** 이름과 설명이 짝을 이루는 표 */
export function InfoRows({ rows }: { rows: readonly InfoRow[] }) {
  return (
    <dl className="border-b border-border text-base">
      {rows.map((row) => (
        <div
          key={row.label}
          className="grid gap-1 border-t border-border py-4 sm:grid-cols-[8rem_1fr] sm:gap-6"
        >
          <dt className="font-semibold text-foreground">{row.label}</dt>
          <dd className="max-w-[40em] leading-relaxed text-pretty text-foreground">{row.children}</dd>
        </div>
      ))}
    </dl>
  )
}
