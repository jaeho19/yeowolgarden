/** 순서가 있는 안내(신청 방법). 번호는 순서가 있을 때만 쓴다 */
export function Steps({ steps, className }: { steps: readonly string[]; className?: string }) {
  return (
    <ol className={className}>
      {steps.map((step, i) => (
        <li key={step} className="grid grid-cols-[2.25rem_1fr] items-baseline py-2">
          <span className="font-heading text-xl font-bold tabular-nums text-brand-700">{i + 1}</span>
          <span className="text-base leading-relaxed text-pretty text-foreground">{step}</span>
        </li>
      ))}
    </ol>
  )
}
