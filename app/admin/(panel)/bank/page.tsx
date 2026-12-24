/**
 * /admin/bank — 입금 대조.
 * 반영 상태, 미매칭 입금, 다른 계좌 입금, 기한 지난 미입금(일괄 해제), 파일 올리기.
 *
 * 참고: docs/02-design/features/site-renewal-2027.design.md 7.3
 */
import type { ReactNode } from 'react'

import { BankUploadForm } from '@/components/admin/bank/BankUploadForm'
import { OpenDepositList } from '@/components/admin/bank/OpenDepositList'
import { OverdueReleaseList } from '@/components/admin/bank/OverdueReleaseList'
import { getBankOverview, type SyncView } from '@/lib/bank/overview'
import { CORPS } from '@/lib/corps'
import { db } from '@/lib/db'
import { formatDateTimeKo } from '@/lib/deadline'
import { BANK_SOURCE_LABEL } from '@/lib/schemas/bank'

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
      <h2
        id={`${id}-heading`}
        className="font-heading text-xl font-bold text-foreground"
      >
        {title}
        {count !== undefined && (
          <span className="ml-2 text-base font-medium text-muted-foreground tabular-nums">
            {`${count}건`}
          </span>
        )}
      </h2>
      <p className="mt-1 text-sm leading-relaxed text-muted-foreground">
        {description}
      </p>
      <div className="mt-4">{children}</div>
    </section>
  )
}

function SyncCard({ sync }: { sync: SyncView }) {
  const corp = CORPS[sync.corp]

  return (
    <li className="rounded-md border border-border bg-card p-4 sm:p-5">
      <p className="text-base font-semibold text-foreground">{`${corp.label} 계좌`}</p>
      <p className="text-sm text-muted-foreground tabular-nums">
        {`${corp.bank} ${corp.account}`}
      </p>
      {sync.lastOk ? (
        <>
          <p className="mt-3 text-base text-foreground">
            {`마지막 반영: ${formatDateTimeKo(new Date(sync.lastOk.fetchedAt))}`}
          </p>
          <p className="mt-1 text-sm text-muted-foreground">
            {`${BANK_SOURCE_LABEL[sync.lastOk.source]} · 읽은 입금 ${sync.lastOk.received}건 · 새 입금 ${sync.lastOk.newCount}건 · 확정 ${sync.lastOk.matched}건`}
          </p>
        </>
      ) : (
        <p className="mt-3 text-base text-foreground">아직 반영한 적이 없습니다.</p>
      )}
      {sync.lastFailure && (
        <p
          role="alert"
          className="mt-3 rounded-md border border-destructive/40 bg-destructive/10 p-3 text-sm leading-relaxed text-foreground"
        >
          {`${formatDateTimeKo(new Date(sync.lastFailure.fetchedAt))} 조회에 실패했습니다.`}
          {sync.lastFailure.reason ? ` 사유: ${sync.lastFailure.reason}` : ''}
        </p>
      )}
    </li>
  )
}

export default async function AdminBankPage() {
  const overview = await getBankOverview(db)
  const openCount = overview.unmatched.length + overview.wrongAccount.length

  return (
    <div className="mx-auto max-w-5xl px-4 py-8 sm:px-6 lg:px-8">
      <header className="mb-8">
        <h1 className="font-heading text-2xl font-bold sm:text-3xl">입금 대조</h1>
        <p className="mt-1 text-sm leading-relaxed text-muted-foreground">
          매일 밤 9시에 두 계좌의 입금 내역을 받아 신청과 맞춥니다. 접수 첫 3일(2월
          1~3일)은 오전 10시부터 밤 10시까지 한 시간마다 받습니다. 맞추지 못한 입금과
          기한이 지난 신청만 여기서 처리합니다.
        </p>
      </header>

      <div className="space-y-12">
        <Section
          id="sync"
          title="반영 상태"
          description="계좌마다 거래내역을 마지막으로 받은 때입니다."
        >
          {overview.warnStale && (
            <p
              role="alert"
              className="mb-4 rounded-md border border-destructive/40 bg-destructive/10 p-4 text-base leading-relaxed text-foreground"
            >
              거래내역 미반영: 하루 넘게 거래내역을 받지 못한 계좌가 있습니다.
              운영자 PC가 켜져 있는지 확인해 주세요. 급하면 아래 &lsquo;파일
              올리기&rsquo;로 넣을 수 있습니다.
            </p>
          )}
          <ul className="grid gap-4 sm:grid-cols-2">
            {overview.syncs.map((sync) => (
              <SyncCard key={sync.corp} sync={sync} />
            ))}
          </ul>
        </Section>

        <Section
          id="unmatched"
          title="미매칭 입금"
          count={overview.unmatched.length}
          description="입금자명이나 금액으로 신청을 찾지 못한 입금입니다. 신청에 연결하거나, 참여 신청과 상관없는 입금이면 무관한 입금으로 표시합니다."
        >
          <OpenDepositList
            items={overview.unmatched}
            linkable={overview.linkable}
            emptyText="맞추지 못한 입금이 없습니다."
          />
        </Section>

        <Section
          id="wrong-account"
          title="다른 계좌 입금"
          count={overview.wrongAccount.length}
          description="구획이 속한 법인이 아닌 다른 법인 계좌로 들어온 입금입니다. 자동으로 확정하지 않습니다."
        >
          <OpenDepositList
            items={overview.wrongAccount}
            linkable={overview.linkable}
            emptyText="다른 계좌로 들어온 입금이 없습니다."
          />
        </Section>

        <Section
          id="overdue"
          title="기한 지난 미입금"
          count={overview.overdue.length}
          description="입금 기한이 지났는데 입금이 확인되지 않은 신청입니다. 두 계좌의 거래내역이 모두 기한 뒤에 반영된 신청만 해제할 수 있습니다."
        >
          <OverdueReleaseList items={overview.overdue} openCount={openCount} />
        </Section>

        <Section
          id="upload"
          title="파일 올리기"
          description="자동 조회가 멈춘 날에 씁니다. 농협 인터넷뱅킹에서 방금 내려받은 거래내역 엑셀 파일을 계좌마다 하나씩 올립니다. 올린 때까지 반영된 것으로 봅니다. 같은 파일을 다시 올려도 이미 처리한 입금은 건너뜁니다."
        >
          <BankUploadForm />
        </Section>
      </div>
    </div>
  )
}
