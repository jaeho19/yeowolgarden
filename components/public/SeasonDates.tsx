import { cn } from '@/lib/utils'
import type { ScheduleRow } from '@/lib/season-calendar'

/** "2월 1일(월) 오전 10시" → ["2월 1일(월)", "오전 10시"]. 날짜가 아닌 문장은 ["", 문장] */
export function splitDate(value: string): [string, string] {
  const match = /^(\d+월 \d+일\(.\))\s*(.*)$/.exec(value)
  return match ? [match[1], match[2]] : ['', value]
}

interface SeasonDatesProps {
  schedule: readonly ScheduleRow[]
  /** 날짜 아래에 붙일 설명 (이름 → 문장) */
  notes?: Record<string, string>
  className?: string
}

/** 시즌의 날짜 넷. 날짜를 크게 보인다 */
export function SeasonDates({ schedule, notes, className }: SeasonDatesProps) {
  return (
    <dl className={cn('grid grid-cols-2 gap-x-4 gap-y-8 sm:gap-x-8 sm:gap-y-10', className)}>
      {schedule.map((row) => {
        const [day, rest] = splitDate(row.value)
        return (
          <div key={row.label}>
            <dt className="font-semibold text-brand-700">{row.label}</dt>
            <dd className="mt-0.5 flex flex-wrap items-baseline gap-x-2.5 text-base text-foreground">
              {day && (
                <span className="font-heading text-[clamp(1.5rem,2.9vw,2.25rem)] font-bold leading-tight tracking-[-0.01em] whitespace-nowrap">
                  {day}
                </span>
              )}
              {rest && <span>{rest}</span>}
            </dd>
            {notes?.[row.label] && (
              <dd className="mt-2 max-w-[26em] text-sm leading-relaxed text-pretty text-muted-foreground">
                {notes[row.label]}
              </dd>
            )}
          </div>
        )
      })}
    </dl>
  )
}
