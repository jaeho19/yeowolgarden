/**
 * /admin/callbacks — 전화 요청.
 * 오늘 요청문(피클에 붙여 넣을 글), 직접 회신 필요, 처리 전, 두 번 부재, 다음에도 쓰는 문답,
 * 요청 직접 등록, 완료.
 *
 * 요청문에는 이름과 번호가 들어가므로 저장하지 않고 화면을 열 때마다 만든다.
 * 참고: docs/02-design/features/site-renewal-2027.design.md 8.2
 */
import type { ReactNode } from 'react'

import { CallbackCard } from '@/components/admin/callbacks/CallbackCard'
import { CallbackRegisterForm } from '@/components/admin/callbacks/CallbackRegisterForm'
import { RequestTextPanel } from '@/components/admin/callbacks/RequestTextPanel'
import { ReusedAnswerList } from '@/components/admin/callbacks/ReusedAnswerList'
import { buildRequestText, countUndecided } from '@/lib/callback-text'
import { DONE_LIMIT, getCallbackBoard, type CallbackView } from '@/lib/callbacks'
import { db } from '@/lib/db'
import { readPickleBrief } from '@/lib/pickle-brief'

export const dynamic = 'force-dynamic'

function Section({
  id,
  title,
  count,
  description,
  children,
}: {
  id: string
  title: string
  count?: number
  description: string
  children: ReactNode
}) {
  return (
    <section aria-labelledby={`${id}-heading`}>
      <h2 id={`${id}-heading`} className="font-heading text-xl font-bold text-foreground">
        {title}
        {count !== undefined && (
          <span className="ml-2 text-base font-medium text-muted-foreground tabular-nums">
            {`${count}건`}
          </span>
        )}
      </h2>
      <p className="mt-1 text-sm leading-relaxed text-muted-foreground">{description}</p>
      <div className="mt-4">{children}</div>
    </section>
  )
}

function Cards({ items, emptyText }: { items: CallbackView[]; emptyText: string }) {
  if (items.length === 0) {
    return <p className="text-base text-muted-foreground">{emptyText}</p>
  }
  return (
    <ul className="space-y-4">
      {items.map((item) => (
        <CallbackCard key={item.id} item={item} />
      ))}
    </ul>
  )
}

export default async function AdminCallbacksPage() {
  const board = await getCallbackBoard(db)
  const brief = readPickleBrief()
  const text = buildRequestText({
    brief,
    reused: board.reused,
    targets: board.targets,
    now: new Date(),
  })

  return (
    <div className="mx-auto max-w-5xl px-4 py-8 sm:px-6 lg:px-8">
      <header className="mb-8">
        <h1 className="font-heading text-2xl font-bold sm:text-3xl">전화 요청</h1>
        <p className="mt-1 text-sm leading-relaxed text-muted-foreground">
          홈페이지의 전화 상담 요청이 여기에 쌓입니다. 하루 한 번 오늘 요청문을 복사해 피클
          앱에 붙여 넣고, 통화가 끝나면 사람마다 결과를 표시합니다.
        </p>
      </header>

      <div className="space-y-12">
        <Section
          id="today"
          title="오늘 요청문"
          description="처리 전 요청과 한 번 받지 않은 요청을 묶은 글입니다. 이름과 번호가 들어 있으니 피클 앱 말고 다른 곳에 붙여 넣지 마세요."
        >
          <RequestTextPanel
            text={text}
            ids={board.targets.map((item) => item.id)}
            undecided={countUndecided(brief)}
          />
        </Section>

        <Section
          id="operator"
          title="직접 회신 필요"
          count={board.needsOperator.length}
          description="환불 요구, 다툼, 사고처럼 운영자가 직접 전화해야 하는 요청입니다. 전화한 뒤 완료로 표시합니다."
        >
          <Cards items={board.needsOperator} emptyText="직접 회신할 요청이 없습니다." />
        </Section>

        <Section
          id="targets"
          title="처리 전"
          count={board.targets.length}
          description="오늘 요청문에 들어가는 요청입니다. 가이드라인으로 답할 수 없는 질문에는 '이 질문의 답'을 적어 두면 요청문에 함께 들어갑니다. '기타' 문의는 꼭 읽어 주세요."
        >
          <Cards items={board.targets} emptyText="처리 전 요청이 없습니다." />
        </Section>

        <Section
          id="gave-up"
          title="두 번 부재"
          count={board.gaveUp.length}
          description="두 번 걸었는데 받지 않은 요청입니다. 요청문에 더 넣지 않습니다. 같은 번호로 다시 요청이 오면 새 요청으로 올라옵니다."
        >
          <Cards items={board.gaveUp} emptyText="두 번 받지 않은 요청이 없습니다." />
        </Section>

        <Section
          id="reused"
          title="다음에도 쓰는 문답"
          count={board.reused.length}
          description="'다음에도 쓰기'로 고른 문답입니다. 매일 요청문에 들어갑니다. 운영 가이드라인에 옮겨 적었으면 요청문에서 뺍니다."
        >
          <ReusedAnswerList items={board.reused} />
        </Section>

        <Section
          id="register"
          title="요청 직접 등록"
          description="전화나 현장에서 받은 요청을 넣습니다. AI 비서가 다시 전화드린다고 알린 뒤에 등록해 주세요."
        >
          <CallbackRegisterForm />
        </Section>

        <Section
          id="done"
          title="완료"
          count={board.done.length}
          description={`처리를 마친 요청입니다. 최근 ${DONE_LIMIT}건까지 보여 줍니다. 피클이 답하지 못한 질문이 있었으면 '이 질문의 답'을 적고 [처리 전으로]를 누릅니다. 다음 요청문에 들어가 다시 전화합니다.`}
        >
          <Cards items={board.done} emptyText="완료한 요청이 없습니다." />
        </Section>
      </div>
    </div>
  )
}
