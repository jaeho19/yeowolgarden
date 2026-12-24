/**
 * /terms — 이용약관. 조항은 운영 가이드라인 1~9장의 문장 그대로다(lib/terms.ts).
 * 환불·시즌·신청 시작 날짜는 어드민 설정에서 읽어 환불 판정(lib/refund.ts)과 같은 날짜를 쓴다.
 * 제1조 표의 대표자명·사업자등록번호는 lib/corps.ts 에서 읽는다.
 */
import type { Metadata } from 'next'

import { LinkButton } from '@/components/public/LinkButton'
import { CORPS } from '@/lib/corps'
import { db } from '@/lib/db'
import { readSeason } from '@/lib/season'
import { TERMS_APPLIES_FROM, termsArticles } from '@/lib/terms'

export const dynamic = 'force-dynamic'

export const metadata: Metadata = {
  title: '이용약관',
  description: '여월농장 치유 텃밭의 신청·체험비·환불·이용 규칙을 정한 약관입니다.',
}

const H2 = 'font-heading text-h2 font-bold leading-tight tracking-tight text-foreground'

export default async function TermsPage() {
  const articles = termsArticles(await readSeason(db))

  return (
    <>
      {/* Hero — sub-page 종이톤 패턴 */}
      <section
        className="border-b border-border bg-secondary py-12 sm:py-16"
        aria-labelledby="terms-hero-heading"
      >
        <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
          <p className="text-sm font-medium text-brand-700">약관</p>
          <h1
            id="terms-hero-heading"
            className="mt-3 font-heading text-h1 font-bold leading-[1.15] tracking-tight text-foreground"
          >
            이용약관
          </h1>
          <p className="mt-5 max-w-[58ch] text-base text-muted-foreground sm:text-lg">
            여월농장 치유 텃밭에 참여하실 때 지키는 약속입니다. 신청할 때 이 약관에
            동의하십니다.
          </p>
        </div>
      </section>

      {/* 본문 */}
      <section className="py-12">
        <div className="mx-auto max-w-3xl px-4 text-base leading-relaxed text-foreground/90 sm:px-6 lg:px-8">
          {articles.map((article, index) => (
            <article key={article.title} className={index === 0 ? '' : 'mt-10'}>
              <h2 className={H2}>{article.title}</h2>
              <ol className="mt-4 list-inside list-decimal space-y-2 border-t border-border pt-3 marker:text-muted-foreground">
                {article.clauses.map((clause) => (
                  <li key={clause}>{clause}</li>
                ))}
              </ol>
              {index === 0 && (
                <table className="mt-5 w-full border-collapse text-left text-sm">
                  <caption className="sr-only">운영 법인과 지번</caption>
                  <thead>
                    <tr className="border-y border-border text-muted-foreground">
                      <th scope="col" className="py-2 pr-4 font-medium">
                        법인
                      </th>
                      <th scope="col" className="py-2 font-medium">
                        운영하는 구획의 지번 (부천시 오정구 여월동)
                      </th>
                    </tr>
                  </thead>
                  <tbody>
                    {Object.values(CORPS).map((corp) => (
                      <tr key={corp.key} className="border-b border-border align-top">
                        <td className="py-2 pr-4 font-medium text-foreground">
                          {corp.name}
                          {corp.ceo && (
                            <span className="block font-normal text-muted-foreground">
                              {`대표 ${corp.ceo}`}
                            </span>
                          )}
                          {corp.bizNo && (
                            <span className="block font-normal text-muted-foreground">
                              {`사업자등록번호 ${corp.bizNo}`}
                            </span>
                          )}
                        </td>
                        <td className="py-2 text-foreground">{corp.parcels.join(', ')}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}
            </article>
          ))}

          {/* 부칙 */}
          <p className="mt-10 border-t border-border pt-5 text-sm text-muted-foreground">
            {`부칙: ${TERMS_APPLIES_FROM}`}
          </p>
        </div>
      </section>

      {/* 하단 CTA */}
      <section className="border-t border-border bg-secondary py-12">
        <div className="mx-auto max-w-3xl px-4 sm:px-6 lg:px-8">
          <div className="flex flex-col gap-3 sm:flex-row">
            <LinkButton href="/apply" size="lg">
              자리 고르기 →
            </LinkButton>
            <LinkButton href="/privacy" variant="outline" size="lg">
              개인정보 처리방침
            </LinkButton>
          </div>
        </div>
      </section>
    </>
  )
}
