/**
 * /privacy — 개인정보 처리방침. 운영 가이드라인 13장과 실제 저장 항목(db/schema.ts)을 따른다.
 *
 * - 받는 것: 신청(이름·휴대폰 번호·입금자명·실제 입금자명·동의 시각), 로그인(회원번호만),
 *   입금(일시·금액·입금자명·거래 메모), 전화 상담 요청(이름·번호·시간·종류·내용·동의 시각·통화 결과)
 * - 받지 않는 것: 주민등록번호, 이메일. 홈페이지는 접속 IP를 저장하지 않는다
 * - 보관: 시즌이 끝나고 1년 (운영자 2026-12-08)
 * - 보호책임자는 lib/corps.ts 의 PRIVACY_OFFICER (두 법인 공통). 연락처는 '전화 상담 요청'으로만 (운영자 2026-12-08)
 *
 * 시행일은 배포하는 날이다(운영자 2026-12-08). 값은 lib/privacy-policy.ts 의 PRIVACY_EFFECTIVE_DATE.
 * 비어 있으면 시행일 줄을 빼고, 실제 배포는 빌드 전에 멈춘다(scripts/deploy-check.ts).
 */
import type { Metadata } from 'next'

import { LinkButton } from '@/components/public/LinkButton'
import { CORPS, PRIVACY_OFFICER } from '@/lib/corps'
import { privacyEffectiveLabel } from '@/lib/privacy-policy'

export const metadata: Metadata = {
  title: '개인정보 처리방침',
  description: '여월농장이 받는 개인정보와 쓰는 곳, 보관 기간을 안내합니다.',
  robots: { index: false, follow: false },
}

const EFFECTIVE = privacyEffectiveLabel()

const H2 = 'mt-10 font-heading text-h2 font-bold leading-tight tracking-tight text-foreground'
const ROW = 'flex flex-col gap-1 border-t border-border py-3 sm:flex-row sm:gap-4'
const DT = 'shrink-0 text-muted-foreground sm:w-36'

const COLLECTED: { when: string; items: string }[] = [
  {
    when: '참여 신청',
    items: '이름, 휴대폰 번호, 입금자명, 실제 입금자명(다른 이름으로 보내신 경우), 이용약관·개인정보 동의 시각',
  },
  {
    when: '로그인',
    items: '카카오 회원번호 또는 구글 계정 식별 번호. 이름, 이메일, 사진은 받지 않습니다.',
  },
  {
    when: '입금 확인',
    items: '입금 일시, 금액, 입금자명, 은행의 거래 메모(예: 타행이체). 출금과 잔액은 저장하지 않습니다.',
  },
  {
    when: '전화 상담 요청',
    items: '이름, 휴대폰 번호, 통화하기 좋은 시간, 문의 종류와 내용, 동의 시각, 통화 결과',
  },
]

const PURPOSES = [
  '참여 신청을 받고, 한 분이 한 구획만 가꾸시도록 확인합니다.',
  '입금을 확인하고 신청을 확정합니다. 환불할 때 입금하신 계좌를 찾습니다.',
  "'내 텃밭'에 신청 내용과 확정 여부를 보여 드립니다.",
  '전화 상담 요청에 회신 전화를 드립니다.',
]

const PROCESSORS: { name: string; work: string; country: string }[] = [
  {
    name: 'Turso',
    work: '홈페이지 데이터베이스 보관 (위 항목 전부)',
    country: '일본 (도쿄의 서버)',
  },
  {
    name: 'Netlify',
    work: '홈페이지 서버 운영. 신청·요청 내용이 이 서버를 거쳐 저장됩니다.',
    country: '미국',
  },
  {
    name: '피클 (AI 전화 비서)',
    work: '전화 상담 요청에 회신 전화. 이름, 휴대폰 번호, 문의 내용을 넘깁니다.',
    // 피클 개인정보 처리방침(2026-12-08 시행) 5절·7절: 미국 법인, 미국 서부의 AWS 서버에 저장
    country: '미국',
  },
]

