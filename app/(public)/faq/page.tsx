/**
 * /faq — 자주 묻는 질문. 운영 가이드라인 11장의 질문과 답을 그대로 쓴다(lib/faq.ts).
 * 날짜가 든 답은 어드민 설정에서 읽는다.
 */
import type { Metadata } from 'next'
import Link from 'next/link'

import { LinkButton } from '@/components/public/LinkButton'
import {
  Accordion,
  AccordionContent,
  AccordionItem,
  AccordionTrigger,
} from '@/components/ui/accordion'
import { db } from '@/lib/db'
import { faqGroups } from '@/lib/faq'
import { readSeason } from '@/lib/season'

export const dynamic = 'force-dynamic'

export const metadata: Metadata = {
  title: '자주 묻는 질문',
  description: '여월농장 신청·입금·환불·이용·재배에 대해 자주 묻는 질문과 답.',
}

export default async function FaqPage() {
  const groups = faqGroups(await readSeason(db))

  return (
    <>
      {/* Hero — sub-page 종이톤 패턴 */}
      <section
        className="border-b border-border bg-secondary py-12 sm:py-16"
        aria-labelledby="faq-hero-heading"
      >
        <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
          <p className="text-sm font-medium text-brand-700">자주 묻는 질문</p>
          <h1
            id="faq-hero-heading"
            className="mt-3 font-heading text-h1 font-bold leading-[1.15] tracking-tight text-foreground"
          >
            자주 묻는 질문
          </h1>
          <p className="mt-5 max-w-[58ch] text-base text-muted-foreground sm:text-lg">
            여기에서 답을 찾지 못하셨다면 &lsquo;전화 상담 요청&rsquo;에 이름과 번호를 남겨
            주세요. 여월농장 AI 비서가 전화드립니다.
          </p>
        </div>
      </section>

      {/* FAQ 그룹 */}
      <section className="py-12">
        <div className="mx-auto max-w-3xl px-4 sm:px-6 lg:px-8">
          {groups.map((group) => (
            <div key={group.title} className="mb-10 last:mb-0">
              <h2 className="mb-3 text-lg font-bold text-brand-700">{group.title}</h2>
              <Accordion className="rounded-xl border border-border bg-card px-4 shadow-sm">
                {group.items.map((item) => (
                  <AccordionItem key={item.q}>
                    <AccordionTrigger className="py-4 text-base font-medium">
                      {item.q}
                    </AccordionTrigger>
                    <AccordionContent className="text-base leading-relaxed text-muted-foreground">
                      {item.a}
                      {item.link && (
                        <Link
                          href={item.link.href}
                          className="ml-2 text-brand-700 underline underline-offset-4"
                        >
                          {item.link.label}
                        </Link>
                      )}
                    </AccordionContent>
                  </AccordionItem>
                ))}
              </Accordion>
            </div>
          ))}
        </div>
      </section>

      {/* 문의 CTA */}
      <section className="border-t border-border bg-secondary py-14 sm:py-16">
        <div className="mx-auto max-w-3xl px-4 sm:px-6 lg:px-8">
          <h2 className="font-heading text-h2 font-bold leading-tight tracking-tight text-foreground">
            더 궁금한 점이 있으신가요?
          </h2>
          <p className="mt-4 text-base leading-relaxed text-muted-foreground">
            문의 전화번호는 따로 없습니다. &lsquo;전화 상담 요청&rsquo;에 이름과 번호를 남기시면
            AI 비서가 전화드립니다.
          </p>
          <div className="mt-8 flex flex-col gap-3 sm:flex-row">
            <LinkButton href="/contact" size="lg">
              전화 상담 요청 →
            </LinkButton>
            <LinkButton href="/notice" variant="outline" size="lg">
              공지사항 보기
            </LinkButton>
          </div>
        </div>
      </section>
    </>
  )
}
