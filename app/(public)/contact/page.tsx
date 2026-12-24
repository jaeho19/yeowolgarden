/**
 * /contact — 전화 상담 요청 (공개).
 * 위쪽에 자주 묻는 질문 5개의 답을 먼저 보여 주고, 아래에서 이름과 번호를 받는다.
 * 요청은 어드민 '전화 요청'에 쌓이고, 운영자가 하루 한 번 피클(AI 비서)에게 묶어 넘긴다.
 *
 * 질문과 답은 운영 가이드라인 11장 그대로다(lib/faq.ts, 운영자가 고른 5개, 2026-12-08).
 * 신청 시작 날짜는 어드민 설정에서 읽는다.
 * 통화 시간과 회신 시점도 운영자가 정했다(가이드라인 10장, 2026-12-08).
 *
 * 참고: docs/02-design/features/site-renewal-2027.design.md 8.1
 */
import type { Metadata } from 'next'
import Link from 'next/link'

import { CallbackForm } from '@/components/public/CallbackForm'
import { db } from '@/lib/db'
import { contactFaq } from '@/lib/faq'
import { readSeason } from '@/lib/season'

export const dynamic = 'force-dynamic'

export const metadata: Metadata = {
  title: '전화 상담 요청',
  description: '이름과 번호를 남겨 주시면 여월농장 AI 비서가 전화드립니다.',
}

export default async function ContactPage() {
  const faq = contactFaq(await readSeason(db))

  return (
    <section className="py-12 sm:py-16" aria-labelledby="contact-heading">
      <div className="mx-auto max-w-2xl px-4 sm:px-6">
        <h1
          id="contact-heading"
          className="font-heading text-h2 font-bold leading-tight tracking-tight text-foreground"
        >
          전화 상담 요청
        </h1>
        <p className="mt-4 text-lg leading-relaxed text-foreground">
          여월농장은 문의 전화번호를 따로 두지 않습니다. 이름과 번호를 남겨 주시면
          여월농장 AI 비서가 전화드립니다.
        </p>

        <div className="mt-10">
          <h2 className="font-heading text-xl font-bold text-foreground">
            먼저 확인해 보세요
          </h2>
          <dl className="mt-4 divide-y divide-border border-y border-border">
            {faq.map((item) => (
              <div key={item.q} className="py-4">
                <dt className="text-base font-semibold text-foreground">{item.q}</dt>
                <dd className="mt-1 text-base leading-relaxed text-muted-foreground">
                  {item.a}
                  {item.link && (
                    <Link
                      href={item.link.href}
                      className="ml-2 text-brand-700 underline underline-offset-4"
                    >
                      {item.link.label}
                    </Link>
                  )}
                </dd>
              </div>
            ))}
          </dl>
        </div>

        <div className="mt-12">
          <h2 className="font-heading text-xl font-bold text-foreground">
            상담 요청 남기기
          </h2>
          <ul className="mt-4 space-y-2 rounded-md border border-border bg-secondary p-5 text-base leading-relaxed text-foreground">
            <li>요청을 남기시면 하루 이틀 안에 전화드립니다.</li>
            <li>전화는 오전 9시부터 오후 6시 사이에 02로 시작하는 번호로 갑니다.</li>
            <li className="font-semibold">
              여월농장은 전화로 계좌번호를 알려 드리거나 입금을 요청하지 않습니다.
            </li>
          </ul>
          <div className="mt-8">
            <CallbackForm />
          </div>
        </div>
      </div>
    </section>
  )
}