export default function PrivacyPage() {
  const corpNames = Object.values(CORPS).map((corp) => corp.name)

  return (
    <>
      {/* Hero — sub-page 종이톤 패턴 */}
      <section
        className="border-b border-border bg-secondary py-12 sm:py-16"
        aria-labelledby="privacy-hero-heading"
      >
        <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
          <p className="text-sm font-medium text-brand-700">개인정보</p>
          <h1
            id="privacy-hero-heading"
            className="mt-3 font-heading text-h1 font-bold leading-[1.15] tracking-tight text-foreground"
          >
            개인정보 처리방침
          </h1>
          <p className="mt-5 max-w-[62ch] text-base text-muted-foreground sm:text-lg">
            {`여월농장을 운영하는 ${corpNames.join('과 ')}은 신청과 안내에 꼭 필요한 정보만 받습니다.`}
          </p>
        </div>
      </section>

      {/* 본문 */}
      <section className="py-12">
        <div className="mx-auto max-w-3xl px-4 text-base leading-relaxed text-foreground/90 sm:px-6 lg:px-8">
          <h2 className="font-heading text-h2 font-bold leading-tight tracking-tight text-foreground">
            1. 받는 개인정보
          </h2>
          <dl className="mt-4">
            {COLLECTED.map((row) => (
              <div key={row.when} className={ROW}>
                <dt className={DT}>{row.when}</dt>
                <dd className="text-foreground">{row.items}</dd>
              </div>
            ))}
            <div className={`${ROW} border-b`}>
              <dt className={DT}>받지 않는 것</dt>
              <dd className="text-foreground">
                주민등록번호와 이메일은 받지 않습니다. 홈페이지는 접속 IP를 따로 저장하지
                않습니다. 다만 홈페이지 서버(Netlify)의 접속 기록에는 남을 수 있습니다.
              </dd>
            </div>
          </dl>

          <h2 className={H2}>2. 쓰는 곳</h2>
          <ul className="mt-4 list-inside list-disc space-y-1 border-t border-border pt-3 marker:text-muted-foreground">
            {PURPOSES.map((purpose) => (
              <li key={purpose}>{purpose}</li>
            ))}
          </ul>

          <h2 className={H2}>3. 보관 기간과 지우는 방법</h2>
          <ul className="mt-4 list-inside list-disc space-y-1 border-t border-border pt-3 marker:text-muted-foreground">
            <li>
              신청, 입금, 전화 상담 요청 정보는 그 시즌이 끝나고(11월 30일) 1년 동안 보관한 뒤
              지웁니다. 2027 시즌의 정보는 2028년 11월 30일까지 보관합니다.
            </li>
            <li>로그인 회원번호는 마지막으로 로그인한 시즌이 끝나고 1년 뒤에 지웁니다.</li>
            <li>지울 때는 데이터베이스에서 되살릴 수 없게 지웁니다.</li>
          </ul>

          <h2 className={H2}>4. 다른 곳에 주는 경우</h2>
          <p className="mt-4 border-t border-border pt-3">
            받은 개인정보를 다른 곳에 주지 않습니다. 법령에 따라 요청받은 경우는 예외입니다.
          </p>

          <h2 className={H2}>5. 맡기는 일 (처리 위탁과 국외 이전)</h2>
          <p className="mt-4 border-t border-border pt-3">
            홈페이지 운영을 위해 아래 업체에 일을 맡깁니다. 일부는 해외 서버에 저장됩니다. 맡긴
            일 밖으로는 쓰지 못하게 합니다.
          </p>
          <table className="mt-4 w-full border-collapse text-left text-sm">
            <caption className="sr-only">처리 위탁 업체</caption>
            <thead>
              <tr className="border-y border-border text-muted-foreground">
                <th scope="col" className="py-2 pr-4 font-medium">
                  업체
                </th>
                <th scope="col" className="py-2 pr-4 font-medium">
                  맡기는 일
                </th>
                <th scope="col" className="py-2 font-medium">
                  나라
                </th>
              </tr>
            </thead>
            <tbody>
              {PROCESSORS.map((row) => (
                <tr key={row.name} className="border-b border-border align-top">
                  <td className="py-2 pr-4 font-medium text-foreground">{row.name}</td>
                  <td className="py-2 pr-4 text-foreground">{row.work}</td>
                  <td className="py-2 text-foreground">{row.country}</td>
                </tr>
              ))}
            </tbody>
          </table>
          <p className="mt-3 text-sm text-muted-foreground">
            보관 기간은 3번과 같습니다. 해외 서버로는 홈페이지를 쓰실 때 인터넷으로 보내집니다.
          </p>

          <h2 className={H2}>6. 로그인</h2>
          <p className="mt-4 border-t border-border pt-3">
            로그인은 카카오와 구글 계정으로 합니다. 홈페이지는 로그인한 분을 알아보는 회원번호만
            받습니다. 카카오와 구글에 맡긴 정보는 각 회사의 방침을 따릅니다.
          </p>

          <h2 className={H2}>7. 쿠키</h2>
          <p className="mt-4 border-t border-border pt-3">
            로그인을 유지하는 쿠키만 씁니다. 방문 분석이나 광고를 위한 도구는 쓰지 않습니다.
            브라우저에서 쿠키를 지우면 로그아웃됩니다.
          </p>

          <h2 className={H2}>8. 이용자의 권리</h2>
          <ul className="mt-4 list-inside list-disc space-y-1 border-t border-border pt-3 marker:text-muted-foreground">
            <li>신청 내용은 로그인해서 &lsquo;내 텃밭&rsquo;에서 언제든 보실 수 있습니다.</li>
            <li>
              고치기, 지우기, 처리 멈추기를 원하시면 &lsquo;전화 상담 요청&rsquo;을 남겨 주세요.
              확인한 뒤 처리해 드립니다.
            </li>
          </ul>

          <h2 className={H2}>9. 안전하게 지키는 방법</h2>
          <ul className="mt-4 list-inside list-disc space-y-1 border-t border-border pt-3 marker:text-muted-foreground">
            <li>홈페이지와 주고받는 정보는 암호화된 연결(HTTPS)로 오갑니다.</li>
            <li>어드민 화면은 운영자 계정으로만 들어갈 수 있습니다.</li>
            <li>은행 조회에 쓰는 비밀번호는 홈페이지 서버에 두지 않습니다.</li>
          </ul>

          <h2 className={H2}>10. 개인정보 문의</h2>
          <p className="mt-4 border-t border-border pt-3">
            {PRIVACY_OFFICER
              ? `두 법인의 개인정보 보호책임자는 ${PRIVACY_OFFICER.name}(${PRIVACY_OFFICER.title})입니다. `
              : ''}
            개인정보에 관한 문의는 &lsquo;전화 상담 요청&rsquo;으로 받습니다. 문의 전화번호는 따로
            없습니다.
          </p>

          {EFFECTIVE && (
            <p className="mt-10 border-t border-border pt-5 text-sm text-muted-foreground">
              {`시행일: ${EFFECTIVE}`}
            </p>
          )}
        </div>
      </section>

      {/* 하단 CTA */}
      <section className="border-t border-border bg-secondary py-12">
        <div className="mx-auto max-w-3xl px-4 sm:px-6 lg:px-8">
          <div className="flex flex-col gap-3 sm:flex-row">
            <LinkButton href="/my" variant="outline" size="lg">
              내 텃밭
            </LinkButton>
            <LinkButton href="/contact" variant="outline" size="lg">
              전화 상담 요청
            </LinkButton>
            <LinkButton href="/terms" variant="outline" size="lg">
              이용약관 보기
            </LinkButton>
          </div>
        </div>
      </section>
    </>
  )
}
