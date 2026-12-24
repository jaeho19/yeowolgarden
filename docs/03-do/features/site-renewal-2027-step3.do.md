# 개편 3단계: 구획 선택·신청·내 텃밭 Implementation Plan

> **상태: 완료 (2026-12-07).** 테스트 204개 통과, 화면 테스트 4개 통과, 타입 검사·린트·빌드 통과. 휴대폰·PC 크기의 화면과 실제 브라우저(Aside)의 지도를 눈으로 확인했다. 커밋하지 않았다. 작업 브랜치는 로컬의 `feat/site-renewal-2027`.

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** 지도나 목록에서 빈 구획을 골라 신청하면 그 자리가 임시 확보되고, '내 텃밭'에서 계좌·입금자명·기한을 보고 취소할 수 있다. 같은 구획에 여러 명이 동시에 신청해도 한 명만 확보한다.

**Architecture:** DB를 바꾸는 일은 `lib/claims.ts`의 함수 하나가 쓰기 트랜잭션 하나(`BEGIN IMMEDIATE`)로 끝낸다. 구획은 `WHERE status = 'AVAILABLE'` 조건부 UPDATE로 잡고, 회원당·번호당 1건은 `applications`의 부분 유니크 인덱스가 한 번 더 막는다. API 라우트는 인증, 입력 검증, 함수 호출, 오류 변환만 한다. 지도는 MapLibre에 브이월드 항공사진을 깔고 구획을 GeoJSON 레이어로 그리며, 띄우지 못하면 목록 화면이 대신한다. 구획 상태는 공개 API를 20초마다 다시 받아 그린다.

**Tech Stack:** Next.js 16.2 (App Router), Drizzle ORM + libSQL, zod 4, MapLibre GL JS 6.21, Vitest 4, Playwright 1.60.

**설계서:** [site-renewal-2027.design.md](../../02-design/features/site-renewal-2027.design.md) 3.2(동시 선택), 6장(신청 흐름), 9.2(지도 화면), 13장(테스트)

## Global Constraints

- 커밋·푸시·PR·배포를 하지 않는다. 각 작업의 마지막 단계는 커밋이 아니라 확인 명령이다.
- 이 저장소는 GitHub 공개 저장소다. 비밀번호·키 값을 코드, 문서, 테스트에 적지 않는다. 브이월드 키는 `process.env.NEXT_PUBLIC_VWORLD_KEY`로만 읽는다.
- 페이지·라우트 코드를 쓰기 전에 `node_modules/next/dist/docs/`의 해당 문서를 읽는다(AGENTS.md). 이번에 읽은 문서: `03-file-conventions/route.md`, `03-file-conventions/page.md`, `02-guides/lazy-loading.md`, `02-guides/redirecting.md`, `02-guides/testing/playwright.md`.
- 가격은 5평 100,000원(`lib/pricing.ts`). 입금 기한은 신청일 포함 3일째 밤 12시(한국 시각). 1인 1필지: 살아 있는 신청은 회원당 1건, 휴대폰 번호당 1건, 구획당 1건.
- 해제·본인 취소가 2번이면 온라인 재신청을 막는다(`TOO_MANY_RELEASES`).
- 접수는 `RECRUITMENT_OPEN`이 `true`이고 `RECRUITMENT_OPENS_AT`이 지났을 때만 받는다.
- 오류 응답: `PLOT_TAKEN` 409, `ALREADY_APPLIED` 409, `PHONE_ALREADY_USED` 409, `RECRUITMENT_CLOSED` 403, `TOO_MANY_RELEASES` 403, `VALIDATION_FAILED` 400. 응답 모양은 `{ error: { code, message } }`.
- 공개 응답에는 구획 번호와 상태 글자만 넣는다(`{ n: 27, s: 'A' }`). 이름·전화·메모는 내보내지 않는다.
- `/my`와 `/api/my/*`는 세션의 `userId`로만 조회한다. 주소나 본문으로 신청 ID를 받지 않는다.
- 자동으로 자리를 빼앗지 않는다. 이번 단계에서 구획이 풀리는 길은 본인 취소뿐이다(일괄 해제는 4단계).
- DB를 바꾸는 코드는 `db: AppDb`를 인자로 받는 함수로 쓰고 `tests/helpers/test-db.ts`로 테스트한다.
- 회원 확인은 `getMember()`. 로그인으로 보낼 때는 `/login?next=<경로>`. `next-auth/react`는 쓰지 않는다.
- 구획 색: 선택 가능(초록), 입금 대기(노랑), 확정(회색), 준비 중(빗금). 색만으로 구분하지 않도록 범례와 구획 번호를 함께 쓴다.
- 화면은 `.impeccable.md`를 따른다: 이모지·그라데이션 없음, 한국어 라벨, 좌측 정렬, 카드는 꼭 필요한 곳에만. 신청 화면은 한 화면에 한 가지 동작, 큰 글씨와 큰 버튼.
- import 순서와 이름 규칙은 CLAUDE.md의 코딩 컨벤션을 따른다.

## 계획을 쓰기 전에 확인한 것 (2026-12-07)

| 확인한 것 | 결과 | 계획에 반영 |
|---|---|---|
| Drizzle의 `db.transaction()`이 여는 방식 | libSQL 클라이언트의 `transaction()`을 인자 없이 부른다. 기본이 쓰기 모드라 `BEGIN IMMEDIATE`로 열린다. Drizzle에 넘기는 `behavior` 옵션은 쓰이지 않는다 | 작업 2. 옵션 없이 `db.transaction()`을 쓴다 |
| 로컬 SQLite 파일에서 쓰기 트랜잭션 10개를 동시에 열면 | 1개만 열리고 9개는 곧바로 `SQLITE_BUSY`(`LibsqlError.code`)로 실패한다. 기다려 주지 않는다 | 작업 2. `writeTx()`가 `SQLITE_BUSY`면 잠깐 쉬고 다시 연다. 끝까지 안 되면 `BUSY`(503). 실행하면서 방식을 더 고쳤다(아래 '실행하면서 달라진 것') |
| 유니크 인덱스에 걸렸을 때의 오류 | Drizzle이 `Error('Failed query: …')`로 감싸고, 원인(`cause`)의 `message`에 `UNIQUE constraint failed: 테이블.열, …`이 들어 있다 | 작업 3. 메시지의 열 이름으로 어느 제약인지 가린다 |
| MapLibre 최신 버전 | 6.21.0. ESM 전용이고 워커가 별도 파일(`maplibre-gl-worker.mjs`)이다. 번들러에서는 워커 주소를 스스로 찾지 못한다 | 작업 6. `setWorkerUrl(new URL('maplibre-gl/dist/maplibre-gl-worker.mjs', import.meta.url).href)`. 개발 서버와 `pnpm build` 둘 다에서 워커 파일이 `/_next/static/media/`로 나오는 것을 확인했다 |
| MapLibre 6의 그래픽 요건 | WebGL2만 쓴다 | 작업 6. WebGL2가 없으면 목록 화면 |
| 브이월드 항공사진 타일 | 16~19단계는 `image/jpeg`로 온다. 20단계는 상태 200에 오류 XML이 온다 | 작업 6. `maxzoom: 19`. 키가 만료되면 같은 식으로 그림이 아닌 문서가 올 것이므로, 타일 한 장을 그림으로 받아 보고 안 되면 목록 화면 |
| 화면 없는 Chromium에서 지도 | `--use-angle=swiftshader` 등을 주면 항공사진과 GeoJSON 도형이 그려진다 | 작업 9 |
| Playwright 브라우저 | 1.60.0이 찾는 Chromium(1223)이 없어 `pnpm exec playwright install chromium`으로 받았다 | 작업 9 |
| 구획 크기 | 휴대폰에서 농장 전체를 한 화면에 맞추면 확대 단계가 약 17.4이고 구획 하나가 약 8×15픽셀이다 | 작업 6. 누른 자리 주변 14픽셀 안에서 가장 가까운 구획을 고른다. 구획 번호는 18.2단계부터 보인다 |
| 옛 오류 코드(`DUPLICATE_APPLICATION` 등)와 `ConflictError`·`NotFoundError` | 쓰는 곳이 없다 | 작업 1. 지운다 |
| 개발 서버 | 앞 세션에서 띄운 서버가 꺼져 있었다. 확인하면서 다시 띄운다 | — |

## 설계와 다르게 한 것

| 설계서 | 이 계획 | 이유 |
|---|---|---|
| 13장: 화면 테스트용 시험 로그인 방식(`E2E_TEST_LOGIN=1`)을 앱에 둔다 | 앱에는 아무것도 더하지 않는다. 화면 테스트가 회원 세션 쿠키를 직접 만들어 브라우저에 넣는다 | 운영 코드에 "비밀번호 없이 로그인되는 길"이 아예 없는 편이 안전하다. 2단계의 권한 테스트가 이미 같은 방식(`tests/helpers/session-cookie.ts`)을 쓴다 |
| 6.2: 접수 확인 → 횟수 확인 → 구획 UPDATE → 신청 INSERT(유니크 인덱스로 `ALREADY_APPLIED` 판별) | 접수 확인 → **이미 신청했는지와 횟수를 한 번에 조회** → 구획 UPDATE → 신청 INSERT | 이미 신청한 사람이 같은 번호로 다시 신청하면 회원·번호 인덱스가 둘 다 걸려, 어느 오류가 나올지 정해지지 않는다. 먼저 조회하면 항상 `ALREADY_APPLIED`가 나온다. 인덱스는 그대로 마지막 방어선이다 |
| 6.2: `PLOT_TAKEN`이면 가까운 빈 구획 3개를 지도에 표시 | 신청 화면에 "28번 구획으로 신청" 버튼 3개를 바로 보여 준다(입력한 이름·번호를 그대로 쓴다). '지도에서 다시 고르기'로 가면 지도에도 그 3개를 굵은 테두리로 표시한다 | 접수 첫날 같은 구획에 몰렸을 때 이름과 번호를 다시 치지 않게 한다 |
| 0.2의 8번: 미입금 해제·취소 2번 | 해제(`RELEASED`)와 **본인 취소**만 센다. 운영자가 한 취소는 세지 않는다 | 규칙의 목적이 "입금 없이 자리만 잡는 것"을 막는 것이다 |
| 4.1: `SEASON_OPEN_DATE` 설정 | 읽기만 한다. 시드에 넣지 않는다 | 개장일이 아직 정해지지 않았다. 값이 없으면 '내 텃밭'에 "개장일은 공지사항으로 안내합니다"가 나온다 |
| 9.2: 구획 상태를 색으로 | 상태를 MapLibre의 feature-state가 아니라 GeoJSON 속성으로 넣고, 바뀌면 102개를 통째로 갈아 끼운다 | 빗금(무늬)과 필터는 feature-state를 읽지 못한다 |

## 실행하면서 달라진 것 (2026-12-07)

계획대로 되지 않아 고친 것들이다. 아래 작업의 코드는 고친 뒤의 것이다.

| 무엇이 | 왜 | 어떻게 고쳤나 |
|---|---|---|
| `writeTx()`의 재시도 (작업 2) | 처음에는 `SQLITE_BUSY`면 12번까지 다시 열었다. 동시 쓰기 10개 테스트에서 끝까지 잠금을 못 잡는 요청이 나왔다. 원인은 libSQL 로컬 드라이버였다. `BEGIN IMMEDIATE`가 `SQLITE_BUSY`로 실패한 연결이 읽기 잠금을 쥔 채 남아, 잠금을 가진 쪽의 COMMIT까지 `SQLITE_BUSY`로 막는다(양쪽이 서로 물린다) | ① 같은 프로세스 안의 쓰기는 한 줄로 세워 차례로 연다. ② 다른 연결과 부딪히면 실패한 연결을 새로 열어(`client.reconnect()`, 로컬 파일일 때만) 잠금을 놓고, 5초 한도 안에서 다시 연다. 서버가 세 대인 상황(같은 파일에 연결 셋)을 테스트로 고정했다 |
| `tests/helpers/test-db.ts` | 같은 DB 파일에 연결을 하나 더 열어야 "서버가 여러 대" 상황을 만들 수 있다 | `createTestDb()`가 `url`도 돌려준다 |
| 지도 상자의 크기 (작업 6) | 지도 상자에 `absolute inset-0`을 줬는데, MapLibre의 CSS가 그 요소를 `position: relative`로 바꿔 높이가 0이 됐다. 지도가 그려지지 않았는데도 화면 테스트는 "캔버스가 있다"만 봐서 통과했다 | 상자를 `h-full w-full`로 바꿨다. 화면 테스트가 캔버스 크기를 재고, 지도에서 구획을 눌러 패널에 번호가 나오는 것까지 본다 |
| `/apply`의 머리 부분 (작업 6) | 휴대폰에서 제목·설명·안내가 화면의 3분의 2를 차지해 지도가 아래로 밀렸다 | 휴대폰에서는 제목을 한 단계 작게, 여백과 안내 상자를 낮게 했다. 지도 높이는 화면의 64% |
| 신청 화면의 안내 문장 (작업 7) | "밤 12시까지입금하면"으로 띄어쓰기가 빠졌다. JSX에서 `&lsquo;` 같은 엔티티가 든 글 조각은 앞의 공백이 지워진다 | 문장을 문자열 하나로 썼다. 화면 테스트가 이 문장을 확인한다 |
| 고정된 '분양 신청하기' 버튼 (작업 8) | 휴대폰에서 `/my`의 아래쪽 내용(입금자명 줄)을 가렸다 | `MobileBottomCTA`를 `/login`, `/my`에서도 숨긴다 |
| 내 텃밭의 작은 것들 (작업 8) | 휴대폰 번호가 줄 중간에서 끊겼다. 운영자가 취소한 건에도 "신청을 취소했습니다"가 나왔다 | 번호를 한 덩어리로 묶었다. 운영자 취소는 "신청이 취소됐습니다"로 쓴다 |
| 화면 테스트의 구획 찾기 (작업 9) | `1번 구획, 선택 가능`이 `11번 구획, 선택 가능`에도 맞았다 | 정확히 일치(`exact: true`)로 찾는다 |

## 파일 구조

| 파일 | 역할 | 작업 |
|---|---|---|
| `lib/errors.ts` | 오류 코드, HTTP 상태, 사용자 문장 (전체 교체) | 1 |
| `lib/deadline.ts` | 입금 기한 계산, 한국 시각 표기 (순수 함수) | 1 |
| `lib/schemas/application.ts` | 상태 글자, 신청 입력 스키마, 휴대폰 번호 정리, 입금자명 | 1 |
| `lib/recruitment.ts` | 접수 중인지 판정, 안내 문장 (순수 함수) | 1 |
| `tests/unit/{errors,deadline,application-schema,recruitment}.test.ts` | | 1 |
| `db/types.ts` | `AppTx`, `DbReader` 추가 | 2 |
| `lib/write-tx.ts` | 쓰기 트랜잭션: 한 줄 세우기 + `SQLITE_BUSY` 재시도 | 2 |
| `tests/helpers/test-db.ts` | `createTestDb()`가 `url`도 돌려준다 | 2 |
| `lib/season.ts` | 시즌 설정 읽기 (`db`를 인자로 받는다) | 2 |
| `tests/db/{write-tx,season}.test.ts` | | 2 |
| `lib/claims.ts` | 임시 확보, 본인 취소, 실제 입금자명, 내 신청 조회 | 3 |
| `tests/db/claims.test.ts` | 동시 신청 10명 등 | 3 |
| `lib/site-data.ts` | 밭 구역, 부지 범위, 구획 중심점, 가까운 구획, 주소 인자 읽기 추가 | 4 |
| `lib/plot-status.ts` | 공개용 구획 상태, 가까운 빈 구획 | 4 |
| `tests/unit/site-geometry.test.ts`, `tests/db/plot-status.test.ts` | | 4 |
| `lib/api.ts` | 본문 검증, 오류 → 응답 | 5 |
| `lib/member-guard.ts` | `requireMember()` 추가 | 5 |
| `app/api/plots/status/route.ts` | `GET` 구획 상태 (공개) | 5 |
| `app/api/applications/route.ts` | `POST` 임시 확보 | 5 |
| `app/api/my/application/cancel/route.ts`, `…/depositor/route.ts` | `POST` 취소, 실제 입금자명 | 5 |
| `tests/auth/member-api.test.ts` | 권한·응답 테스트 | 5 |
| `components/public/PlotLegend.tsx` | 범례와 상태 색 | 6 |
| `components/public/SiteMap.tsx` | 지도 | 6 |
| `components/public/PlotList.tsx` | 목록 | 6 |
| `components/public/PlotPicker.tsx` | 지도·목록 전환, 상태 갱신, 선택 패널 | 6 |
| `app/(public)/apply/page.tsx` | 자리 고르기 (전체 교체) | 6 |
| `next.config.ts` | `/apply/success`, `/apply/status` → `/my` | 6 |
| `components/public/ApplyForm.tsx` | 이름·번호·동의 | 7 |
| `app/(public)/apply/[plotNumber]/page.tsx` | 신청 화면 | 7 |
| `components/public/PlotLocator.tsx` | 구획 위치 약도 (SVG) | 8 |
| `components/public/{CancelApplication,AltDepositorForm,PrintButton}.tsx` | 내 텃밭의 동작 | 8 |
| `app/(public)/my/page.tsx` | 내 텃밭 (전체 교체) | 8 |
| `components/public/{Header,Footer,MobileBottomCTA}.tsx` | 인쇄할 때 숨김. 고정 버튼은 `/login`, `/my`에서도 숨김 | 8 |
| `playwright.config.ts`, `tests/e2e/{helpers,global-setup}.ts`, `tests/e2e/apply.spec.ts` | 화면 테스트 | 9 |
| `package.json`, `.gitignore` | `test:e2e`, 테스트 산출물 제외 | 9 |

코드 블록 앞에 `` `경로` (새 파일): `` 또는 `` `경로` (전체 교체): ``라고 적힌 것은 그 블록이 파일 전체다.

---

### Task 1: 오류 코드, 입금 기한, 입력 검증, 접수 판정

DB를 모르는 순수 함수들이다. 단위 테스트로 고정한다.

**Files:**
- Modify: `lib/errors.ts`, `lib/schemas/application.ts`
- Create: `lib/deadline.ts`, `lib/recruitment.ts`, `tests/unit/errors.test.ts`, `tests/unit/deadline.test.ts`, `tests/unit/application-schema.test.ts`, `tests/unit/recruitment.test.ts`

**Interfaces:**
- Produces:
  - `lib/errors.ts`: `ERRORS: Record<ErrorCode, { status: number; message: string }>`, `type ErrorCode`, `class DomainError extends Error { code: ErrorCode; status: number; constructor(code: ErrorCode, message?: string) }`
  - `lib/deadline.ts`: `PAYMENT_DAYS = 3`, `paymentDueAt(appliedAt: Date): Date`, `isOverdue(dueAt: Date, now: Date): boolean`, `formatDateKo(date: Date): string`, `formatDateTimeKo(date: Date): string`, `formatDueKo(dueAt: Date): string`, `parseKstDate(ymd: string): Date | null`
  - `lib/schemas/application.ts`: `PLOT_STATUS_CODE`, `type PlotStatusCode = 'A' | 'H' | 'C' | 'B'`, `PLOT_CODE_LABEL`, `interface PlotStatusItem { n: number; s: PlotStatusCode }`, `interface PlotStatusResponse { open: boolean; opensAt: string | null; plots: PlotStatusItem[] }`, `normalizePhone(raw: string): string`, `formatPhone(digits: string): string`, `applyInputSchema`, `type ApplyInput = { plotNumber: number; name: string; phone: string; termsAgreed: true; privacyAgreed: true }`, `altDepositorSchema`, `depositorNameFor(name: string, plotNumber: number): string`, `fieldErrors(issues): Record<string, string>`
  - `lib/recruitment.ts`: `interface Recruitment { open: boolean; opensAt: string | null }`, `recruitmentOf(values: { open?: string | null; opensAt?: string | null }, now: Date): Recruitment`, `recruitmentNotice(recruitment: Recruitment, now: Date): string | null`

- [x] **Step 1: 실패하는 테스트 작성**

`tests/unit/errors.test.ts` (새 파일):

```ts
import { describe, expect, it } from 'vitest'

import { DomainError, ERRORS } from '@/lib/errors'

describe('DomainError', () => {
  it('코드에 맞는 HTTP 상태와 문장을 갖는다', () => {
    const error = new DomainError('PLOT_TAKEN')
    expect(error).toBeInstanceOf(Error)
    expect(error.code).toBe('PLOT_TAKEN')
    expect(error.status).toBe(409)
    expect(error.message).toBe('방금 다른 분이 먼저 신청했습니다.')
  })

  it('문장을 따로 줄 수 있다', () => {
    const error = new DomainError('NOT_FOUND', '없는 구획입니다.')
    expect(error.status).toBe(404)
    expect(error.message).toBe('없는 구획입니다.')
  })

  it('신청 오류의 상태 코드는 설계서 6.2의 표와 같다', () => {
    expect(ERRORS.PLOT_TAKEN.status).toBe(409)
    expect(ERRORS.ALREADY_APPLIED.status).toBe(409)
    expect(ERRORS.PHONE_ALREADY_USED.status).toBe(409)
    expect(ERRORS.RECRUITMENT_CLOSED.status).toBe(403)
    expect(ERRORS.TOO_MANY_RELEASES.status).toBe(403)
    expect(ERRORS.VALIDATION_FAILED.status).toBe(400)
  })
})
```

`tests/unit/deadline.test.ts` (새 파일):

```ts
import { describe, expect, it } from 'vitest'

import {
  formatDateKo,
  formatDateTimeKo,
  formatDueKo,
  isOverdue,
  parseKstDate,
  paymentDueAt,
} from '@/lib/deadline'

const at = (iso: string) => new Date(iso)

describe('paymentDueAt', () => {
  it.each([
    // 설계서 6.3의 표
    ['2027-02-01T10:05:00+09:00', '2027-02-03T23:59:59.999+09:00'],
    ['2027-02-01T23:59:59.999+09:00', '2027-02-03T23:59:59.999+09:00'],
    ['2027-02-02T00:01:00+09:00', '2027-02-04T23:59:59.999+09:00'],
    // 자정 정각은 새 날이다
    ['2027-02-02T00:00:00+09:00', '2027-02-04T23:59:59.999+09:00'],
    // 달과 해가 넘어간다
    ['2027-02-27T15:00:00+09:00', '2027-03-01T23:59:59.999+09:00'],
    ['2027-12-30T09:00:00+09:00', '2028-01-01T23:59:59.999+09:00'],
  ])('%s 에 신청하면 기한은 %s', (applied, due) => {
    expect(paymentDueAt(at(applied)).toISOString()).toBe(at(due).toISOString())
  })

  it('UTC로는 전날이어도 한국 날짜로 센다', () => {
    // 한국 2/1 00:30 = UTC 1/31 15:30
    expect(paymentDueAt(at('2027-01-31T15:30:00Z')).toISOString()).toBe(
      '2027-02-03T14:59:59.999Z'
    )
  })
})

describe('isOverdue', () => {
  const due = paymentDueAt(at('2027-02-01T10:05:00+09:00'))

  it('기한의 마지막 순간까지는 지나지 않았다', () => {
    expect(isOverdue(due, at('2027-02-03T23:59:59.999+09:00'))).toBe(false)
  })

  it('다음 날 0시부터 지났다', () => {
    expect(isOverdue(due, at('2027-02-04T00:00:00+09:00'))).toBe(true)
  })
})

describe('한국 시각 표기', () => {
  it('기한은 날짜와 요일, "밤 12시까지"로 쓴다', () => {
    const due = paymentDueAt(at('2027-02-01T10:05:00+09:00'))
    expect(formatDueKo(due)).toBe('2월 3일(수) 밤 12시까지')
  })

  it('날짜는 한국 날짜로 쓴다', () => {
    expect(formatDateKo(at('2027-01-31T15:30:00Z'))).toBe('2월 1일(월)')
  })

  it('시각은 오전·오후로 쓰고 0분은 뺀다', () => {
    expect(formatDateTimeKo(at('2027-02-01T10:00:00+09:00'))).toBe(
      '2월 1일(월) 오전 10시'
    )
    expect(formatDateTimeKo(at('2027-02-01T14:30:00+09:00'))).toBe(
      '2월 1일(월) 오후 2시 30분'
    )
    expect(formatDateTimeKo(at('2027-02-01T12:00:00+09:00'))).toBe(
      '2월 1일(월) 오후 12시'
    )
    expect(formatDateTimeKo(at('2027-02-01T00:05:00+09:00'))).toBe(
      '2월 1일(월) 오전 12시 5분'
    )
  })
})

describe('parseKstDate', () => {
  it('YYYY-MM-DD를 한국 날짜의 0시로 읽는다', () => {
    const date = parseKstDate('2027-03-06')
    expect(date?.toISOString()).toBe('2027-03-05T15:00:00.000Z')
    expect(date && formatDateKo(date)).toBe('3월 6일(토)')
  })

  it('형식이 다르면 null', () => {
    expect(parseKstDate('3월 초')).toBeNull()
    expect(parseKstDate('2027-3-6')).toBeNull()
    expect(parseKstDate('')).toBeNull()
  })
})
```

`tests/unit/application-schema.test.ts` (새 파일):

```ts
import { describe, expect, it } from 'vitest'

import {
  PLOT_CODE_LABEL,
  PLOT_STATUS,
  PLOT_STATUS_CODE,
  altDepositorSchema,
  applyInputSchema,
  depositorNameFor,
  fieldErrors,
  formatPhone,
  normalizePhone,
} from '@/lib/schemas/application'

const OK = {
  plotNumber: 27,
  name: '홍길동',
  phone: '010-1234-5678',
  termsAgreed: true,
  privacyAgreed: true,
}

describe('휴대폰 번호 정리', () => {
  it('숫자만 남긴다', () => {
    expect(normalizePhone('010-1234-5678')).toBe('01012345678')
    expect(normalizePhone(' 010 1234 5678 ')).toBe('01012345678')
    expect(normalizePhone('010.1234.5678')).toBe('01012345678')
  })

  it('+82 로 시작하면 0 으로 바꾼다', () => {
    expect(normalizePhone('+82 10-1234-5678')).toBe('01012345678')
    expect(normalizePhone('821012345678')).toBe('01012345678')
  })

  it('보여 줄 때는 줄표를 넣는다', () => {
    expect(formatPhone('01012345678')).toBe('010-1234-5678')
    expect(formatPhone('0111234567')).toBe('011-123-4567')
    expect(formatPhone('12')).toBe('12')
  })
})

describe('applyInputSchema', () => {
  it('이름과 번호를 정리해 돌려준다', () => {
    const parsed = applyInputSchema.parse({ ...OK, name: '  홍  길동 ' })
    expect(parsed.name).toBe('홍 길동')
    expect(parsed.phone).toBe('01012345678')
    expect(parsed.plotNumber).toBe(27)
  })

  it.each(['02-123-4567', '010-123', '01012345678901', '0121234567', 'abc', ''])(
    '휴대폰 번호가 아니면 거부한다: %s',
    (phone) => {
      const result = applyInputSchema.safeParse({ ...OK, phone })
      expect(result.success).toBe(false)
    }
  )

  it.each(['홍길동27', '홍', '', '홍길동!', '홍길동(대리)', 'a'.repeat(21)])(
    '이름에 숫자·기호가 있거나 길이가 맞지 않으면 거부한다: %s',
    (name) => {
      const result = applyInputSchema.safeParse({ ...OK, name })
      expect(result.success).toBe(false)
    }
  )

  it('영문 이름도 받는다', () => {
    expect(applyInputSchema.parse({ ...OK, name: 'Kim Min' }).name).toBe('Kim Min')
  })

  it('동의하지 않으면 거부한다', () => {
    expect(applyInputSchema.safeParse({ ...OK, termsAgreed: false }).success).toBe(false)
    expect(applyInputSchema.safeParse({ ...OK, privacyAgreed: false }).success).toBe(false)
    const missing: Record<string, unknown> = { ...OK }
    delete missing.privacyAgreed
    expect(applyInputSchema.safeParse(missing).success).toBe(false)
  })

  it.each([0, -1, 1.5, 1000, '27', null])(
    '구획 번호는 1~999의 정수여야 한다: %s',
    (plotNumber) => {
      expect(applyInputSchema.safeParse({ ...OK, plotNumber }).success).toBe(false)
    }
  )

  it('오류는 입력란별 한국어 문장으로 정리된다', () => {
    const result = applyInputSchema.safeParse({
      plotNumber: 27,
      name: '홍',
      phone: '123',
      termsAgreed: false,
      privacyAgreed: true,
    })
    expect(result.success).toBe(false)
    if (result.success) return
    expect(fieldErrors(result.error.issues)).toEqual({
      name: '이름을 두 글자 이상 적어 주세요.',
      phone: '휴대폰 번호를 다시 확인해 주세요. (예: 010-1234-5678)',
      termsAgreed: '이용약관에 동의해 주세요.',
    })
  })
})

describe('altDepositorSchema', () => {
  it.each([
    ['김영희', '김영희'],
    [' 김영희(홍길동) ', '김영희(홍길동)'],
    ['주식회사  여월 27', '주식회사 여월 27'],
    ['', ''],
    ['   ', ''],
  ])('"%s" 를 "%s" 로 받는다', (input, expected) => {
    expect(altDepositorSchema.parse({ altDepositorName: input })).toEqual({
      altDepositorName: expected,
    })
  })

  it.each(['김', '<script>', 'a'.repeat(21)])('"%s" 는 거부한다', (input) => {
    expect(altDepositorSchema.safeParse({ altDepositorName: input }).success).toBe(false)
  })
})

describe('depositorNameFor', () => {
  it('이름(공백 없이) 뒤에 구획 번호를 붙인다', () => {
    expect(depositorNameFor('홍길동', 27)).toBe('홍길동27')
    expect(depositorNameFor('홍 길동', 102)).toBe('홍길동102')
    expect(depositorNameFor('Kim Min', 5)).toBe('KimMin5')
  })
})

describe('상태 글자', () => {
  it('구획 상태마다 글자 하나와 이름이 있다', () => {
    expect(PLOT_STATUS.map((s) => PLOT_STATUS_CODE[s])).toEqual(['A', 'H', 'C', 'B'])
    expect(PLOT_CODE_LABEL).toEqual({
      A: '선택 가능',
      H: '입금 대기',
      C: '확정',
      B: '준비 중',
    })
  })
})
```

`tests/unit/recruitment.test.ts` (새 파일):

```ts
import { describe, expect, it } from 'vitest'

import { recruitmentNotice, recruitmentOf } from '@/lib/recruitment'

const OPENS_AT = '2027-02-01T10:00:00+09:00'
const at = (iso: string) => new Date(iso)

describe('recruitmentOf', () => {
  it('스위치가 켜져 있고 시작 시각이 지나야 접수 중이다', () => {
    expect(
      recruitmentOf({ open: 'true', opensAt: OPENS_AT }, at('2027-02-01T10:00:00+09:00'))
    ).toEqual({ open: true, opensAt: '2027-02-01T01:00:00.000Z' })
  })

  it('시작 1초 전에는 접수 전이다', () => {
    expect(
      recruitmentOf({ open: 'true', opensAt: OPENS_AT }, at('2027-02-01T09:59:59+09:00')).open
    ).toBe(false)
  })

  it('시작 시각이 지났어도 스위치가 꺼져 있으면 닫혀 있다', () => {
    expect(
      recruitmentOf({ open: 'false', opensAt: OPENS_AT }, at('2027-02-02T10:00:00+09:00')).open
    ).toBe(false)
    expect(
      recruitmentOf({ open: undefined, opensAt: OPENS_AT }, at('2027-02-02T10:00:00+09:00')).open
    ).toBe(false)
  })

  it('시작 시각이 없거나 읽을 수 없으면 닫혀 있다', () => {
    const now = at('2027-02-02T10:00:00+09:00')
    expect(recruitmentOf({ open: 'true', opensAt: null }, now)).toEqual({
      open: false,
      opensAt: null,
    })
    expect(recruitmentOf({ open: 'true', opensAt: '2월 1일' }, now)).toEqual({
      open: false,
      opensAt: null,
    })
  })
})

describe('recruitmentNotice', () => {
  it('접수 중이면 안내가 없다', () => {
    expect(
      recruitmentNotice({ open: true, opensAt: '2027-02-01T01:00:00.000Z' }, at(OPENS_AT))
    ).toBeNull()
  })

  it('시작 전이면 시작 시각을 알려 준다', () => {
    expect(
      recruitmentNotice(
        { open: false, opensAt: '2027-02-01T01:00:00.000Z' },
        at('2027-01-20T09:00:00+09:00')
      )
    ).toBe('2월 1일(월) 오전 10시부터 신청할 수 있습니다.')
  })

  it('시작 시각이 지났는데 닫혀 있으면 닫혔다고 알려 준다', () => {
    expect(
      recruitmentNotice(
        { open: false, opensAt: '2027-02-01T01:00:00.000Z' },
        at('2027-02-05T09:00:00+09:00')
      )
    ).toBe('지금은 신청을 받지 않습니다.')
    expect(recruitmentNotice({ open: false, opensAt: null }, at(OPENS_AT))).toBe(
      '지금은 신청을 받지 않습니다.'
    )
  })
})
```

- [x] **Step 2: 실패 확인**

Run: `pnpm test tests/unit/errors.test.ts tests/unit/deadline.test.ts tests/unit/application-schema.test.ts tests/unit/recruitment.test.ts`
Expected: FAIL 4개 파일. `@/lib/deadline`, `@/lib/recruitment`를 찾을 수 없고, `ERRORS`와 `applyInputSchema`가 없다.

- [x] **Step 3: 구현**

`lib/errors.ts` (전체 교체):

```ts
/**
 * 도메인 오류. lib 의 함수가 던지고 API Route 가 HTTP 응답으로 바꾼다 (lib/api.ts).
 * 코드마다 HTTP 상태와 사용자에게 보여 줄 문장이 정해져 있다.
 *
 * 참고: docs/02-design/features/site-renewal-2027.design.md 6.2
 */
export const ERRORS = {
  VALIDATION_FAILED: {
    status: 400,
    message: '입력한 내용을 다시 확인해 주세요.',
  },
  UNAUTHORIZED: { status: 401, message: '로그인이 필요합니다.' },
  RECRUITMENT_CLOSED: { status: 403, message: '지금은 신청을 받지 않습니다.' },
  TOO_MANY_RELEASES: {
    status: 403,
    message: '온라인 신청이 제한됐습니다. 전화 상담 요청을 남겨 주세요.',
  },
  NOT_FOUND: { status: 404, message: '찾을 수 없습니다.' },
  NO_APPLICATION: { status: 404, message: '신청한 구획이 없습니다.' },
  PLOT_TAKEN: { status: 409, message: '방금 다른 분이 먼저 신청했습니다.' },
  ALREADY_APPLIED: { status: 409, message: '이미 신청한 구획이 있습니다.' },
  PHONE_ALREADY_USED: {
    status: 409,
    message:
      '이 번호로 신청한 구획이 있습니다. 다른 계정으로 신청하셨다면 그 계정으로 로그인해 주세요.',
  },
  NOT_PENDING: {
    status: 409,
    message: '입금 대기 중인 신청만 바꿀 수 있습니다.',
  },
  RATE_LIMITED: {
    status: 429,
    message: '요청이 너무 많습니다. 잠시 후 다시 시도해 주세요.',
  },
  INTERNAL_ERROR: {
    status: 500,
    message: '처리하지 못했습니다. 잠시 후 다시 시도해 주세요.',
  },
  BUSY: { status: 503, message: '접속이 많습니다. 잠시 후 다시 눌러 주세요.' },
} as const

export type ErrorCode = keyof typeof ERRORS

export class DomainError extends Error {
  readonly code: ErrorCode
  readonly status: number

  constructor(code: ErrorCode, message?: string) {
    super(message ?? ERRORS[code].message)
    this.name = 'DomainError'
    this.code = code
    this.status = ERRORS[code].status
  }
}
```

`lib/deadline.ts` (새 파일):

```ts
/**
 * 입금 기한과 한국 시각 표기. DB를 모르는 순수 함수다.
 * 한국은 서머타임이 없어 +9시간 고정으로 계산한다.
 *
 * 참고: docs/02-design/features/site-renewal-2027.design.md 6.3
 */
const KST_OFFSET_MS = 9 * 60 * 60 * 1000
const DAY_MS = 24 * 60 * 60 * 1000
const WEEKDAYS = ['일', '월', '화', '수', '목', '금', '토'] as const

/** 입금 기한은 신청일을 포함해 3일째 되는 날의 밤 12시다 */
export const PAYMENT_DAYS = 3

/** 입금 기한. 한국 시각으로 신청일 + 2일의 마지막 순간(23:59:59.999)이다. */
export function paymentDueAt(appliedAt: Date): Date {
  const kstMs = appliedAt.getTime() + KST_OFFSET_MS
  const kstDayStart = Math.floor(kstMs / DAY_MS) * DAY_MS
  return new Date(kstDayStart + PAYMENT_DAYS * DAY_MS - 1 - KST_OFFSET_MS)
}

export function isOverdue(dueAt: Date, now: Date): boolean {
  return now.getTime() > dueAt.getTime()
}

function kstParts(date: Date) {
  const kst = new Date(date.getTime() + KST_OFFSET_MS)
  return {
    month: kst.getUTCMonth() + 1,
    day: kst.getUTCDate(),
    weekday: WEEKDAYS[kst.getUTCDay()],
    hour: kst.getUTCHours(),
    minute: kst.getUTCMinutes(),
  }
}

/** "2월 3일(수)" */
export function formatDateKo(date: Date): string {
  const { month, day, weekday } = kstParts(date)
  return `${month}월 ${day}일(${weekday})`
}

/** "2월 1일(월) 오전 10시", "2월 1일(월) 오후 2시 30분" */
export function formatDateTimeKo(date: Date): string {
  const { hour, minute } = kstParts(date)
  const half = hour < 12 ? '오전' : '오후'
  const hour12 = hour % 12 === 0 ? 12 : hour % 12
  const minutes = minute === 0 ? '' : ` ${minute}분`
  return `${formatDateKo(date)} ${half} ${hour12}시${minutes}`
}

/** 기한 표기: "2월 3일(수) 밤 12시까지" */
export function formatDueKo(dueAt: Date): string {
  return `${formatDateKo(dueAt)} 밤 12시까지`
}

/** 'YYYY-MM-DD'(한국 날짜)를 그 날 0시의 Date 로 바꾼다. 형식이 다르면 null */
export function parseKstDate(ymd: string): Date | null {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(ymd)) return null
  const date = new Date(`${ymd}T00:00:00+09:00`)
  return Number.isNaN(date.getTime()) ? null : date
}
```

`lib/recruitment.ts` (새 파일):

```ts
/**
 * 접수 중인지 판정한다. DB를 모르는 순수 함수라 화면(클라이언트)에서도 쓴다.
 *
 * 접수는 스위치(RECRUITMENT_OPEN)가 켜져 있고 시작 시각(RECRUITMENT_OPENS_AT)이
 * 지났을 때만 받는다. 시작 시각을 읽을 수 없으면 닫힌 것으로 본다.
 *
 * 참고: docs/02-design/features/site-renewal-2027.design.md 4.1, 6.1
 */
import { formatDateTimeKo } from '@/lib/deadline'

export interface Recruitment {
  /** 지금 신청을 받는가 */
  open: boolean
  /** 접수 시작 시각 (ISO). 설정이 없거나 읽을 수 없으면 null */
  opensAt: string | null
}

export function recruitmentOf(
  values: { open?: string | null; opensAt?: string | null },
  now: Date
): Recruitment {
  const opensAtMs = values.opensAt ? Date.parse(values.opensAt) : Number.NaN
  if (!Number.isFinite(opensAtMs)) return { open: false, opensAt: null }
  return {
    open: values.open === 'true' && now.getTime() >= opensAtMs,
    opensAt: new Date(opensAtMs).toISOString(),
  }
}

/** 신청 버튼 자리에 보여 줄 안내. 접수 중이면 null */
export function recruitmentNotice(
  recruitment: Recruitment,
  now: Date
): string | null {
  if (recruitment.open) return null
  if (recruitment.opensAt && now.getTime() < Date.parse(recruitment.opensAt)) {
    return `${formatDateTimeKo(new Date(recruitment.opensAt))}부터 신청할 수 있습니다.`
  }
  return '지금은 신청을 받지 않습니다.'
}
```

`lib/schemas/application.ts` (전체 교체):

```ts
/**
 * 구획·신청 상태 값과 신청 입력 검증. 클라이언트와 서버가 함께 쓴다.
 *
 * 참고: docs/02-design/features/site-renewal-2027.design.md 4장, 6.2, 6.5
 */
import { z } from 'zod'

export const PLOT_STATUS = ['AVAILABLE', 'HELD', 'CONFIRMED', 'BLOCKED'] as const
export type PlotStatus = (typeof PLOT_STATUS)[number]

export const APPLICATION_STATUS = [
  'PENDING_PAYMENT',
  'CONFIRMED',
  'RELEASED',
  'CANCELLED',
] as const
export type ApplicationStatus = (typeof APPLICATION_STATUS)[number]

/** 구획을 잡고 있는 신청 상태. 구획당·회원당·번호당 1건 제약이 이 상태에만 걸린다. */
export const ACTIVE_APPLICATION_STATUS = ['PENDING_PAYMENT', 'CONFIRMED'] as const

export const REFUND_STATUS = ['NONE', 'DUE', 'DONE'] as const
export type RefundStatus = (typeof REFUND_STATUS)[number]

export const PLOT_STATUS_LABEL: Record<PlotStatus, string> = {
  AVAILABLE: '선택 가능',
  HELD: '입금 대기',
  CONFIRMED: '확정',
  BLOCKED: '준비 중',
}

export const APPLICATION_STATUS_LABEL: Record<ApplicationStatus, string> = {
  PENDING_PAYMENT: '입금 대기',
  CONFIRMED: '확정',
  RELEASED: '기한 만료 해제',
  CANCELLED: '취소',
}

/* ─────────────────────────────────────────────────────────
 * 공개 API 가 내보내는 구획 상태 (번호와 글자 하나)
 * ─────────────────────────────────────────────────────── */
export const PLOT_STATUS_CODE = {
  AVAILABLE: 'A',
  HELD: 'H',
  CONFIRMED: 'C',
  BLOCKED: 'B',
} as const satisfies Record<PlotStatus, string>

export type PlotStatusCode = (typeof PLOT_STATUS_CODE)[PlotStatus]

export const PLOT_CODE_LABEL: Record<PlotStatusCode, string> = {
  A: PLOT_STATUS_LABEL.AVAILABLE,
  H: PLOT_STATUS_LABEL.HELD,
  C: PLOT_STATUS_LABEL.CONFIRMED,
  B: PLOT_STATUS_LABEL.BLOCKED,
}

export interface PlotStatusItem {
  n: number
  s: PlotStatusCode
}

/** GET /api/plots/status 의 응답 */
export interface PlotStatusResponse {
  open: boolean
  opensAt: string | null
  plots: PlotStatusItem[]
}

/* ─────────────────────────────────────────────────────────
 * 신청 입력
 * ─────────────────────────────────────────────────────── */
function squeezeSpaces(value: string): string {
  return value.trim().replace(/\s+/g, ' ')
}

/** 숫자만 남긴다. +82 로 시작하면 0 으로 바꾼다 (010-1234-5678 → 01012345678) */
export function normalizePhone(raw: string): string {
  const digits = raw.replace(/\D/g, '')
  if (digits.startsWith('82') && digits.length >= 11) return `0${digits.slice(2)}`
  return digits
}

/** 01012345678 → 010-1234-5678 */
export function formatPhone(digits: string): string {
  const match = /^(\d{3})(\d{3,4})(\d{4})$/.exec(digits)
  return match ? `${match[1]}-${match[2]}-${match[3]}` : digits
}

// 이름에는 숫자를 받지 않는다. 입금자명(이름 + 구획번호)에서 이름과 번호를 나눠야 한다
const NAME_RE = /^[가-힣a-zA-Z]+(?: [가-힣a-zA-Z]+)*$/
const MOBILE_RE = /^01[016789]\d{7,8}$/
const DEPOSITOR_RE = /^[가-힣a-zA-Z0-9 ()]*$/

const nameSchema = z
  .string('이름을 적어 주세요.')
  .transform(squeezeSpaces)
  .pipe(
    z
      .string()
      .min(2, '이름을 두 글자 이상 적어 주세요.')
      .max(20, '이름은 20자까지 적을 수 있습니다.')
      .regex(NAME_RE, '이름은 한글이나 영문으로만 적어 주세요.')
  )

const phoneSchema = z
  .string('휴대폰 번호를 적어 주세요.')
  .transform(normalizePhone)
  .pipe(
    z
      .string()
      .regex(MOBILE_RE, '휴대폰 번호를 다시 확인해 주세요. (예: 010-1234-5678)')
  )

/** POST /api/applications 의 본문 */
export const applyInputSchema = z.object({
  plotNumber: z.number().int().min(1).max(999),
  name: nameSchema,
  phone: phoneSchema,
  termsAgreed: z.literal(true, '이용약관에 동의해 주세요.'),
  privacyAgreed: z.literal(true, '개인정보 수집·이용에 동의해 주세요.'),
})

export type ApplyInput = z.infer<typeof applyInputSchema>

/** POST /api/my/application/depositor 의 본문. 빈 값이면 지운다 */
export const altDepositorSchema = z.object({
  altDepositorName: z
    .string('입금자명을 적어 주세요.')
    .transform(squeezeSpaces)
    .pipe(
      z
        .string()
        .max(20, '입금자명은 20자까지 적을 수 있습니다.')
        .regex(DEPOSITOR_RE, '입금자명은 한글, 영문, 숫자로 적어 주세요.')
        .refine((value) => value.length !== 1, '입금자명을 두 글자 이상 적어 주세요.')
    ),
})

/** 안내하는 입금자명: 이름(공백 없이) + 구획번호. 예: 홍길동27 */
export function depositorNameFor(name: string, plotNumber: number): string {
  return `${name.replace(/\s+/g, '')}${plotNumber}`
}

/** zod 오류를 입력란별 첫 문장으로 정리한다 */
export function fieldErrors(
  issues: readonly { path: readonly PropertyKey[]; message: string }[]
): Record<string, string> {
  const out: Record<string, string> = {}
  for (const issue of issues) {
    const key = issue.path[0]
    if (typeof key === 'string' && !(key in out)) out[key] = issue.message
  }
  return out
}
```

- [x] **Step 4: 통과 확인**

Run: `pnpm test tests/unit`
Expected: PASS. 새 테스트 4개 파일과 앞 단계의 단위 테스트가 모두 통과한다.

Run: `pnpm typecheck`
Expected: 오류 없음.

---

### Task 2: 쓰기 트랜잭션과 시즌 설정 읽기

**Files:**
- Modify: `db/types.ts`, `tests/helpers/test-db.ts`
- Create: `lib/write-tx.ts`, `lib/season.ts`, `tests/db/write-tx.test.ts`, `tests/db/season.test.ts`

**Interfaces:**
- Consumes: `DomainError` (Task 1), `recruitmentOf`, `Recruitment` (Task 1), `SITE_SEASON_YEAR` (`lib/site-data.ts`), `createTestDb` (`tests/helpers/test-db.ts`)
- Produces:
  - `db/types.ts`: `type AppTx` (트랜잭션 안에서 받는 `tx`), `type DbReader` (`db`와 `tx` 어느 쪽이든 받는 타입)
  - `lib/write-tx.ts`: `writeTx<T>(db: AppDb, fn: (tx: AppTx) => Promise<T>, busyTimeoutMs?: number): Promise<T>` (기다리는 시간의 기본값은 5초)
  - `tests/helpers/test-db.ts`: `createTestDb()`가 `{ db, client, url, close }`를 돌려준다. `url`로 같은 파일에 연결을 하나 더 연다
  - `lib/season.ts`: `interface Season { seasonYear: number; recruitment: Recruitment; seasonOpenDate: string | null }`, `readSeason(db: DbReader, now?: Date): Promise<Season>`

- [x] **Step 1: 실패하는 테스트 작성**

먼저 `tests/helpers/test-db.ts`의 `createTestDb()`가 DB 파일의 주소를 함께 돌려주게 한다. 두 군데를 바꾼다.

```ts
  const url = `file:${file}`
  const client = createClient({ url })
```

```ts
  return {
    db,
    client,
    /** 같은 파일에 연결을 하나 더 열 때 쓴다 (서버가 여러 대인 상황) */
    url,
    close() {
```

`tests/db/write-tx.test.ts` (새 파일):

```ts
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { createClient, type Client } from '@libsql/client'
import { eq } from 'drizzle-orm'
import { drizzle } from 'drizzle-orm/libsql'

import * as schema from '@/db/schema'
import { settings } from '@/db/schema'
import type { AppDb, AppTx } from '@/db/types'
import { DomainError } from '@/lib/errors'
import { writeTx } from '@/lib/write-tx'
import { createTestDb } from '@/tests/helpers/test-db'

type Ctx = Awaited<ReturnType<typeof createTestDb>>

const COUNTER = eq(settings.key, 'COUNTER')

/** 읽고, 잠깐 틈을 준 뒤, 1을 더해 쓴다. 끼어들 수 있으면 값을 잃는다 */
async function increment(tx: AppTx): Promise<void> {
  const row = await tx.select().from(settings).where(COUNTER).get()
  await new Promise((resolve) => setTimeout(resolve, 2))
  await tx
    .update(settings)
    .set({ value: String(Number(row?.value) + 1) })
    .where(COUNTER)
}

describe('writeTx', () => {
  let ctx: Ctx
  let extra: Client[]

  beforeEach(async () => {
    ctx = await createTestDb()
    extra = []
    await ctx.db.insert(settings).values({ key: 'COUNTER', value: '0' })
  })

  afterEach(() => {
    for (const client of extra) client.close()
    ctx.close()
  })

  const counter = async () =>
    (await ctx.db.select().from(settings).where(COUNTER).get())?.value

  /** 같은 파일에 붙은 또 하나의 연결. 서버가 한 대 더 있는 상황이다 */
  function anotherServer(): AppDb {
    const client = createClient({ url: ctx.url })
    extra.push(client)
    return drizzle(client, { schema })
  }

  it('동시에 들어온 쓰기 10개를 하나도 잃지 않고 차례로 처리한다', async () => {
    await Promise.all(
      Array.from({ length: 10 }, () => writeTx(ctx.db, increment))
    )

    expect(await counter()).toBe('10')
  })

  it('서버 세 대에서 동시에 써도 하나도 잃지 않는다', async () => {
    const servers = [ctx.db, anotherServer(), anotherServer()]

    await Promise.all(
      Array.from({ length: 12 }, (_, i) => writeTx(servers[i % 3], increment))
    )

    expect(await counter()).toBe('12')
  })

  it('안에서 오류가 나면 되돌리고 그 오류를 그대로 올린다', async () => {
    const boom = new DomainError('PLOT_TAKEN')
    let calls = 0

    await expect(
      writeTx(ctx.db, async (tx) => {
        calls += 1
        await tx.update(settings).set({ value: '99' }).where(COUNTER)
        throw boom
      })
    ).rejects.toBe(boom)

    expect(await counter()).toBe('0')
    // 잠금과 무관한 오류는 다시 시도하지 않는다
    expect(calls).toBe(1)
  })

  it('앞의 쓰기가 실패해도 뒤의 쓰기는 처리한다', async () => {
    const results = await Promise.allSettled([
      writeTx(ctx.db, async () => {
        throw new Error('앞에서 실패')
      }),
      writeTx(ctx.db, increment),
    ])

    expect(results.map((r) => r.status)).toEqual(['rejected', 'fulfilled'])
    expect(await counter()).toBe('1')
  })

  it('결과를 돌려준다', async () => {
    expect(await writeTx(ctx.db, async () => 'done')).toBe('done')
  })

  it('다른 연결이 쓰는 동안 기다리되, 그쪽의 커밋을 막지 않는다', async () => {
    // 다른 연결이 쓰기 잠금을 쥐고 있다
    const holder = await ctx.client.transaction('write')
    const waiting = writeTx(ctx.db, increment)

    await new Promise((resolve) => setTimeout(resolve, 150))
    await holder.execute("UPDATE settings SET value = '5' WHERE key = 'COUNTER'")
    await holder.commit()

    await waiting
    expect(await counter()).toBe('6')
  })

  it('기다리는 시간 안에 잠금이 풀리지 않으면 BUSY 오류를 낸다', async () => {
    const holder = await ctx.client.transaction('write')
    try {
      const started = Date.now()
      const error = await writeTx(ctx.db, increment, 300).catch((e) => e)

      expect(error).toBeInstanceOf(DomainError)
      expect((error as DomainError).code).toBe('BUSY')
      expect(Date.now() - started).toBeGreaterThanOrEqual(300)
    } finally {
      await holder.rollback()
    }
    expect(await counter()).toBe('0')
  })
})
```

`tests/db/season.test.ts` (새 파일):

```ts
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { eq } from 'drizzle-orm'

import { settings } from '@/db/schema'
import { seedSettings } from '@/lib/plot-seed'
import { readSeason } from '@/lib/season'
import { SITE_SEASON_YEAR } from '@/lib/site-data'
import { createTestDb } from '@/tests/helpers/test-db'

type Ctx = Awaited<ReturnType<typeof createTestDb>>

const BEFORE = new Date('2027-01-20T09:00:00+09:00')
const AFTER = new Date('2027-02-01T10:05:00+09:00')

describe('readSeason', () => {
  let ctx: Ctx

  beforeEach(async () => {
    ctx = await createTestDb()
  })

  afterEach(() => ctx.close())

  const set = (key: string, value: string) =>
    ctx.db
      .insert(settings)
      .values({ key, value })
      .onConflictDoUpdate({ target: settings.key, set: { value } })

  it('시드 직후에는 접수가 꺼져 있고 시작 시각은 2월 1일 오전 10시다', async () => {
    await seedSettings(ctx.db)

    expect(await readSeason(ctx.db, AFTER)).toEqual({
      seasonYear: 2027,
      recruitment: { open: false, opensAt: '2027-02-01T01:00:00.000Z' },
      seasonOpenDate: null,
    })
  })

  it('스위치를 켜면 시작 시각부터 접수 중이다', async () => {
    await seedSettings(ctx.db)
    await ctx.db
      .update(settings)
      .set({ value: 'true' })
      .where(eq(settings.key, 'RECRUITMENT_OPEN'))

    expect((await readSeason(ctx.db, BEFORE)).recruitment.open).toBe(false)
    expect((await readSeason(ctx.db, AFTER)).recruitment.open).toBe(true)
  })

  it('설정이 하나도 없으면 도형 파일의 시즌을 쓰고 접수는 닫혀 있다', async () => {
    expect(await readSeason(ctx.db, AFTER)).toEqual({
      seasonYear: SITE_SEASON_YEAR,
      recruitment: { open: false, opensAt: null },
      seasonOpenDate: null,
    })
  })

  it('개장일은 YYYY-MM-DD 일 때만 읽는다', async () => {
    await set('SEASON_OPEN_DATE', '2027-03-06')
    expect((await readSeason(ctx.db, AFTER)).seasonOpenDate).toBe('2027-03-06')

    await set('SEASON_OPEN_DATE', '3월 초')
    expect((await readSeason(ctx.db, AFTER)).seasonOpenDate).toBeNull()
  })

  it('트랜잭션 안에서도 읽는다', async () => {
    await seedSettings(ctx.db)
    const season = await ctx.db.transaction((tx) => readSeason(tx, AFTER))
    expect(season.seasonYear).toBe(2027)
  })
})
```

- [x] **Step 2: 실패 확인**

Run: `pnpm test tests/db/write-tx.test.ts tests/db/season.test.ts`
Expected: FAIL — `@/lib/write-tx`, `@/lib/season`을 찾을 수 없다.

- [x] **Step 3: 구현**

`db/types.ts` (전체 교체):

```ts
import type { ResultSet } from '@libsql/client'
import type { LibSQLDatabase } from 'drizzle-orm/libsql'
import type { BaseSQLiteDatabase } from 'drizzle-orm/sqlite-core'

import type * as schema from '@/db/schema'

/** DB를 인자로 받는 함수가 쓰는 타입. 앱의 db와 테스트용 db가 모두 여기에 맞는다. */
export type AppDb = LibSQLDatabase<typeof schema>

/** 트랜잭션 안에서 받는 tx */
export type AppTx = Parameters<Parameters<AppDb['transaction']>[0]>[0]

/** db 와 tx 어느 쪽이든 받는 타입. 읽기만 하는 함수가 쓴다. */
export type DbReader = BaseSQLiteDatabase<'async', ResultSet, typeof schema>
```

`lib/write-tx.ts` (새 파일):

```ts
/**
 * 쓰기 트랜잭션. DB를 바꾸는 함수는 이것 하나로 감싼다.
 *
 * libSQL 클라이언트의 transaction()은 기본이 쓰기 모드라 BEGIN IMMEDIATE 로 열린다.
 * 쓰기 잠금을 먼저 잡으므로, 읽고 나서 쓰려다 서로 막히는 일이 없다.
 *
 * 잠금이 겹칠 때:
 * - 같은 프로세스 안의 쓰기는 한 줄로 세워 차례로 연다 (잠금 다툼이 생기지 않는다)
 * - 다른 서버나 프로세스가 잠금을 쥐고 있으면 SQLITE_BUSY 가 난다. 잠깐 쉬고 다시 연다.
 *   정해진 시간(기본 5초) 안에 열지 못하면 BUSY 오류(503)를 낸다
 *
 * fn 은 여러 번 불릴 수 있다. DB 밖의 일(메일, 외부 호출)을 안에서 하지 않는다.
 *
 * 참고: docs/02-design/features/site-renewal-2027.design.md 3.2
 */
import type { AppDb, AppTx } from '@/db/types'
import { DomainError } from '@/lib/errors'

/** 잠금을 기다리는 시간. SQLite 의 busy_timeout 과 같은 뜻이다 */
const BUSY_TIMEOUT_MS = 5_000

/** db 마다 앞선 쓰기가 끝나기를 기다리는 줄 */
const queues = new WeakMap<AppDb, Promise<void>>()

function isBusy(error: unknown): boolean {
  let current: unknown = error
  for (let depth = 0; current && depth < 4; depth++) {
    const code = (current as { code?: unknown }).code
    if (typeof code === 'string' && code.startsWith('SQLITE_BUSY')) return true
    current = (current as { cause?: unknown }).cause
  }
  return false
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms))
}

/**
 * 로컬 SQLite 파일(개발, 테스트)에서만 하는 일.
 * 로컬 드라이버는 BEGIN 에 실패한 연결이 읽기 잠금을 쥔 채 남는다. 그러면 잠금을 쥔
 * 쪽의 COMMIT 까지 막혀 양쪽이 다 멈춘다. 실패한 연결을 새로 열어 잠금을 놓는다.
 * (Turso 서버에 붙을 때는 해당하지 않는다.)
 */
async function dropStaleLock(db: AppDb): Promise<void> {
  const client = (
    db as { $client?: { protocol?: string; reconnect?: () => unknown } }
  ).$client
  if (client?.protocol === 'file' && typeof client.reconnect === 'function') {
    await client.reconnect()
  }
}

async function withBusyRetry<T>(
  db: AppDb,
  fn: (tx: AppTx) => Promise<T>,
  busyTimeoutMs: number
): Promise<T> {
  const giveUpAt = Date.now() + busyTimeoutMs
  for (;;) {
    try {
      return await db.transaction(fn)
    } catch (error) {
      if (!isBusy(error)) throw error
      await dropStaleLock(db)
      if (Date.now() >= giveUpAt) throw new DomainError('BUSY')
      // 기다리는 쪽들이 같은 순간에 다시 몰리지 않게 엇갈려 쉰다
      await sleep(5 + Math.random() * 25)
    }
  }
}

export function writeTx<T>(
  db: AppDb,
  fn: (tx: AppTx) => Promise<T>,
  busyTimeoutMs: number = BUSY_TIMEOUT_MS
): Promise<T> {
  const previous = queues.get(db) ?? Promise.resolve()
  const result = previous.then(() => withBusyRetry(db, fn, busyTimeoutMs))
  // 앞의 쓰기가 실패해도 줄은 이어진다
  queues.set(
    db,
    result.then(
      () => undefined,
      () => undefined
    )
  )
  return result
}
```

`lib/season.ts` (새 파일):

```ts
/**
 * 시즌 설정 읽기 (settings 테이블). db 와 트랜잭션 어느 쪽으로도 부를 수 있다.
 *
 *   CURRENT_SEASON_YEAR   '2027'
 *   RECRUITMENT_OPEN      'true' | 'false'
 *   RECRUITMENT_OPENS_AT  '2027-02-01T10:00:00+09:00'
 *   SEASON_OPEN_DATE      '2027-03-06' (개장일. 정해지면 넣는다)
 */
import { inArray } from 'drizzle-orm'

import { settings } from '@/db/schema'
import type { DbReader } from '@/db/types'
import { recruitmentOf, type Recruitment } from '@/lib/recruitment'
import { SITE_SEASON_YEAR } from '@/lib/site-data'

export interface Season {
  seasonYear: number
  recruitment: Recruitment
  /** 개장일 'YYYY-MM-DD'. 정해지지 않았으면 null */
  seasonOpenDate: string | null
}

const KEYS = [
  'CURRENT_SEASON_YEAR',
  'RECRUITMENT_OPEN',
  'RECRUITMENT_OPENS_AT',
  'SEASON_OPEN_DATE',
]

export async function readSeason(
  db: DbReader,
  now: Date = new Date()
): Promise<Season> {
  const rows = await db
    .select({ key: settings.key, value: settings.value })
    .from(settings)
    .where(inArray(settings.key, KEYS))
    .all()
  const values = new Map(rows.map((row) => [row.key, row.value]))

  const year = Number(values.get('CURRENT_SEASON_YEAR'))
  const openDate = values.get('SEASON_OPEN_DATE') ?? ''

  return {
    seasonYear: Number.isInteger(year) && year >= 2000 ? year : SITE_SEASON_YEAR,
    recruitment: recruitmentOf(
      {
        open: values.get('RECRUITMENT_OPEN'),
        opensAt: values.get('RECRUITMENT_OPENS_AT'),
      },
      now
    ),
    seasonOpenDate: /^\d{4}-\d{2}-\d{2}$/.test(openDate) ? openDate : null,
  }
}
```

- [x] **Step 4: 통과 확인**

Run: `pnpm test tests/db/write-tx.test.ts tests/db/season.test.ts`
Expected: PASS (writeTx 7개, readSeason 5개). 여섯 번 되풀이해 돌려도 모두 통과한다.

Run: `pnpm typecheck`
Expected: 오류 없음.

---

### Task 3: 임시 확보와 본인 취소 (`lib/claims.ts`)

이 단계의 핵심이다. 구획과 신청은 항상 한 트랜잭션에서 함께 바뀐다.

**Files:**
- Create: `lib/claims.ts`, `tests/db/claims.test.ts`

**Interfaces:**
- Consumes: `writeTx` (Task 2), `readSeason` (Task 2), `paymentDueAt` (Task 1), `depositorNameFor` (Task 1), `DomainError` (Task 1), `PRICE_PER_PLOT_KRW` (`lib/pricing.ts`), `seedPlots`, `seedSettings` (`lib/plot-seed.ts`)
- Produces (`lib/claims.ts`):
  - `MAX_MISSED_CLAIMS = 2`
  - `interface ClaimInput { userId: string; plotNumber: number; name: string; phone: string }` (이름과 번호는 `applyInputSchema`를 거친 값)
  - `claimPlot(db: AppDb, input: ClaimInput, now?: Date): Promise<{ applicationId: string; plotNumber: number; paymentDueAt: Date }>`
  - `cancelOwnApplication(db: AppDb, userId: string, now?: Date): Promise<{ applicationId: string; plotNumber: number }>`
  - `setAltDepositorName(db: AppDb, userId: string, altName: string | null, now?: Date): Promise<void>`
  - `interface MyApplication { application: Application; zone: number; corp: CorpKey }`
  - `getMyApplication(db: DbReader, userId: string, seasonYear: number): Promise<MyApplication | null>` (살아 있는 신청이 있으면 그것, 없으면 가장 최근 것)
  - `countMissedClaims(db: DbReader, userId: string, seasonYear: number): Promise<number>`
  - `claimConflictOf(error: unknown): DomainError | null`

- [x] **Step 1: 실패하는 테스트 작성**

`tests/db/claims.test.ts` (새 파일):

```ts
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { createClient, type Client } from '@libsql/client'
import { eq } from 'drizzle-orm'
import { drizzle } from 'drizzle-orm/libsql'

import * as schema from '@/db/schema'
import { applications, auditLogs, plots, settings, users } from '@/db/schema'
import type { AppDb } from '@/db/types'
import {
  MAX_MISSED_CLAIMS,
  cancelOwnApplication,
  claimConflictOf,
  claimPlot,
  countMissedClaims,
  getMyApplication,
  setAltDepositorName,
} from '@/lib/claims'
import { DomainError } from '@/lib/errors'
import { seedPlots, seedSettings } from '@/lib/plot-seed'
import { createTestDb } from '@/tests/helpers/test-db'

type Ctx = Awaited<ReturnType<typeof createTestDb>>

/** 접수 시작(2/1 오전 10시) 5분 뒤 */
const NOW = new Date('2027-02-01T10:05:00+09:00')
const LATER = new Date('2027-02-01T11:00:00+09:00')
const DUE = '2027-02-03T14:59:59.999Z'

/** n번 회원의 신청 입력. 회원마다 휴대폰 번호가 다르다 */
function claim(n: number, plotNumber = 1, over: { phone?: string; name?: string } = {}) {
  return {
    userId: `user-${n}`,
    plotNumber,
    name: '홍길동',
    phone: `0101000${String(n).padStart(4, '0')}`,
    ...over,
  }
}

async function codeOf(promise: Promise<unknown>): Promise<string> {
  try {
    await promise
  } catch (error) {
    return error instanceof DomainError ? error.code : `다른 오류: ${String(error)}`
  }
  return '성공'
}

describe('임시 확보와 본인 취소', () => {
  let ctx: Ctx
  let extra: Client[]

  beforeEach(async () => {
    ctx = await createTestDb()
    extra = []
    await seedPlots(ctx.db)
    await seedSettings(ctx.db)
    await ctx.db
      .update(settings)
      .set({ value: 'true' })
      .where(eq(settings.key, 'RECRUITMENT_OPEN'))
    await ctx.db.insert(users).values(
      Array.from({ length: 12 }, (_, i) => ({
        id: `user-${i + 1}`,
        provider: 'kakao' as const,
        providerAccountId: `k-${i + 1}`,
      }))
    )
  })

  afterEach(() => {
    for (const client of extra) client.close()
    ctx.close()
  })

  /** 같은 파일에 붙은 또 하나의 연결. 서버가 한 대 더 있는 상황이다 */
  function anotherServer(): AppDb {
    const client = createClient({ url: ctx.url })
    extra.push(client)
    return drizzle(client, { schema })
  }

  const plotOf = async (plotNumber: number) => {
    const row = await ctx.db
      .select()
      .from(plots)
      .where(eq(plots.plotNumber, plotNumber))
      .get()
    if (!row) throw new Error(`구획 ${plotNumber} 없음`)
    return row
  }
  const appsOf = (userId: string) =>
    ctx.db.select().from(applications).where(eq(applications.userId, userId)).all()
  const allApps = () => ctx.db.select().from(applications).all()

  /** 4단계의 일괄 해제가 하는 일을 흉내 낸다 */
  async function release(userId: string) {
    const app = (await appsOf(userId)).find((a) => a.status === 'PENDING_PAYMENT')
    if (!app) throw new Error('입금 대기 신청 없음')
    await ctx.db
      .update(applications)
      .set({ status: 'RELEASED', releasedAt: LATER })
      .where(eq(applications.id, app.id))
    await ctx.db
      .update(plots)
      .set({ status: 'AVAILABLE', applicationId: null })
      .where(eq(plots.id, app.plotId))
  }

  describe('claimPlot', () => {
    it('구획이 입금 대기로 바뀌고 신청이 생긴다', async () => {
      const result = await claimPlot(ctx.db, claim(1, 27), NOW)

      expect(result.plotNumber).toBe(27)
      expect(result.paymentDueAt.toISOString()).toBe(DUE)

      const plot = await plotOf(27)
      expect(plot.status).toBe('HELD')
      expect(plot.applicationId).toBe(result.applicationId)

      const [app] = await appsOf('user-1')
      expect(app).toMatchObject({
        id: result.applicationId,
        seasonYear: 2027,
        plotId: plot.id,
        plotNumber: 27,
        applicantName: '홍길동',
        applicantPhone: '01010000001',
        amountKrw: 100_000,
        depositorName: '홍길동27',
        altDepositorName: null,
        status: 'PENDING_PAYMENT',
        refundStatus: 'NONE',
        createdVia: 'WEB',
      })
      expect(app.paymentDueAt.toISOString()).toBe(DUE)
      expect(app.termsAgreedAt).toEqual(NOW)
      expect(app.privacyAgreedAt).toEqual(NOW)
      expect(app.createdAt).toEqual(NOW)
    })

    it('변경 기록을 남기되 이름과 번호는 적지 않는다', async () => {
      const result = await claimPlot(ctx.db, claim(1, 27), NOW)

      const logs = await ctx.db.select().from(auditLogs).all()
      expect(logs).toHaveLength(1)
      expect(logs[0]).toMatchObject({
        action: 'CLAIM_PLOT',
        targetType: 'Application',
        targetId: result.applicationId,
        actor: 'user:user-1',
      })
      expect(JSON.parse(logs[0].payload ?? '{}')).toEqual({ plotNumber: 27 })
    })

    it('같은 구획에 10명이 동시에 신청하면 1명만 성공한다', async () => {
      const codes = await Promise.all(
        Array.from({ length: 10 }, (_, i) =>
          codeOf(claimPlot(ctx.db, claim(i + 1, 1), NOW))
        )
      )

      expect(codes.filter((c) => c === '성공')).toHaveLength(1)
      expect(codes.filter((c) => c === 'PLOT_TAKEN')).toHaveLength(9)

      const apps = await allApps()
      expect(apps).toHaveLength(1)
      const plot = await plotOf(1)
      expect(plot.status).toBe('HELD')
      expect(plot.applicationId).toBe(apps[0].id)
    })

    it('서버 세 대로 나뉘어 들어와도 같은 구획은 1명만 잡는다', async () => {
      const servers = [ctx.db, anotherServer(), anotherServer()]

      const codes = await Promise.all(
        Array.from({ length: 10 }, (_, i) =>
          codeOf(claimPlot(servers[i % 3], claim(i + 1, 1), NOW))
        )
      )

      expect(codes.filter((c) => c === '성공')).toHaveLength(1)
      expect(codes.filter((c) => c === 'PLOT_TAKEN')).toHaveLength(9)
      expect(await allApps()).toHaveLength(1)
      expect((await plotOf(1)).status).toBe('HELD')
    })

    it('한 회원이 두 구획을 동시에 신청해도 하나만 잡힌다', async () => {
      const codes = await Promise.all([
        codeOf(claimPlot(ctx.db, claim(1, 1), NOW)),
        codeOf(claimPlot(ctx.db, claim(1, 2), NOW)),
      ])

      expect([...codes].sort()).toEqual(['ALREADY_APPLIED', '성공'])
      expect(await allApps()).toHaveLength(1)
      const held = [await plotOf(1), await plotOf(2)].filter((p) => p.status === 'HELD')
      expect(held).toHaveLength(1)
    })

    it('이미 신청한 회원은 다른 구획을 신청할 수 없고 그 구획은 그대로다', async () => {
      await claimPlot(ctx.db, claim(1, 1), NOW)

      // 같은 번호로 다시 신청해도, 번호를 바꿔도 "이미 신청"이다
      expect(await codeOf(claimPlot(ctx.db, claim(1, 2), LATER))).toBe('ALREADY_APPLIED')
      expect(
        await codeOf(claimPlot(ctx.db, claim(1, 2, { phone: '01099990000' }), LATER))
      ).toBe('ALREADY_APPLIED')

      expect((await plotOf(2)).status).toBe('AVAILABLE')
      expect(await allApps()).toHaveLength(1)
    })

    it('다른 회원이 같은 휴대폰 번호로 신청하면 막고, 잡았던 구획을 되돌린다', async () => {
      await claimPlot(ctx.db, claim(1, 1), NOW)

      const code = await codeOf(
        claimPlot(ctx.db, claim(2, 2, { phone: claim(1).phone }), LATER)
      )

      expect(code).toBe('PHONE_ALREADY_USED')
      const plot = await plotOf(2)
      expect(plot.status).toBe('AVAILABLE')
      expect(plot.applicationId).toBeNull()
      expect(await appsOf('user-2')).toHaveLength(0)
    })

    it('접수 시작 전에는 신청할 수 없다', async () => {
      const before = new Date('2027-02-01T09:59:59+09:00')
      expect(await codeOf(claimPlot(ctx.db, claim(1, 1), before))).toBe(
        'RECRUITMENT_CLOSED'
      )
      expect((await plotOf(1)).status).toBe('AVAILABLE')
    })

    it('접수가 꺼져 있으면 신청할 수 없다', async () => {
      await ctx.db
        .update(settings)
        .set({ value: 'false' })
        .where(eq(settings.key, 'RECRUITMENT_OPEN'))
      expect(await codeOf(claimPlot(ctx.db, claim(1, 1), NOW))).toBe(
        'RECRUITMENT_CLOSED'
      )
    })

    it('없는 구획 번호는 NOT_FOUND', async () => {
      expect(await codeOf(claimPlot(ctx.db, claim(1, 999), NOW))).toBe('NOT_FOUND')
      expect(await allApps()).toHaveLength(0)
    })

    it('준비 중이거나 확정된 구획은 잡을 수 없다', async () => {
      await ctx.db
        .update(plots)
        .set({ status: 'BLOCKED' })
        .where(eq(plots.plotNumber, 3))
      await ctx.db
        .update(plots)
        .set({ status: 'CONFIRMED' })
        .where(eq(plots.plotNumber, 4))

      expect(await codeOf(claimPlot(ctx.db, claim(1, 3), NOW))).toBe('PLOT_TAKEN')
      expect(await codeOf(claimPlot(ctx.db, claim(1, 4), NOW))).toBe('PLOT_TAKEN')
      expect((await plotOf(3)).status).toBe('BLOCKED')
      expect((await plotOf(4)).status).toBe('CONFIRMED')
    })
  })

  describe('cancelOwnApplication', () => {
    it('취소하면 구획이 바로 풀려 다른 사람이 신청할 수 있다', async () => {
      const first = await claimPlot(ctx.db, claim(1, 5), NOW)

      const result = await cancelOwnApplication(ctx.db, 'user-1', LATER)

      expect(result).toEqual({ applicationId: first.applicationId, plotNumber: 5 })
      const plot = await plotOf(5)
      expect(plot.status).toBe('AVAILABLE')
      expect(plot.applicationId).toBeNull()
      const [app] = await appsOf('user-1')
      expect(app.status).toBe('CANCELLED')
      expect(app.cancelledBy).toBe('USER')
      expect(app.cancelledAt).toEqual(LATER)
      expect(app.refundStatus).toBe('NONE')

      expect(await codeOf(claimPlot(ctx.db, claim(2, 5), LATER))).toBe('성공')
    })

    it('취소도 변경 기록에 남는다', async () => {
      await claimPlot(ctx.db, claim(1, 5), NOW)
      await cancelOwnApplication(ctx.db, 'user-1', LATER)

      const logs = await ctx.db.select().from(auditLogs).all()
      expect(logs.map((l) => l.action)).toEqual(['CLAIM_PLOT', 'CANCEL_APPLICATION'])
      expect(logs[1].actor).toBe('user:user-1')
    })

    it('신청이 없는 회원이 부르면 NO_APPLICATION 이고 남의 신청은 그대로다', async () => {
      await claimPlot(ctx.db, claim(1, 5), NOW)

      expect(await codeOf(cancelOwnApplication(ctx.db, 'user-2', LATER))).toBe(
        'NO_APPLICATION'
      )

      expect((await appsOf('user-1'))[0].status).toBe('PENDING_PAYMENT')
      expect((await plotOf(5)).status).toBe('HELD')
    })

    it('확정된 신청은 본인이 취소할 수 없다', async () => {
      const { applicationId } = await claimPlot(ctx.db, claim(1, 5), NOW)
      await ctx.db
        .update(applications)
        .set({ status: 'CONFIRMED', confirmedAt: LATER })
        .where(eq(applications.id, applicationId))
      await ctx.db
        .update(plots)
        .set({ status: 'CONFIRMED' })
        .where(eq(plots.plotNumber, 5))

      expect(await codeOf(cancelOwnApplication(ctx.db, 'user-1', LATER))).toBe(
        'NOT_PENDING'
      )
      expect((await plotOf(5)).status).toBe('CONFIRMED')
    })

    it('취소한 뒤 같은 번호로 다시 신청할 수 있다', async () => {
      await claimPlot(ctx.db, claim(1, 5), NOW)
      await cancelOwnApplication(ctx.db, 'user-1', LATER)

      expect(await codeOf(claimPlot(ctx.db, claim(1, 6), LATER))).toBe('성공')
      expect(await appsOf('user-1')).toHaveLength(2)
    })
  })

  describe('두 번 놓치면 온라인 재신청을 막는다', () => {
    it('본인 취소 한 번, 해제 한 번이면 세 번째 신청은 TOO_MANY_RELEASES', async () => {
      expect(MAX_MISSED_CLAIMS).toBe(2)

      await claimPlot(ctx.db, claim(1, 1), NOW)
      await cancelOwnApplication(ctx.db, 'user-1', LATER)
      expect(await countMissedClaims(ctx.db, 'user-1', 2027)).toBe(1)

      await claimPlot(ctx.db, claim(1, 2), LATER)
      await release('user-1')
      expect(await countMissedClaims(ctx.db, 'user-1', 2027)).toBe(2)

      expect(await codeOf(claimPlot(ctx.db, claim(1, 3), LATER))).toBe(
        'TOO_MANY_RELEASES'
      )
      expect((await plotOf(3)).status).toBe('AVAILABLE')
    })

    it('운영자가 한 취소는 세지 않는다', async () => {
      for (const plotNumber of [1, 2]) {
        const { applicationId } = await claimPlot(ctx.db, claim(1, plotNumber), NOW)
        await ctx.db
          .update(applications)
          .set({ status: 'CANCELLED', cancelledBy: 'ADMIN', cancelledAt: LATER })
          .where(eq(applications.id, applicationId))
        await ctx.db
          .update(plots)
          .set({ status: 'AVAILABLE', applicationId: null })
          .where(eq(plots.plotNumber, plotNumber))
      }

      expect(await countMissedClaims(ctx.db, 'user-1', 2027)).toBe(0)
      expect(await codeOf(claimPlot(ctx.db, claim(1, 3), LATER))).toBe('성공')
    })

    it('다른 회원의 횟수와는 상관없다', async () => {
      await claimPlot(ctx.db, claim(1, 1), NOW)
      await cancelOwnApplication(ctx.db, 'user-1', LATER)
      await claimPlot(ctx.db, claim(1, 1), LATER)
      await cancelOwnApplication(ctx.db, 'user-1', LATER)

      expect(await codeOf(claimPlot(ctx.db, claim(2, 1), LATER))).toBe('성공')
    })
  })

  describe('setAltDepositorName', () => {
    it('실제 입금자명을 적고 지울 수 있다', async () => {
      await claimPlot(ctx.db, claim(1, 5), NOW)

      await setAltDepositorName(ctx.db, 'user-1', '김영희', LATER)
      expect((await appsOf('user-1'))[0].altDepositorName).toBe('김영희')

      await setAltDepositorName(ctx.db, 'user-1', null, LATER)
      expect((await appsOf('user-1'))[0].altDepositorName).toBeNull()
    })

    it('변경 기록에 이름은 남기지 않는다', async () => {
      await claimPlot(ctx.db, claim(1, 5), NOW)
      await setAltDepositorName(ctx.db, 'user-1', '김영희', LATER)

      const logs = await ctx.db.select().from(auditLogs).all()
      expect(logs[1].action).toBe('SET_ALT_DEPOSITOR')
      expect(logs[1].payload).not.toContain('김영희')
    })

    it('신청이 없으면 NO_APPLICATION, 확정 뒤에는 NOT_PENDING', async () => {
      expect(await codeOf(setAltDepositorName(ctx.db, 'user-1', '김영희', LATER))).toBe(
        'NO_APPLICATION'
      )

      const { applicationId } = await claimPlot(ctx.db, claim(1, 5), NOW)
      await ctx.db
        .update(applications)
        .set({ status: 'CONFIRMED' })
        .where(eq(applications.id, applicationId))

      expect(await codeOf(setAltDepositorName(ctx.db, 'user-1', '김영희', LATER))).toBe(
        'NOT_PENDING'
      )
    })
  })

  describe('getMyApplication', () => {
    it('신청이 없으면 null', async () => {
      expect(await getMyApplication(ctx.db, 'user-1', 2027)).toBeNull()
    })

    it('구획의 밭 번호와 법인을 함께 돌려준다', async () => {
      await claimPlot(ctx.db, claim(1, 100), NOW)

      const mine = await getMyApplication(ctx.db, 'user-1', 2027)
      expect(mine?.application.plotNumber).toBe(100)
      expect(mine?.zone).toBe(8)
      expect(mine?.corp).toBe('KJFARM')
    })

    it('취소한 신청과 새 신청이 있으면 살아 있는 신청을 돌려준다', async () => {
      await claimPlot(ctx.db, claim(1, 1), NOW)
      await cancelOwnApplication(ctx.db, 'user-1', NOW)
      // 같은 시각에 만들어도 살아 있는 쪽이 먼저다
      await claimPlot(ctx.db, claim(1, 2), NOW)

      const mine = await getMyApplication(ctx.db, 'user-1', 2027)
      expect(mine?.application.plotNumber).toBe(2)
      expect(mine?.application.status).toBe('PENDING_PAYMENT')
    })

    it('살아 있는 신청이 없으면 가장 최근 것을 돌려준다', async () => {
      await claimPlot(ctx.db, claim(1, 1), NOW)
      await cancelOwnApplication(ctx.db, 'user-1', NOW)
      await claimPlot(ctx.db, claim(1, 2), NOW)
      await cancelOwnApplication(ctx.db, 'user-1', NOW)

      const mine = await getMyApplication(ctx.db, 'user-1', 2027)
      expect(mine?.application.plotNumber).toBe(2)
      expect(mine?.application.status).toBe('CANCELLED')
    })

    it('남의 신청은 보이지 않는다', async () => {
      await claimPlot(ctx.db, claim(1, 1), NOW)
      expect(await getMyApplication(ctx.db, 'user-2', 2027)).toBeNull()
    })
  })

  describe('claimConflictOf', () => {
    const base = {
      seasonYear: 2027,
      plotNumber: 1,
      applicantName: '홍길동',
      amountKrw: 100_000,
      depositorName: '홍길동1',
      paymentDueAt: new Date(DUE),
    }

    async function violation(
      first: { userId: string; plotId: string; applicantPhone: string },
      second: { userId: string; plotId: string; applicantPhone: string }
    ): Promise<unknown> {
      await ctx.db.insert(applications).values({ id: 'app-1', ...base, ...first })
      return ctx.db
        .insert(applications)
        .values({ id: 'app-2', ...base, ...second })
        .then(
          () => null,
          (error: unknown) => error
        )
    }

    it('회원 인덱스에 걸리면 ALREADY_APPLIED', async () => {
      const error = await violation(
        { userId: 'user-1', plotId: 'p1', applicantPhone: '01010000001' },
        { userId: 'user-1', plotId: 'p2', applicantPhone: '01010000002' }
      )
      expect(claimConflictOf(error)?.code).toBe('ALREADY_APPLIED')
    })

    it('휴대폰 번호 인덱스에 걸리면 PHONE_ALREADY_USED', async () => {
      const error = await violation(
        { userId: 'user-1', plotId: 'p1', applicantPhone: '01010000001' },
        { userId: 'user-2', plotId: 'p2', applicantPhone: '01010000001' }
      )
      expect(claimConflictOf(error)?.code).toBe('PHONE_ALREADY_USED')
    })

    it('구획 인덱스에 걸리면 PLOT_TAKEN', async () => {
      const error = await violation(
        { userId: 'user-1', plotId: 'p1', applicantPhone: '01010000001' },
        { userId: 'user-2', plotId: 'p1', applicantPhone: '01010000002' }
      )
      expect(claimConflictOf(error)?.code).toBe('PLOT_TAKEN')
    })

    it('다른 오류는 null', () => {
      expect(claimConflictOf(new Error('연결이 끊겼습니다'))).toBeNull()
      expect(claimConflictOf(null)).toBeNull()
    })
  })
})
```

- [x] **Step 2: 실패 확인**

Run: `pnpm test tests/db/claims.test.ts`
Expected: FAIL — `@/lib/claims`를 찾을 수 없다.

- [x] **Step 3: 구현**

`lib/claims.ts` (새 파일):

```ts
/**
 * 임시 확보, 본인 취소, 실제 입금자명. 구획과 신청은 항상 한 트랜잭션에서 함께 바뀐다.
 *
 *   신청     구획 AVAILABLE → HELD     신청 (없음) → PENDING_PAYMENT
 *   본인취소 구획 HELD → AVAILABLE     신청 PENDING_PAYMENT → CANCELLED (USER)
 *
 * 구획은 조건부 UPDATE(WHERE status = 'AVAILABLE')로 잡는다. 0행이면 다른 사람이 먼저다.
 * 회원당·번호당 1건은 applications 의 부분 유니크 인덱스가 한 번 더 막는다.
 *
 * 참고: docs/02-design/features/site-renewal-2027.design.md 3.2, 4.2, 6.2, 6.4
 */
import { createId } from '@paralleldrive/cuid2'
import { and, desc, eq, sql } from 'drizzle-orm'

import { applications, auditLogs, plots, type Application } from '@/db/schema'
import type { AppDb, DbReader } from '@/db/types'
import type { CorpKey } from '@/lib/corps'
import { paymentDueAt } from '@/lib/deadline'
import { DomainError } from '@/lib/errors'
import { PRICE_PER_PLOT_KRW } from '@/lib/pricing'
import { depositorNameFor } from '@/lib/schemas/application'
import { readSeason } from '@/lib/season'
import { writeTx } from '@/lib/write-tx'

/** 해제와 본인 취소가 이 횟수에 이르면 온라인 재신청을 막는다 */
export const MAX_MISSED_CLAIMS = 2

export interface ClaimInput {
  userId: string
  plotNumber: number
  /** applyInputSchema 를 거친 이름 */
  name: string
  /** 숫자만 남긴 휴대폰 번호 */
  phone: string
}

export interface ClaimResult {
  applicationId: string
  plotNumber: number
  paymentDueAt: Date
}

export interface MyApplication {
  application: Application
  zone: number
  corp: CorpKey
}

interface ActiveApplication {
  id: string
  status: Application['status']
  plotId: string
  plotNumber: number
}

/** 이 회원의 이번 시즌 신청 내력: 살아 있는 신청과 놓친 횟수 */
async function historyOf(
  db: DbReader,
  userId: string,
  seasonYear: number
): Promise<{ active: ActiveApplication | null; missed: number }> {
  const rows = await db
    .select({
      id: applications.id,
      status: applications.status,
      cancelledBy: applications.cancelledBy,
      plotId: applications.plotId,
      plotNumber: applications.plotNumber,
    })
    .from(applications)
    .where(
      and(eq(applications.seasonYear, seasonYear), eq(applications.userId, userId))
    )
    .all()

  let active: ActiveApplication | null = null
  let missed = 0
  for (const row of rows) {
    if (row.status === 'PENDING_PAYMENT' || row.status === 'CONFIRMED') {
      active = row
    } else if (row.status === 'RELEASED' || row.cancelledBy === 'USER') {
      // 운영자가 한 취소는 세지 않는다
      missed += 1
    }
  }
  return { active, missed }
}

function auditRow(
  action: string,
  applicationId: string,
  userId: string,
  payload: Record<string, unknown>,
  now: Date
) {
  return {
    id: createId(),
    action,
    targetType: 'Application',
    targetId: applicationId,
    payload: JSON.stringify(payload),
    actor: `user:${userId}`,
    createdAt: now,
  }
}

function errorText(error: unknown): string {
  const parts: string[] = []
  let current: unknown = error
  for (let depth = 0; current && depth < 4; depth++) {
    const message = (current as { message?: unknown }).message
    if (typeof message === 'string') parts.push(message)
    current = (current as { cause?: unknown }).cause
  }
  return parts.join('\n')
}

/** 신청을 넣다가 유니크 인덱스에 걸린 오류를 신청 오류로 바꾼다. 다른 오류면 null */
export function claimConflictOf(error: unknown): DomainError | null {
  const text = errorText(error)
  if (!text.includes('UNIQUE constraint failed')) return null
  if (text.includes('applications.user_id')) return new DomainError('ALREADY_APPLIED')
  if (text.includes('applications.applicant_phone')) {
    return new DomainError('PHONE_ALREADY_USED')
  }
  if (text.includes('applications.plot_id')) return new DomainError('PLOT_TAKEN')
  return null
}

/**
 * 구획을 임시 확보한다. 입금 기한까지 이 회원의 자리다.
 *
 * 오류: RECRUITMENT_CLOSED, ALREADY_APPLIED, TOO_MANY_RELEASES, PLOT_TAKEN,
 *       NOT_FOUND, PHONE_ALREADY_USED
 */
export async function claimPlot(
  db: AppDb,
  input: ClaimInput,
  now: Date = new Date()
): Promise<ClaimResult> {
  return writeTx(db, async (tx) => {
    const season = await readSeason(tx, now)
    if (!season.recruitment.open) throw new DomainError('RECRUITMENT_CLOSED')
    const { seasonYear } = season

    const history = await historyOf(tx, input.userId, seasonYear)
    if (history.active) throw new DomainError('ALREADY_APPLIED')
    if (history.missed >= MAX_MISSED_CLAIMS) {
      throw new DomainError('TOO_MANY_RELEASES')
    }

    const samePlot = and(
      eq(plots.seasonYear, seasonYear),
      eq(plots.plotNumber, input.plotNumber)
    )
    const applicationId = createId()
    const held = await tx
      .update(plots)
      .set({ status: 'HELD', applicationId, updatedAt: now })
      .where(and(samePlot, eq(plots.status, 'AVAILABLE')))
      .returning({ id: plots.id })
    if (held.length === 0) {
      const exists = await tx.select({ id: plots.id }).from(plots).where(samePlot).get()
      throw exists
        ? new DomainError('PLOT_TAKEN')
        : new DomainError('NOT_FOUND', '없는 구획입니다.')
    }

    const dueAt = paymentDueAt(now)
    try {
      await tx.insert(applications).values({
        id: applicationId,
        seasonYear,
        userId: input.userId,
        plotId: held[0].id,
        plotNumber: input.plotNumber,
        applicantName: input.name,
        applicantPhone: input.phone,
        amountKrw: PRICE_PER_PLOT_KRW,
        depositorName: depositorNameFor(input.name, input.plotNumber),
        status: 'PENDING_PAYMENT',
        paymentDueAt: dueAt,
        createdVia: 'WEB',
        termsAgreedAt: now,
        privacyAgreedAt: now,
        createdAt: now,
      })
    } catch (error) {
      // 여기서 던지면 트랜잭션이 되돌려져 위에서 잡은 구획도 풀린다
      throw claimConflictOf(error) ?? error
    }

    await tx
      .insert(auditLogs)
      .values(
        auditRow(
          'CLAIM_PLOT',
          applicationId,
          input.userId,
          { plotNumber: input.plotNumber },
          now
        )
      )

    return { applicationId, plotNumber: input.plotNumber, paymentDueAt: dueAt }
  })
}

/**
 * 입금 전의 내 신청을 취소한다. 구획이 바로 풀린다.
 * 신청을 고르는 기준은 회원 ID뿐이다. 남의 신청에는 닿지 않는다.
 *
 * 오류: NO_APPLICATION, NOT_PENDING
 */
export async function cancelOwnApplication(
  db: AppDb,
  userId: string,
  now: Date = new Date()
): Promise<{ applicationId: string; plotNumber: number }> {
  return writeTx(db, async (tx) => {
    const { seasonYear } = await readSeason(tx, now)
    const { active } = await historyOf(tx, userId, seasonYear)
    if (!active) throw new DomainError('NO_APPLICATION')
    if (active.status !== 'PENDING_PAYMENT') throw new DomainError('NOT_PENDING')

    const cancelled = await tx
      .update(applications)
      .set({ status: 'CANCELLED', cancelledAt: now, cancelledBy: 'USER' })
      .where(
        and(
          eq(applications.id, active.id),
          eq(applications.status, 'PENDING_PAYMENT')
        )
      )
      .returning({ id: applications.id })
    if (cancelled.length === 0) throw new DomainError('NOT_PENDING')

    await tx
      .update(plots)
      .set({ status: 'AVAILABLE', applicationId: null, updatedAt: now })
      .where(
        and(
          eq(plots.id, active.plotId),
          eq(plots.status, 'HELD'),
          eq(plots.applicationId, active.id)
        )
      )

    await tx
      .insert(auditLogs)
      .values(
        auditRow(
          'CANCEL_APPLICATION',
          active.id,
          userId,
          { plotNumber: active.plotNumber },
          now
        )
      )

    return { applicationId: active.id, plotNumber: active.plotNumber }
  })
}

/**
 * "다른 이름으로 입금했어요". 다음 입금 대조부터 이 이름으로도 찾는다. null 이면 지운다.
 *
 * 오류: NO_APPLICATION, NOT_PENDING
 */
export async function setAltDepositorName(
  db: AppDb,
  userId: string,
  altName: string | null,
  now: Date = new Date()
): Promise<void> {
  await writeTx(db, async (tx) => {
    const { seasonYear } = await readSeason(tx, now)
    const { active } = await historyOf(tx, userId, seasonYear)
    if (!active) throw new DomainError('NO_APPLICATION')
    if (active.status !== 'PENDING_PAYMENT') throw new DomainError('NOT_PENDING')

    await tx
      .update(applications)
      .set({ altDepositorName: altName })
      .where(
        and(
          eq(applications.id, active.id),
          eq(applications.status, 'PENDING_PAYMENT')
        )
      )

    // 이름은 기록에 남기지 않는다
    await tx
      .insert(auditLogs)
      .values(
        auditRow(
          'SET_ALT_DEPOSITOR',
          active.id,
          userId,
          { set: altName !== null },
          now
        )
      )
  })
}

/** 이번 시즌에 놓친 횟수 (해제 + 본인 취소) */
export async function countMissedClaims(
  db: DbReader,
  userId: string,
  seasonYear: number
): Promise<number> {
  return (await historyOf(db, userId, seasonYear)).missed
}

/** '내 텃밭'에 보여 줄 신청. 살아 있는 신청이 있으면 그것, 없으면 가장 최근 것 */
export async function getMyApplication(
  db: DbReader,
  userId: string,
  seasonYear: number
): Promise<MyApplication | null> {
  const row = await db
    .select({ application: applications, zone: plots.zone, corp: plots.corp })
    .from(applications)
    .innerJoin(plots, eq(plots.id, applications.plotId))
    .where(
      and(eq(applications.seasonYear, seasonYear), eq(applications.userId, userId))
    )
    .orderBy(
      sql`case when ${applications.status} in ('PENDING_PAYMENT','CONFIRMED') then 0 else 1 end`,
      desc(applications.createdAt),
      desc(sql`${applications}.rowid`)
    )
    .limit(1)
    .get()
  return row ?? null
}
```

- [x] **Step 4: 통과 확인**

Run: `pnpm test tests/db/claims.test.ts`
Expected: PASS (31개). "같은 구획에 10명이 동시에 신청하면 1명만 성공한다"와 "서버 세 대로 나뉘어 들어와도 같은 구획은 1명만 잡는다"가 통과한다.

동시성 테스트가 우연히 통과한 것이 아닌지 다섯 번 더 돌려 본다.

Run: `for i in 1 2 3 4 5; do pnpm vitest run tests/db/claims.test.ts tests/db/write-tx.test.ts 2>&1 | grep -E "Tests|failed"; done`
Expected: 다섯 번 모두 `Tests  38 passed (38)`.

Run: `pnpm typecheck`
Expected: 오류 없음.

---

### Task 4: 구획 상태 조회와 가까운 빈 구획

**Files:**
- Modify: `lib/site-data.ts`
- Create: `lib/plot-status.ts`, `tests/unit/site-geometry.test.ts`, `tests/db/plot-status.test.ts`

**Interfaces:**
- Consumes: `readSeason` (Task 2), `PLOT_STATUS_CODE`, `PlotStatusItem`, `PlotStatusResponse` (Task 1), `claimPlot` (Task 3, 테스트에서)
- Produces:
  - `lib/site-data.ts`: `interface SiteZone { zone: number; name: string; parcel: string }`, `SITE_ZONES: SiteZone[]`, `SITE_BOUNDS: [LngLat, LngLat]` ([[서, 남], [동, 북]]), `SITE_CENTER: LngLat`, `sitePlot(plotNumber: number): SitePlot | undefined`, `plotCenter(plot: SitePlot): LngLat`, `nearestPlotNumbers(from: number, candidates: readonly number[], count: number): number[]`, `parsePlotParam(raw: unknown): number | null`, `parsePlotListParam(raw: unknown, max?: number): number[]`
  - `lib/plot-status.ts`: `listPlotStatus(db: DbReader, seasonYear: number): Promise<PlotStatusItem[]>`, `getPlotStatus(db: DbReader, now?: Date): Promise<PlotStatusResponse>`, `findPlot(db: DbReader, seasonYear: number, plotNumber: number): Promise<Plot | null>`, `nearbyAvailablePlots(db: DbReader, plotNumber: number, count?: number): Promise<number[]>`

- [x] **Step 1: 실패하는 테스트 작성**

`tests/unit/site-geometry.test.ts` (새 파일):

```ts
import { describe, expect, it } from 'vitest'

import {
  SITE,
  SITE_BOUNDS,
  SITE_CENTER,
  SITE_PLOTS,
  SITE_ZONES,
  nearestPlotNumbers,
  parsePlotListParam,
  parsePlotParam,
  plotCenter,
  sitePlot,
  type LngLat,
} from '@/lib/site-data'

/** 농장 근처에서 쓰는 평면 근사 거리(m) */
function meters(a: LngLat, b: LngLat): number {
  const dx = (a[0] - b[0]) * 111320 * Math.cos((37.5138 * Math.PI) / 180)
  const dy = (a[1] - b[1]) * 110574
  return Math.hypot(dx, dy)
}

const centerOf = (n: number) => plotCenter(sitePlot(n) as NonNullable<ReturnType<typeof sitePlot>>)

describe('밭 구역과 부지 범위', () => {
  it('밭 구역 8개에 이름이 있다', () => {
    expect(SITE_ZONES.map((z) => z.zone)).toEqual([1, 2, 3, 4, 5, 6, 7, 8])
    for (const zone of SITE_ZONES) {
      expect(zone.name.length).toBeGreaterThan(0)
      expect(zone.parcel).toMatch(/^11[12](-[12])?$/)
    }
  })

  it('부지 범위가 모든 도형을 감싼다', () => {
    const [[west, south], [east, north]] = SITE_BOUNDS
    for (const feature of SITE.features) {
      for (const [lng, lat] of feature.geometry.coordinates[0]) {
        expect(lng).toBeGreaterThanOrEqual(west)
        expect(lng).toBeLessThanOrEqual(east)
        expect(lat).toBeGreaterThanOrEqual(south)
        expect(lat).toBeLessThanOrEqual(north)
      }
    }
    expect(SITE_CENTER).toEqual([(west + east) / 2, (south + north) / 2])
  })
})

describe('구획 중심점', () => {
  it('구획 안에 있다 (모서리에서 4m 안쪽)', () => {
    for (const plot of SITE_PLOTS) {
      const center = plotCenter(plot)
      for (const corner of plot.ring) {
        expect(meters(center, corner)).toBeLessThan(4)
      }
    }
  })

  it('번호로 구획을 찾는다', () => {
    expect(sitePlot(27)?.plotNumber).toBe(27)
    expect(sitePlot(0)).toBeUndefined()
    expect(sitePlot(103)).toBeUndefined()
  })
})

describe('nearestPlotNumbers', () => {
  const all = SITE_PLOTS.map((p) => p.plotNumber)

  it('가까운 순으로 고르고 자기 자신은 뺀다', () => {
    const near = nearestPlotNumbers(27, all, 3)

    expect(near).toHaveLength(3)
    expect(near).not.toContain(27)
    const distances = near.map((n) => meters(centerOf(27), centerOf(n)))
    expect(distances).toEqual([...distances].sort((a, b) => a - b))
    // 바로 옆 구획이다 (구획 3×5.5m, 사이 0.5~1m)
    expect(distances[0]).toBeLessThan(8)
  })

  it('고른 것보다 가까운 후보는 없다', () => {
    const near = nearestPlotNumbers(60, all, 3)
    const farthest = Math.max(...near.map((n) => meters(centerOf(60), centerOf(n))))
    for (const n of all) {
      if (n === 60 || near.includes(n)) continue
      expect(meters(centerOf(60), centerOf(n))).toBeGreaterThanOrEqual(farthest)
    }
  })

  it('후보 안에서만 고른다', () => {
    expect(nearestPlotNumbers(1, [100, 101, 102], 3).sort()).toEqual([100, 101, 102])
    expect(nearestPlotNumbers(1, [50], 3)).toEqual([50])
    expect(nearestPlotNumbers(1, [], 3)).toEqual([])
  })

  it('없는 구획에서 찾으면 빈 목록', () => {
    expect(nearestPlotNumbers(999, all, 3)).toEqual([])
    expect(nearestPlotNumbers(1, [999, 2], 3)).toEqual([2])
  })
})

describe('주소 인자 읽기', () => {
  it('?plot=27 을 구획 번호로 읽는다', () => {
    expect(parsePlotParam('27')).toBe(27)
    expect(parsePlotParam('102')).toBe(102)
  })

  it('없는 구획, 숫자가 아닌 값은 null', () => {
    expect(parsePlotParam('0')).toBeNull()
    expect(parsePlotParam('103')).toBeNull()
    expect(parsePlotParam('27a')).toBeNull()
    expect(parsePlotParam('-1')).toBeNull()
    expect(parsePlotParam(undefined)).toBeNull()
    expect(parsePlotParam(['27', '28'])).toBeNull()
  })

  it('?near=28,31,45 를 목록으로 읽는다 (최대 3개, 겹치면 하나)', () => {
    expect(parsePlotListParam('28,31,45')).toEqual([28, 31, 45])
    expect(parsePlotListParam('28,28,999,x,31,45,46')).toEqual([28, 31, 45])
    expect(parsePlotListParam('')).toEqual([])
    expect(parsePlotListParam(undefined)).toEqual([])
  })
})
```

`tests/db/plot-status.test.ts` (새 파일):

```ts
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { eq } from 'drizzle-orm'

import { plots, settings, users } from '@/db/schema'
import { claimPlot } from '@/lib/claims'
import { seedPlots, seedSettings } from '@/lib/plot-seed'
import {
  findPlot,
  getPlotStatus,
  listPlotStatus,
  nearbyAvailablePlots,
} from '@/lib/plot-status'
import { createTestDb } from '@/tests/helpers/test-db'

type Ctx = Awaited<ReturnType<typeof createTestDb>>

const NOW = new Date('2027-02-01T10:05:00+09:00')

describe('구획 상태 조회', () => {
  let ctx: Ctx

  beforeEach(async () => {
    ctx = await createTestDb()
    await seedPlots(ctx.db)
    await seedSettings(ctx.db)
    await ctx.db
      .update(settings)
      .set({ value: 'true' })
      .where(eq(settings.key, 'RECRUITMENT_OPEN'))
    await ctx.db
      .insert(users)
      .values({ id: 'user-1', provider: 'kakao', providerAccountId: 'k-1' })
  })

  afterEach(() => ctx.close())

  const setStatus = (plotNumber: number, status: 'CONFIRMED' | 'BLOCKED') =>
    ctx.db.update(plots).set({ status }).where(eq(plots.plotNumber, plotNumber))

  it('102개를 번호 순으로, 번호와 상태 글자만 준다', async () => {
    await claimPlot(
      ctx.db,
      { userId: 'user-1', plotNumber: 2, name: '홍길동', phone: '01012345678' },
      NOW
    )
    await setStatus(3, 'CONFIRMED')
    await setStatus(4, 'BLOCKED')

    const list = await listPlotStatus(ctx.db, 2027)

    expect(list).toHaveLength(102)
    expect(list.map((p) => p.n)).toEqual(Array.from({ length: 102 }, (_, i) => i + 1))
    expect(list.slice(0, 5)).toEqual([
      { n: 1, s: 'A' },
      { n: 2, s: 'H' },
      { n: 3, s: 'C' },
      { n: 4, s: 'B' },
      { n: 5, s: 'A' },
    ])
    for (const item of list) expect(Object.keys(item).sort()).toEqual(['n', 's'])
  })

  it('접수 중인지와 시작 시각을 함께 준다', async () => {
    const before = await getPlotStatus(ctx.db, new Date('2027-01-20T09:00:00+09:00'))
    expect(before.open).toBe(false)
    expect(before.opensAt).toBe('2027-02-01T01:00:00.000Z')
    expect(before.plots).toHaveLength(102)

    const after = await getPlotStatus(ctx.db, NOW)
    expect(after.open).toBe(true)
    expect(Object.keys(after).sort()).toEqual(['open', 'opensAt', 'plots'])
  })

  it('번호로 구획을 찾는다', async () => {
    expect((await findPlot(ctx.db, 2027, 100))?.corp).toBe('KJFARM')
    expect(await findPlot(ctx.db, 2027, 999)).toBeNull()
    expect(await findPlot(ctx.db, 2026, 1)).toBeNull()
  })

  it('가까운 빈 구획은 선택 가능한 것에서만 고른다', async () => {
    const all = await nearbyAvailablePlots(ctx.db, 27, 3)
    expect(all).toHaveLength(3)
    expect(all).not.toContain(27)

    // 가장 가까운 구획이 확정되면 후보에서 빠진다
    await setStatus(all[0], 'CONFIRMED')
    const next = await nearbyAvailablePlots(ctx.db, 27, 3)
    expect(next).not.toContain(all[0])
    expect(next).toHaveLength(3)
  })
})
```

- [x] **Step 2: 실패 확인**

Run: `pnpm test tests/unit/site-geometry.test.ts tests/db/plot-status.test.ts`
Expected: FAIL — `SITE_ZONES` 등이 `@/lib/site-data`에 없고 `@/lib/plot-status`를 찾을 수 없다.

- [x] **Step 3: 구현**

`lib/site-data.ts`의 맨 끝(`SITE_PLOTS` 정의 뒤)에 아래를 붙인다. 위쪽은 그대로 둔다.

```ts

export interface SiteZone {
  zone: number
  name: string
  parcel: string
}

/** 밭 구역 1~8 */
export const SITE_ZONES: SiteZone[] = SITE.features
  .filter((f) => f.properties.kind === 'zone')
  .map((f) => ({
    zone: f.properties.zone as number,
    name: f.properties.name ?? '',
    parcel: f.properties.parcel as string,
  }))
  .sort((a, b) => a.zone - b.zone)

/** 부지 전체를 감싸는 범위 [[서, 남], [동, 북]] */
export const SITE_BOUNDS: [LngLat, LngLat] = (() => {
  let west = Infinity
  let south = Infinity
  let east = -Infinity
  let north = -Infinity
  for (const feature of SITE.features) {
    for (const [lng, lat] of feature.geometry.coordinates[0]) {
      west = Math.min(west, lng)
      east = Math.max(east, lng)
      south = Math.min(south, lat)
      north = Math.max(north, lat)
    }
  }
  return [
    [west, south],
    [east, north],
  ]
})()

export const SITE_CENTER: LngLat = [
  (SITE_BOUNDS[0][0] + SITE_BOUNDS[1][0]) / 2,
  (SITE_BOUNDS[0][1] + SITE_BOUNDS[1][1]) / 2,
]

const PLOT_BY_NUMBER = new Map(SITE_PLOTS.map((p) => [p.plotNumber, p]))

export function sitePlot(plotNumber: number): SitePlot | undefined {
  return PLOT_BY_NUMBER.get(plotNumber)
}

/** 구획의 중심점 */
export function plotCenter(plot: SitePlot): LngLat {
  // 닫힌 고리라 끝 점은 첫 점과 같다
  const points = plot.ring.slice(0, -1)
  const lng = points.reduce((sum, p) => sum + p[0], 0) / points.length
  const lat = points.reduce((sum, p) => sum + p[1], 0) / points.length
  return [lng, lat]
}

/** from 구획에서 가까운 순으로 candidates 에서 count 개를 고른다. 자기 자신은 뺀다 */
export function nearestPlotNumbers(
  from: number,
  candidates: readonly number[],
  count: number
): number[] {
  const origin = PLOT_BY_NUMBER.get(from)
  if (!origin) return []
  const [originLng, originLat] = plotCenter(origin)
  const cos = Math.cos((originLat * Math.PI) / 180)

  const ranked: { n: number; distance: number }[] = []
  for (const n of candidates) {
    const plot = PLOT_BY_NUMBER.get(n)
    if (!plot || n === from) continue
    const [lng, lat] = plotCenter(plot)
    ranked.push({ n, distance: ((lng - originLng) * cos) ** 2 + (lat - originLat) ** 2 })
  }
  return ranked
    .sort((a, b) => a.distance - b.distance || a.n - b.n)
    .slice(0, count)
    .map((item) => item.n)
}

/** 주소의 ?plot=27 을 구획 번호로 읽는다. 없는 구획이면 null */
export function parsePlotParam(raw: unknown): number | null {
  if (typeof raw !== 'string' || !/^\d{1,3}$/.test(raw)) return null
  const n = Number(raw)
  return PLOT_BY_NUMBER.has(n) ? n : null
}

/** 주소의 ?near=28,31,45 를 구획 번호 목록으로 읽는다 */
export function parsePlotListParam(raw: unknown, max = 3): number[] {
  if (typeof raw !== 'string') return []
  const out: number[] = []
  for (const part of raw.split(',')) {
    const n = parsePlotParam(part)
    if (n !== null && !out.includes(n)) out.push(n)
    if (out.length >= max) break
  }
  return out
}
```

`lib/plot-status.ts` (새 파일):

```ts
/**
 * 구획 상태 조회. 공개 화면과 공개 API가 쓴다.
 * 내보내는 것은 구획 번호와 상태 글자뿐이다 (이름·전화·메모 없음).
 *
 * 참고: docs/02-design/features/site-renewal-2027.design.md 6.5
 */
import { and, eq } from 'drizzle-orm'

import { plots, type Plot } from '@/db/schema'
import type { DbReader } from '@/db/types'
import {
  PLOT_STATUS_CODE,
  type PlotStatusItem,
  type PlotStatusResponse,
} from '@/lib/schemas/application'
import { readSeason } from '@/lib/season'
import { nearestPlotNumbers } from '@/lib/site-data'

export async function listPlotStatus(
  db: DbReader,
  seasonYear: number
): Promise<PlotStatusItem[]> {
  const rows = await db
    .select({ n: plots.plotNumber, status: plots.status })
    .from(plots)
    .where(eq(plots.seasonYear, seasonYear))
    .orderBy(plots.plotNumber)
    .all()
  return rows.map((row) => ({ n: row.n, s: PLOT_STATUS_CODE[row.status] }))
}

/** GET /api/plots/status 의 응답 */
export async function getPlotStatus(
  db: DbReader,
  now: Date = new Date()
): Promise<PlotStatusResponse> {
  const season = await readSeason(db, now)
  return {
    open: season.recruitment.open,
    opensAt: season.recruitment.opensAt,
    plots: await listPlotStatus(db, season.seasonYear),
  }
}

export async function findPlot(
  db: DbReader,
  seasonYear: number,
  plotNumber: number
): Promise<Plot | null> {
  const row = await db
    .select()
    .from(plots)
    .where(and(eq(plots.seasonYear, seasonYear), eq(plots.plotNumber, plotNumber)))
    .get()
  return row ?? null
}

/** plotNumber 에서 가까운 빈 구획. "방금 다른 분이 먼저 신청했습니다" 뒤에 보여 준다 */
export async function nearbyAvailablePlots(
  db: DbReader,
  plotNumber: number,
  count = 3
): Promise<number[]> {
  const { seasonYear } = await readSeason(db)
  const list = await listPlotStatus(db, seasonYear)
  const available = list.filter((p) => p.s === 'A').map((p) => p.n)
  return nearestPlotNumbers(plotNumber, available, count)
}
```

- [x] **Step 4: 통과 확인**

Run: `pnpm test tests/unit/site-geometry.test.ts tests/db/plot-status.test.ts tests/unit/site-data.test.ts`
Expected: PASS.

Run: `pnpm typecheck`
Expected: 오류 없음.

---

### Task 5: API (구획 상태, 임시 확보, 취소, 실제 입금자명)

API 라우트는 인증, 입력 검증, 함수 호출, 오류 변환만 한다.

**Files:**
- Create: `lib/api.ts`, `app/api/plots/status/route.ts`, `app/api/applications/route.ts`, `app/api/my/application/cancel/route.ts`, `app/api/my/application/depositor/route.ts`, `tests/auth/member-api.test.ts`
- Modify: `lib/member-guard.ts`

**Interfaces:**
- Consumes: `claimPlot`, `cancelOwnApplication`, `setAltDepositorName` (Task 3), `getPlotStatus`, `nearbyAvailablePlots` (Task 4), `applyInputSchema`, `altDepositorSchema`, `fieldErrors` (Task 1), `DomainError`, `ERRORS` (Task 1), `getMember` (`lib/member-guard.ts`), `rateLimit` (`lib/rate-limit.ts`), `sessionCookie`, `MEMBER_SESSION_COOKIE`, `ADMIN_SESSION_COOKIE` (`tests/helpers/session-cookie.ts`)
- Produces:
  - `lib/api.ts`: `errorJson(code: ErrorCode, message?: string, extra?: Record<string, unknown>): NextResponse`, `errorResponse(error: unknown): NextResponse`, `parseBody<T extends z.ZodType>(req: Request, schema: T): Promise<z.infer<T> | NextResponse>`
  - `lib/member-guard.ts`: `requireMember(): Promise<{ userId: string } | NextResponse>` (회원이 아니면 401 응답)
  - `GET /api/plots/status` → 200 `{ open, opensAt, plots: [{ n, s }] }`
  - `POST /api/applications` 본문 `{ plotNumber, name, phone, termsAgreed, privacyAgreed }` → 201 `{ plotNumber, paymentDueAt }`. `PLOT_TAKEN`이면 `error.nearby: number[]`가 붙는다. `VALIDATION_FAILED`이면 `error.fields: Record<string, string>`가 붙는다
  - `POST /api/my/application/cancel` → 200 `{ plotNumber }`
  - `POST /api/my/application/depositor` 본문 `{ altDepositorName }` → 200 `{ altDepositorName: string | null }`

- [x] **Step 1: 실패하는 테스트 작성**

`tests/auth/member-api.test.ts` (새 파일):

```ts
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { eq } from 'drizzle-orm'

const h = vi.hoisted(() => ({ cookie: '', db: undefined as unknown }))

vi.mock('next/headers', () => ({
  headers: async () =>
    new Headers({
      cookie: h.cookie,
      host: 'localhost:3000',
      'x-forwarded-proto': 'http',
    }),
  cookies: async () => {
    throw new Error('이 테스트에서는 쓰지 않는다')
  },
}))

// 앱의 DB 대신 테스트마다 새로 만든 임시 DB를 쓴다
vi.mock('@/lib/db', () => ({
  get db() {
    return h.db
  },
}))

import { POST as applyRoute } from '@/app/api/applications/route'
import { POST as cancelRoute } from '@/app/api/my/application/cancel/route'
import { POST as depositorRoute } from '@/app/api/my/application/depositor/route'
import { GET as statusRoute } from '@/app/api/plots/status/route'
import { applications, plots, settings, users } from '@/db/schema'
import type { AppDb } from '@/db/types'
import { seedPlots, seedSettings } from '@/lib/plot-seed'
import {
  ADMIN_SESSION_COOKIE,
  MEMBER_SESSION_COOKIE,
  sessionCookie,
} from '@/tests/helpers/session-cookie'
import { createTestDb } from '@/tests/helpers/test-db'

type Ctx = Awaited<ReturnType<typeof createTestDb>>

// 요청 제한(회원당 1분에 10번)이 테스트끼리 섞이지 않게 테스트마다 다른 회원을 쓴다
let seq = 0

function post(path: string, body?: unknown): Request {
  return new Request(`http://localhost:3000${path}`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: body === undefined ? undefined : JSON.stringify(body),
  })
}

const APPLY = {
  plotNumber: 27,
  name: '홍길동',
  phone: '010-1234-5678',
  termsAgreed: true,
  privacyAgreed: true,
}

describe('회원 API', () => {
  let ctx: Ctx
  let db: AppDb
  let me: string
  let other: string

  async function loginAs(userId: string) {
    h.cookie = await sessionCookie(MEMBER_SESSION_COOKIE, { role: 'member', userId })
  }

  beforeEach(async () => {
    ctx = await createTestDb()
    db = ctx.db
    h.db = ctx.db
    h.cookie = ''
    seq += 1
    me = `me-${seq}`
    other = `other-${seq}`
    await seedPlots(db)
    await seedSettings(db)
    await db
      .update(settings)
      .set({ value: 'true' })
      .where(eq(settings.key, 'RECRUITMENT_OPEN'))
    // 접수 시작 시각을 지난 때로 둔다
    await db
      .update(settings)
      .set({ value: '2020-01-01T00:00:00+09:00' })
      .where(eq(settings.key, 'RECRUITMENT_OPENS_AT'))
    await db.insert(users).values([
      { id: me, provider: 'kakao', providerAccountId: `k-${seq}` },
      { id: other, provider: 'google', providerAccountId: `g-${seq}` },
    ])
    vi.spyOn(console, 'error').mockImplementation(() => {})
  })

  afterEach(() => {
    vi.restoreAllMocks()
    ctx.close()
  })

  const statusOf = async (plotNumber: number) =>
    (
      await db.select().from(plots).where(eq(plots.plotNumber, plotNumber)).get()
    )?.status
  const appsOf = (userId: string) =>
    db.select().from(applications).where(eq(applications.userId, userId)).all()

  describe('로그인하지 않으면 401', () => {
    const calls: [string, () => Promise<Response>][] = [
      ['임시 확보', () => applyRoute(post('/api/applications', APPLY))],
      ['취소', () => cancelRoute()],
      [
        '실제 입금자명',
        () =>
          depositorRoute(
            post('/api/my/application/depositor', { altDepositorName: '김영희' })
          ),
      ],
    ]

    it.each(calls)('%s: 쿠키가 없으면 401', async (_name, call) => {
      const res = await call()
      expect(res.status).toBe(401)
      expect((await res.json()).error.code).toBe('UNAUTHORIZED')
    })

    it.each(calls)('%s: 어드민 쿠키로도 401', async (_name, call) => {
      h.cookie = await sessionCookie(ADMIN_SESSION_COOKIE, { role: 'admin' })
      expect((await call()).status).toBe(401)
    })

    it('계정이 지워진 회원의 토큰으로도 401', async () => {
      await loginAs('gone')
      const res = await applyRoute(post('/api/applications', APPLY))
      expect(res.status).toBe(401)
      expect(await statusOf(27)).toBe('AVAILABLE')
    })
  })

  describe('POST /api/applications', () => {
    it('신청하면 201과 구획 번호, 입금 기한을 준다', async () => {
      await loginAs(me)

      const res = await applyRoute(post('/api/applications', APPLY))

      expect(res.status).toBe(201)
      const body = await res.json()
      expect(body.plotNumber).toBe(27)
      expect(new Date(body.paymentDueAt).getTime()).toBeGreaterThan(Date.now())
      // 응답에는 이름과 번호를 되돌려 주지 않는다
      expect(Object.keys(body).sort()).toEqual(['paymentDueAt', 'plotNumber'])

      expect(await statusOf(27)).toBe('HELD')
      const [app] = await appsOf(me)
      expect(app.applicantPhone).toBe('01012345678')
      expect(app.depositorName).toBe('홍길동27')
    })

    it('입력이 틀리면 400과 입력란별 문장을 준다', async () => {
      await loginAs(me)

      const res = await applyRoute(
        post('/api/applications', { ...APPLY, name: '홍', termsAgreed: false })
      )

      expect(res.status).toBe(400)
      const body = await res.json()
      expect(body.error.code).toBe('VALIDATION_FAILED')
      expect(body.error.fields).toEqual({
        name: '이름을 두 글자 이상 적어 주세요.',
        termsAgreed: '이용약관에 동의해 주세요.',
      })
      expect(await statusOf(27)).toBe('AVAILABLE')
    })

    it('JSON이 아닌 본문은 400', async () => {
      await loginAs(me)
      const res = await applyRoute(
        new Request('http://localhost:3000/api/applications', {
          method: 'POST',
          body: '이름=홍길동',
        })
      )
      expect(res.status).toBe(400)
    })

    it('이미 잡힌 구획이면 409와 가까운 빈 구획 3개를 준다', async () => {
      await loginAs(other)
      await applyRoute(post('/api/applications', { ...APPLY, phone: '010-9999-0000' }))

      await loginAs(me)
      const res = await applyRoute(post('/api/applications', APPLY))

      expect(res.status).toBe(409)
      const body = await res.json()
      expect(body.error.code).toBe('PLOT_TAKEN')
      expect(body.error.message).toBe('방금 다른 분이 먼저 신청했습니다.')
      expect(body.error.nearby).toHaveLength(3)
      expect(body.error.nearby).not.toContain(27)
      for (const n of body.error.nearby) expect(await statusOf(n)).toBe('AVAILABLE')
    })

    it('이미 신청한 회원은 409 ALREADY_APPLIED', async () => {
      await loginAs(me)
      await applyRoute(post('/api/applications', APPLY))

      const res = await applyRoute(post('/api/applications', { ...APPLY, plotNumber: 28 }))

      expect(res.status).toBe(409)
      expect((await res.json()).error.code).toBe('ALREADY_APPLIED')
      expect(await statusOf(28)).toBe('AVAILABLE')
    })

    it('다른 회원이 쓴 번호면 409 PHONE_ALREADY_USED', async () => {
      await loginAs(other)
      await applyRoute(post('/api/applications', APPLY))

      await loginAs(me)
      const res = await applyRoute(post('/api/applications', { ...APPLY, plotNumber: 28 }))

      expect(res.status).toBe(409)
      expect((await res.json()).error.code).toBe('PHONE_ALREADY_USED')
    })

    it('접수가 꺼져 있으면 403', async () => {
      await db
        .update(settings)
        .set({ value: 'false' })
        .where(eq(settings.key, 'RECRUITMENT_OPEN'))
      await loginAs(me)

      const res = await applyRoute(post('/api/applications', APPLY))

      expect(res.status).toBe(403)
      expect((await res.json()).error.code).toBe('RECRUITMENT_CLOSED')
    })

    it('한 회원이 1분에 10번을 넘게 부르면 429', async () => {
      await loginAs(me)
      const bad = { ...APPLY, name: '홍' }

      for (let i = 0; i < 10; i++) {
        expect((await applyRoute(post('/api/applications', bad))).status).toBe(400)
      }
      const res = await applyRoute(post('/api/applications', bad))

      expect(res.status).toBe(429)
      expect((await res.json()).error.code).toBe('RATE_LIMITED')
    })
  })

  describe('POST /api/my/application/cancel', () => {
    it('내 신청을 취소하면 구획이 풀린다', async () => {
      await loginAs(me)
      await applyRoute(post('/api/applications', APPLY))

      const res = await cancelRoute()

      expect(res.status).toBe(200)
      expect(await res.json()).toEqual({ plotNumber: 27 })
      expect(await statusOf(27)).toBe('AVAILABLE')
      expect((await appsOf(me))[0].status).toBe('CANCELLED')
    })

    it('남의 신청은 취소할 수 없다', async () => {
      await loginAs(other)
      await applyRoute(post('/api/applications', APPLY))

      await loginAs(me)
      const res = await cancelRoute()

      expect(res.status).toBe(404)
      expect((await res.json()).error.code).toBe('NO_APPLICATION')
      expect(await statusOf(27)).toBe('HELD')
      expect((await appsOf(other))[0].status).toBe('PENDING_PAYMENT')
    })
  })

  describe('POST /api/my/application/depositor', () => {
    const call = (altDepositorName: unknown) =>
      depositorRoute(post('/api/my/application/depositor', { altDepositorName }))

    it('실제 입금자명을 적고 지운다', async () => {
      await loginAs(me)
      await applyRoute(post('/api/applications', APPLY))

      const saved = await call(' 김영희 ')
      expect(saved.status).toBe(200)
      expect(await saved.json()).toEqual({ altDepositorName: '김영희' })
      expect((await appsOf(me))[0].altDepositorName).toBe('김영희')

      const cleared = await call('')
      expect(await cleared.json()).toEqual({ altDepositorName: null })
      expect((await appsOf(me))[0].altDepositorName).toBeNull()
    })

    it('남의 신청에는 닿지 않는다', async () => {
      await loginAs(other)
      await applyRoute(post('/api/applications', APPLY))

      await loginAs(me)
      const res = await call('김영희')

      expect(res.status).toBe(404)
      expect((await appsOf(other))[0].altDepositorName).toBeNull()
    })

    it('입력이 틀리면 400', async () => {
      await loginAs(me)
      await applyRoute(post('/api/applications', APPLY))

      expect((await call('<script>')).status).toBe(400)
      expect((await call(123)).status).toBe(400)
    })
  })

  describe('GET /api/plots/status', () => {
    it('로그인 없이 번호와 상태 글자만 준다', async () => {
      await loginAs(me)
      await applyRoute(post('/api/applications', APPLY))
      h.cookie = ''

      const res = await statusRoute()

      expect(res.status).toBe(200)
      expect(res.headers.get('cache-control')).toBe('no-store')
      const text = await res.text()
      const body = JSON.parse(text)
      expect(Object.keys(body).sort()).toEqual(['open', 'opensAt', 'plots'])
      expect(body.open).toBe(true)
      expect(body.plots).toHaveLength(102)
      expect(body.plots[26]).toEqual({ n: 27, s: 'H' })
      // 이름·전화·회원 ID가 새지 않는다
      expect(text).not.toContain('홍길동')
      expect(text).not.toContain('01012345678')
      expect(text).not.toContain(me)
    })
  })
})
```

- [x] **Step 2: 실패 확인**

Run: `pnpm test tests/auth/member-api.test.ts`
Expected: FAIL — `@/app/api/applications/route` 등을 찾을 수 없다.

- [x] **Step 3: 구현**

`lib/api.ts` (새 파일):

```ts
/**
 * API Route 공통: 본문 검증, 오류를 응답으로 바꾸기.
 * 응답 모양은 { error: { code, message, ... } } 이다.
 */
import { NextResponse } from 'next/server'
import type { z } from 'zod'

import { DomainError, ERRORS, type ErrorCode } from '@/lib/errors'
import { fieldErrors } from '@/lib/schemas/application'

export function errorJson(
  code: ErrorCode,
  message: string = ERRORS[code].message,
  extra: Record<string, unknown> = {}
): NextResponse {
  return NextResponse.json(
    { error: { code, message, ...extra } },
    { status: ERRORS[code].status }
  )
}

/** 잡은 오류를 응답으로 바꾼다. 모르는 오류는 내용을 숨기고 500을 준다 */
export function errorResponse(error: unknown): NextResponse {
  if (error instanceof DomainError) return errorJson(error.code, error.message)
  console.error('[api]', error)
  return errorJson('INTERNAL_ERROR')
}

/** JSON 본문을 읽어 스키마로 검증한다. 틀리면 400 응답을 돌려준다 */
export async function parseBody<T extends z.ZodType>(
  req: Request,
  schema: T
): Promise<z.infer<T> | NextResponse> {
  let raw: unknown
  try {
    raw = await req.json()
  } catch {
    return errorJson('VALIDATION_FAILED', '잘못된 요청 형식입니다.')
  }
  const parsed = schema.safeParse(raw)
  if (!parsed.success) {
    return errorJson('VALIDATION_FAILED', undefined, {
      fields: fieldErrors(parsed.error.issues),
    })
  }
  return parsed.data
}
```

`lib/member-guard.ts` (전체 교체):

```ts
/**
 * 회원 확인. 서버 컴포넌트와 Route Handler에서 부른다.
 *
 * 회원 세션이고 그 회원이 DB에 있을 때만 회원 ID를 돌려준다.
 * 세션은 30일짜리 토큰이라, 계정을 지운 뒤에도 토큰이 남아 있을 수 있다.
 */
import { NextResponse } from 'next/server'
import { eq } from 'drizzle-orm'

import { users } from '@/db/schema'
import { db } from '@/lib/db'
import { ERRORS } from '@/lib/errors'
import { auth } from '@/lib/member-auth'
import { memberUserIdOf } from '@/lib/session-role'

export async function getMember(): Promise<{ userId: string } | null> {
  const userId = memberUserIdOf(await auth())
  if (!userId) return null

  const row = await db
    .select({ id: users.id })
    .from(users)
    .where(eq(users.id, userId))
    .get()
  return row ? { userId: row.id } : null
}

/**
 * 회원 API 가드. Route Handler 시작 부분에서 부른다.
 *
 *   const member = await requireMember()
 *   if (member instanceof NextResponse) return member
 */
export async function requireMember(): Promise<{ userId: string } | NextResponse> {
  const member = await getMember()
  if (member) return member
  return NextResponse.json(
    { error: { code: 'UNAUTHORIZED', message: ERRORS.UNAUTHORIZED.message } },
    { status: ERRORS.UNAUTHORIZED.status }
  )
}
```

`app/api/plots/status/route.ts` (새 파일):

```ts
/**
 * GET /api/plots/status — 구획 번호와 상태 (공개)
 *
 * { open, opensAt, plots: [{ n: 27, s: 'A' }] }
 * 지도 화면이 20초마다, 그리고 화면으로 돌아올 때 다시 부른다.
 */
import { NextResponse } from 'next/server'

import { errorResponse } from '@/lib/api'
import { db } from '@/lib/db'
import { getPlotStatus } from '@/lib/plot-status'

export const dynamic = 'force-dynamic'

export async function GET() {
  try {
    return NextResponse.json(await getPlotStatus(db), {
      headers: { 'Cache-Control': 'no-store' },
    })
  } catch (error) {
    return errorResponse(error)
  }
}
```

`app/api/applications/route.ts` (새 파일):

```ts
/**
 * POST /api/applications — 임시 확보 (회원)
 * Body: { plotNumber, name, phone, termsAgreed, privacyAgreed }
 *
 * 201 { plotNumber, paymentDueAt }
 * 409 PLOT_TAKEN 이면 error.nearby 에 가까운 빈 구획 번호가 붙는다.
 */
import { NextResponse } from 'next/server'

import { errorJson, errorResponse, parseBody } from '@/lib/api'
import { claimPlot } from '@/lib/claims'
import { db } from '@/lib/db'
import { DomainError } from '@/lib/errors'
import { requireMember } from '@/lib/member-guard'
import { nearbyAvailablePlots } from '@/lib/plot-status'
import { rateLimit } from '@/lib/rate-limit'
import { applyInputSchema } from '@/lib/schemas/application'

export const dynamic = 'force-dynamic'

export async function POST(req: Request) {
  const member = await requireMember()
  if (member instanceof NextResponse) return member

  if (!(await rateLimit(`apply:${member.userId}`, { limit: 10, windowSec: 60 }))) {
    return errorJson('RATE_LIMITED')
  }

  const input = await parseBody(req, applyInputSchema)
  if (input instanceof NextResponse) return input

  try {
    const result = await claimPlot(db, {
      userId: member.userId,
      plotNumber: input.plotNumber,
      name: input.name,
      phone: input.phone,
    })
    return NextResponse.json(
      {
        plotNumber: result.plotNumber,
        paymentDueAt: result.paymentDueAt.toISOString(),
      },
      { status: 201 }
    )
  } catch (error) {
    if (error instanceof DomainError && error.code === 'PLOT_TAKEN') {
      const nearby = await nearbyAvailablePlots(db, input.plotNumber).catch(() => [])
      return errorJson('PLOT_TAKEN', error.message, { nearby })
    }
    return errorResponse(error)
  }
}
```

`app/api/my/application/cancel/route.ts` (새 파일):

```ts
/**
 * POST /api/my/application/cancel — 입금 전의 내 신청 취소 (회원)
 *
 * 본문이 없다. 세션의 회원 ID로 신청을 찾는다. 구획이 바로 풀린다.
 */
import { NextResponse } from 'next/server'

import { errorJson, errorResponse } from '@/lib/api'
import { cancelOwnApplication } from '@/lib/claims'
import { db } from '@/lib/db'
import { requireMember } from '@/lib/member-guard'
import { rateLimit } from '@/lib/rate-limit'

export const dynamic = 'force-dynamic'

export async function POST() {
  const member = await requireMember()
  if (member instanceof NextResponse) return member

  if (!(await rateLimit(`my:${member.userId}`, { limit: 20, windowSec: 60 }))) {
    return errorJson('RATE_LIMITED')
  }

  try {
    const result = await cancelOwnApplication(db, member.userId)
    return NextResponse.json({ plotNumber: result.plotNumber })
  } catch (error) {
    return errorResponse(error)
  }
}
```

`app/api/my/application/depositor/route.ts` (새 파일):

```ts
/**
 * POST /api/my/application/depositor — "다른 이름으로 입금했어요" (회원)
 * Body: { altDepositorName }  빈 값이면 지운다
 *
 * 세션의 회원 ID로 신청을 찾는다. 입금 대기일 때만 바꿀 수 있다.
 */
import { NextResponse } from 'next/server'

import { errorJson, errorResponse, parseBody } from '@/lib/api'
import { setAltDepositorName } from '@/lib/claims'
import { db } from '@/lib/db'
import { requireMember } from '@/lib/member-guard'
import { rateLimit } from '@/lib/rate-limit'
import { altDepositorSchema } from '@/lib/schemas/application'

export const dynamic = 'force-dynamic'

export async function POST(req: Request) {
  const member = await requireMember()
  if (member instanceof NextResponse) return member

  if (!(await rateLimit(`my:${member.userId}`, { limit: 20, windowSec: 60 }))) {
    return errorJson('RATE_LIMITED')
  }

  const input = await parseBody(req, altDepositorSchema)
  if (input instanceof NextResponse) return input

  const altDepositorName = input.altDepositorName || null
  try {
    await setAltDepositorName(db, member.userId, altDepositorName)
    return NextResponse.json({ altDepositorName })
  } catch (error) {
    return errorResponse(error)
  }
}
```

- [x] **Step 4: 통과 확인**

Run: `pnpm test tests/auth`
Expected: PASS. 새 테스트 21개와 2단계의 권한 테스트 23개가 모두 통과한다.

Run: `pnpm test`
Expected: 전체 PASS.

Run: `pnpm typecheck && pnpm lint`
Expected: 오류 없음.

---

### Task 6: 자리 고르기 화면 (`/apply`) — 지도와 목록

지도와 목록은 같은 상태 자료를 받아 그린다. 지도를 띄우지 못하면 목록이 대신한다.

**Files:**
- Create: `components/public/PlotLegend.tsx`, `components/public/SiteMap.tsx`, `components/public/PlotList.tsx`, `components/public/PlotPicker.tsx`
- Modify: `app/(public)/apply/page.tsx` (전체 교체), `next.config.ts` (전체 교체)

**Interfaces:**
- Consumes: `PlotStatusCode`, `PlotStatusResponse`, `PLOT_CODE_LABEL` (Task 1), `recruitmentNotice` (Task 1), `SITE`, `SITE_PLOTS`, `SITE_ZONES`, `SITE_BOUNDS`, `SITE_CENTER`, `plotCenter`, `parsePlotParam`, `parsePlotListParam` (Task 4), `listPlotStatus` (Task 4), `readSeason` (Task 2), `GET /api/plots/status` (Task 5)
- Produces:
  - `PlotLegend.tsx`: `PLOT_COLOR: Record<PlotStatusCode, string>`, `HATCH_LINE`, `HATCH_CSS`, `<PlotLegend className? />`
  - `SiteMap.tsx`: `<SiteMap statuses selected highlighted? onSelect onUnavailable className? />`. 지도가 준비되면 바깥 요소에 `data-map-ready="true"`가 붙는다. 6단계의 어드민 구획 현황도 이 컴포넌트를 쓴다
  - `PlotList.tsx`: `<PlotList statuses selected highlighted? onSelect />`. 구획 버튼의 접근성 이름은 `27번 구획, 선택 가능`
  - `PlotPicker.tsx`: `<PlotPicker initial initialNotice initialSelected highlighted />`. 선택 패널에 `data-testid="plot-panel"`, 신청 링크의 글자는 `이 자리 신청`, 주소는 `/apply/<번호>`
  - `/apply?plot=28&near=28,31,45`: 28번을 골라 둔 채로, 28·31·45번을 굵은 테두리로 표시한다

- [x] **Step 1: 범례와 상태 색**

`components/public/PlotLegend.tsx` (새 파일):

```tsx
import { PLOT_CODE_LABEL, type PlotStatusCode } from '@/lib/schemas/application'
import { cn } from '@/lib/utils'

/**
 * 지도와 목록이 함께 쓰는 구획 상태 색.
 * 색만으로 구분하지 않도록 범례와 구획 번호를 같이 보여 준다.
 */
export const PLOT_COLOR: Record<PlotStatusCode, string> = {
  A: '#6fb04a',
  H: '#eebf3f',
  C: '#9c9f99',
  B: '#dedbd3',
}

/** 준비 중 구획의 빗금 선 색 */
export const HATCH_LINE = '#8f8c84'

/** 준비 중 구획의 빗금 (CSS 배경) */
export const HATCH_CSS = `repeating-linear-gradient(45deg, ${HATCH_LINE} 0 2px, ${PLOT_COLOR.B} 2px 7px)`

const ORDER: PlotStatusCode[] = ['A', 'H', 'C', 'B']

export function PlotLegend({ className }: { className?: string }) {
  return (
    <ul
      aria-label="구획 색 안내"
      className={cn(
        'flex flex-wrap gap-x-5 gap-y-2 text-sm text-foreground',
        className
      )}
    >
      {ORDER.map((code) => (
        <li key={code} className="flex items-center gap-2">
          <span
            aria-hidden
            className="inline-block size-4 rounded-[3px] border border-foreground/25"
            style={{ background: code === 'B' ? HATCH_CSS : PLOT_COLOR[code] }}
          />
          {PLOT_CODE_LABEL[code]}
        </li>
      ))}
    </ul>
  )
}
```

- [x] **Step 2: 지도**

`components/public/SiteMap.tsx` (새 파일):

```tsx
'use client'

/**
 * 부지 지도. 브이월드 항공사진 위에 필지 경계, 시설, 구획을 그린다.
 *
 * - 지도 엔진(MapLibre)은 이 컴포넌트가 화면에 들어올 때 불러온다
 * - 띄우지 못하면(키 없음, WebGL2 없음, 타일이 안 옴, 20초 안에 안 뜸) onUnavailable 을
 *   부른다. 부르는 쪽이 목록 화면으로 바꾼다
 * - 구획 상태는 GeoJSON 속성(s)으로 넣고, 바뀌면 통째로 갈아 끼운다 (102개라 가볍다).
 *   빗금 무늬와 필터는 feature-state 를 읽지 못한다
 *
 * 참고: docs/02-design/features/site-renewal-2027.design.md 9.2
 */
import { useEffect, useRef, useState } from 'react'
import type {
  FilterSpecification,
  GeoJSONSource,
  Map as MapLibreMap,
} from 'maplibre-gl'

import 'maplibre-gl/dist/maplibre-gl.css'

import { HATCH_LINE, PLOT_COLOR } from '@/components/public/PlotLegend'
import { Button } from '@/components/ui/button'
import type { PlotStatusCode } from '@/lib/schemas/application'
import {
  SITE,
  SITE_BOUNDS,
  SITE_CENTER,
  SITE_PLOTS,
  plotCenter,
} from '@/lib/site-data'
import { cn } from '@/lib/utils'

type Statuses = Record<number, PlotStatusCode>

export interface SiteMapProps {
  /** 구획 번호 → 상태 글자 */
  statuses: Statuses
  selected: number | null
  /** 굵은 테두리로 표시할 구획 (가까운 빈 구획 안내) */
  highlighted?: number[]
  onSelect: (plotNumber: number) => void
  /** 지도를 띄우지 못했을 때 */
  onUnavailable: () => void
  className?: string
}

const LOAD_TIMEOUT_MS = 20_000
/** 누른 자리에서 이만큼(px) 안의 구획까지 잡는다. 작은 구획도 손가락으로 누를 수 있게 */
const TAP_PAD = 14
/** 구획 번호가 보이기 시작하는 확대 단계 */
const LABEL_MIN_ZOOM = 18.2
const NO_PLOTS: number[] = []
const CENTERS = new Map(SITE_PLOTS.map((p) => [p.plotNumber, plotCenter(p)]))

function supportsWebgl2(): boolean {
  try {
    return document.createElement('canvas').getContext('webgl2') !== null
  } catch {
    return false
  }
}

function satelliteTiles(key: string): string {
  return `https://api.vworld.kr/req/wmts/1.0.0/${key}/Satellite/{z}/{y}/{x}.jpeg`
}

/**
 * 농장 한가운데의 타일 한 장을 그림으로 받아 본다.
 * 키가 만료되면 그림 대신 오류 문서가 오므로 여기서 걸러진다.
 */
function probeTile(template: string): Promise<boolean> {
  const z = 17
  const n = 2 ** z
  const [lng, lat] = SITE_CENTER
  const x = Math.floor(((lng + 180) / 360) * n)
  const rad = (lat * Math.PI) / 180
  const y = Math.floor(((1 - Math.asinh(Math.tan(rad)) / Math.PI) / 2) * n)
  const url = template
    .replace('{z}', String(z))
    .replace('{y}', String(y))
    .replace('{x}', String(x))

  return new Promise((resolve) => {
    const image = new Image()
    const timer = setTimeout(() => resolve(false), 8000)
    image.onload = () => {
      clearTimeout(timer)
      resolve(image.naturalWidth > 0)
    }
    image.onerror = () => {
      clearTimeout(timer)
      resolve(false)
    }
    image.src = url
  })
}

function featuresOf(kind: 'parcel' | 'structure') {
  return {
    type: 'FeatureCollection' as const,
    features: SITE.features.filter((f) => f.properties.kind === kind),
  }
}

function plotFeatures(statuses: Statuses) {
  return {
    type: 'FeatureCollection' as const,
    features: SITE_PLOTS.map((p) => ({
      type: 'Feature' as const,
      properties: {
        plotNumber: p.plotNumber,
        // DB에 없는 구획은 고를 수 없는 것으로 그린다
        s: statuses[p.plotNumber] ?? 'B',
      },
      geometry: { type: 'Polygon' as const, coordinates: [p.ring] },
    })),
  }
}

function plotLabelFeatures() {
  return {
    type: 'FeatureCollection' as const,
    features: SITE_PLOTS.map((p) => ({
      type: 'Feature' as const,
      properties: { plotNumber: p.plotNumber },
      geometry: { type: 'Point' as const, coordinates: plotCenter(p) },
    })),
  }
}

function onlyPlot(plotNumber: number | null): FilterSpecification {
  return ['==', ['get', 'plotNumber'], plotNumber ?? -1]
}

function onlyPlots(list: number[]): FilterSpecification {
  return ['in', ['get', 'plotNumber'], ['literal', list]]
}

function context2d(width: number, height: number): CanvasRenderingContext2D {
  const canvas = document.createElement('canvas')
  canvas.width = width
  canvas.height = height
  const ctx = canvas.getContext('2d')
  if (!ctx) throw new Error('canvas 2d 를 쓸 수 없습니다')
  return ctx
}

/** 준비 중 구획에 까는 빗금 무늬 */
function hatchImage(): ImageData {
  const size = 16
  const ctx = context2d(size, size)
  ctx.fillStyle = PLOT_COLOR.B
  ctx.fillRect(0, 0, size, size)
  ctx.strokeStyle = HATCH_LINE
  ctx.lineWidth = 2.5
  for (const offset of [-size, 0, size]) {
    ctx.beginPath()
    ctx.moveTo(offset, size)
    ctx.lineTo(offset + size, 0)
    ctx.stroke()
  }
  return ctx.getImageData(0, 0, size, size)
}

/** 구획 번호 그림. 글꼴 서버 없이 번호를 그리려고 그림으로 만든다 */
function numberImage(plotNumber: number): ImageData {
  const scale = 2
  const text = String(plotNumber)
  const width = (text.length * 8 + 8) * scale
  const height = 18 * scale
  const ctx = context2d(width, height)
  ctx.font = `700 ${13 * scale}px "Pretendard Variable", Pretendard, system-ui, sans-serif`
  ctx.textAlign = 'center'
  ctx.textBaseline = 'middle'
  ctx.lineJoin = 'round'
  ctx.lineWidth = 3 * scale
  ctx.strokeStyle = 'rgba(24, 30, 18, 0.9)'
  ctx.strokeText(text, width / 2, height / 2 + scale)
  ctx.fillStyle = '#ffffff'
  ctx.fillText(text, width / 2, height / 2 + scale)
  return ctx.getImageData(0, 0, width, height)
}

function addSiteLayers(map: MapLibreMap, statuses: Statuses): void {
  map.addImage('hatch', hatchImage(), { pixelRatio: 2 })
  for (const p of SITE_PLOTS) {
    map.addImage(`n${p.plotNumber}`, numberImage(p.plotNumber), { pixelRatio: 2 })
  }

  map.addSource('parcels', { type: 'geojson', data: featuresOf('parcel') })
  map.addSource('structures', { type: 'geojson', data: featuresOf('structure') })
  map.addSource('plots', { type: 'geojson', data: plotFeatures(statuses) })
  map.addSource('plot-labels', { type: 'geojson', data: plotLabelFeatures() })

  map.addLayer({
    id: 'parcel-line',
    type: 'line',
    source: 'parcels',
    paint: {
      'line-color': '#ffffff',
      'line-opacity': 0.75,
      'line-width': 1.5,
      'line-dasharray': [3, 2],
    },
  })
  map.addLayer({
    id: 'structure-fill',
    type: 'fill',
    source: 'structures',
    paint: { 'fill-color': '#e3e0d8', 'fill-opacity': 0.55 },
  })
  map.addLayer({
    id: 'plot-fill',
    type: 'fill',
    source: 'plots',
    paint: {
      'fill-color': [
        'match',
        ['get', 's'],
        'A',
        PLOT_COLOR.A,
        'H',
        PLOT_COLOR.H,
        'C',
        PLOT_COLOR.C,
        PLOT_COLOR.B,
      ],
      'fill-opacity': 0.9,
    },
  })
  map.addLayer({
    id: 'plot-hatch',
    type: 'fill',
    source: 'plots',
    filter: ['==', ['get', 's'], 'B'],
    paint: { 'fill-pattern': 'hatch' },
  })
  map.addLayer({
    id: 'plot-line',
    type: 'line',
    source: 'plots',
    paint: {
      'line-color': '#ffffff',
      'line-width': ['interpolate', ['linear'], ['zoom'], 17, 0.6, 20, 2],
    },
  })
  // 가까운 빈 구획 안내: 어두운 테두리 위에 노란 테두리
  map.addLayer({
    id: 'plot-near-casing',
    type: 'line',
    source: 'plots',
    filter: onlyPlots(NO_PLOTS),
    paint: { 'line-color': '#1f2a14', 'line-width': 6 },
  })
  map.addLayer({
    id: 'plot-near',
    type: 'line',
    source: 'plots',
    filter: onlyPlots(NO_PLOTS),
    paint: { 'line-color': '#ffd84d', 'line-width': 3 },
  })
  // 고른 구획: 어두운 테두리 위에 흰 테두리
  map.addLayer({
    id: 'plot-selected-casing',
    type: 'line',
    source: 'plots',
    filter: onlyPlot(null),
    paint: { 'line-color': '#1f2a14', 'line-width': 7 },
  })
  map.addLayer({
    id: 'plot-selected',
    type: 'line',
    source: 'plots',
    filter: onlyPlot(null),
    paint: { 'line-color': '#ffffff', 'line-width': 3.5 },
  })
  // 기울여 볼 때만 켠다
  map.addLayer({
    id: 'structure-3d',
    type: 'fill-extrusion',
    source: 'structures',
    layout: { visibility: 'none' },
    paint: {
      'fill-extrusion-color': '#e3e0d8',
      'fill-extrusion-height': 3.2,
      'fill-extrusion-opacity': 0.92,
    },
  })
  map.addLayer({
    id: 'plot-number',
    type: 'symbol',
    source: 'plot-labels',
    minzoom: LABEL_MIN_ZOOM,
    layout: {
      'icon-image': ['concat', 'n', ['to-string', ['get', 'plotNumber']]],
      'icon-overlap': 'always',
      'icon-size': [
        'interpolate',
        ['linear'],
        ['zoom'],
        LABEL_MIN_ZOOM,
        0.8,
        20,
        1.5,
        21,
        2.2,
      ],
    },
  })
}

/** 누른 자리의 구획. 정확히 누르지 못했으면 주변에서 가장 가까운 구획 */
function pickPlot(map: MapLibreMap, x: number, y: number): number | null {
  const exact = map.queryRenderedFeatures([x, y], { layers: ['plot-fill'] })
  if (exact.length > 0) return Number(exact[0].properties.plotNumber)

  const around = map.queryRenderedFeatures(
    [
      [x - TAP_PAD, y - TAP_PAD],
      [x + TAP_PAD, y + TAP_PAD],
    ],
    { layers: ['plot-fill'] }
  )
  let best: number | null = null
  let bestDistance = Infinity
  for (const feature of around) {
    const plotNumber = Number(feature.properties.plotNumber)
    const center = CENTERS.get(plotNumber)
    if (!center) continue
    const point = map.project(center)
    const distance = (point.x - x) ** 2 + (point.y - y) ** 2
    if (distance < bestDistance) {
      best = plotNumber
      bestDistance = distance
    }
  }
  return best
}

export function SiteMap({
  statuses,
  selected,
  highlighted = NO_PLOTS,
  onSelect,
  onUnavailable,
  className,
}: SiteMapProps) {
  const containerRef = useRef<HTMLDivElement>(null)
  const mapRef = useRef<MapLibreMap | null>(null)
  const [ready, setReady] = useState(false)
  const [tilted, setTilted] = useState(false)

  // 지도 이벤트 안에서 최신 값을 쓰기 위해 담아 둔다
  const latest = useRef({ statuses, onSelect, onUnavailable })
  useEffect(() => {
    latest.current = { statuses, onSelect, onUnavailable }
  })

  useEffect(() => {
    const container = containerRef.current
    if (!container) return
    let cancelled = false
    let map: MapLibreMap | null = null
    let timer: ReturnType<typeof setTimeout> | undefined

    const fail = () => {
      if (!cancelled) latest.current.onUnavailable()
    }

    async function start(target: HTMLDivElement) {
      try {
        const key = process.env.NEXT_PUBLIC_VWORLD_KEY
        if (!key || !supportsWebgl2()) return fail()
        const tiles = satelliteTiles(key)
        if (!(await probeTile(tiles))) return fail()

        const ml = await import('maplibre-gl')
        if (cancelled) return
        // 번들러에서는 워커 파일의 주소를 직접 알려 줘야 한다
        ml.setWorkerUrl(
          new URL('maplibre-gl/dist/maplibre-gl-worker.mjs', import.meta.url).href
        )

        const [[west, south], [east, north]] = SITE_BOUNDS
        const created = new ml.Map({
          container: target,
          style: {
            version: 8,
            sources: {
              satellite: {
                type: 'raster',
                tiles: [tiles],
                tileSize: 256,
                minzoom: 6,
                maxzoom: 19,
                attribution: '항공사진 © 브이월드',
              },
            },
            layers: [{ id: 'satellite', type: 'raster', source: 'satellite' }],
          },
          bounds: SITE_BOUNDS,
          fitBoundsOptions: { padding: 28 },
          maxBounds: [
            [west - 0.003, south - 0.002],
            [east + 0.003, north + 0.002],
          ],
          minZoom: 15,
          maxZoom: 21,
          dragRotate: false,
          touchPitch: false,
          pitchWithRotate: false,
          // 한 손가락으로 밀면 페이지가 움직이고, 두 손가락으로 지도를 움직인다
          cooperativeGestures: true,
          attributionControl: { compact: true },
          locale: {
            'CooperativeGesturesHandler.WindowsHelpText':
              'Ctrl 키를 누른 채 스크롤하면 지도가 확대됩니다',
            'CooperativeGesturesHandler.MacHelpText':
              '⌘ 키를 누른 채 스크롤하면 지도가 확대됩니다',
            'CooperativeGesturesHandler.MobileHelpText':
              '두 손가락으로 지도를 움직입니다',
            'NavigationControl.ZoomIn': '확대',
            'NavigationControl.ZoomOut': '축소',
          },
        })
        map = created
        mapRef.current = created
        created.touchZoomRotate.disableRotation()
        created.addControl(
          new ml.NavigationControl({ showCompass: false }),
          'top-right'
        )

        timer = setTimeout(fail, LOAD_TIMEOUT_MS)
        created.on('load', () => {
          clearTimeout(timer)
          if (cancelled) return
          try {
            addSiteLayers(created, latest.current.statuses)
          } catch {
            return fail()
          }
          setReady(true)
        })
        created.on('click', (event: { point: { x: number; y: number } }) => {
          const plotNumber = pickPlot(created, event.point.x, event.point.y)
          if (plotNumber !== null) latest.current.onSelect(plotNumber)
        })
        created.on('mousemove', (event: { point: { x: number; y: number } }) => {
          const over = created.queryRenderedFeatures(
            [event.point.x, event.point.y],
            { layers: ['plot-fill'] }
          )
          created.getCanvas().style.cursor = over.length > 0 ? 'pointer' : ''
        })
      } catch {
        fail()
      }
    }

    // 화면에 들어올 때 지도 엔진을 불러온다
    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((entry) => entry.isIntersecting)) {
          observer.disconnect()
          void start(container)
        }
      },
      { rootMargin: '200px' }
    )
    observer.observe(container)

    return () => {
      cancelled = true
      observer.disconnect()
      clearTimeout(timer)
      map?.remove()
      mapRef.current = null
    }
  }, [])

  useEffect(() => {
    const map = mapRef.current
    if (!ready || !map) return
    void map.getSource<GeoJSONSource>('plots')?.setData(plotFeatures(statuses))
  }, [ready, statuses])

  useEffect(() => {
    const map = mapRef.current
    if (!ready || !map) return
    map.setFilter('plot-selected-casing', onlyPlot(selected))
    map.setFilter('plot-selected', onlyPlot(selected))
  }, [ready, selected])

  useEffect(() => {
    const map = mapRef.current
    if (!ready || !map) return
    map.setFilter('plot-near-casing', onlyPlots(highlighted))
    map.setFilter('plot-near', onlyPlots(highlighted))
  }, [ready, highlighted])

  useEffect(() => {
    const map = mapRef.current
    if (!ready || !map) return
    map.setLayoutProperty('structure-3d', 'visibility', tilted ? 'visible' : 'none')
    map.setLayoutProperty('structure-fill', 'visibility', tilted ? 'none' : 'visible')
    map.easeTo({ pitch: tilted ? 55 : 0, bearing: tilted ? -20 : 0, duration: 500 })
  }, [ready, tilted])

  return (
    <div
      data-map-ready={ready}
      className={cn(
        'relative overflow-hidden rounded-md border border-border bg-secondary',
        className
      )}
    >
      {/* MapLibre 가 이 요소를 position: relative 로 바꾼다. 크기는 높이·너비로 준다 */}
      <div
        ref={containerRef}
        className="h-full w-full"
        aria-label="농장 지도. 구획을 눌러 고릅니다"
      />
      {!ready && (
        <p className="absolute inset-0 flex items-center justify-center text-base text-muted-foreground">
          지도를 불러오는 중입니다…
        </p>
      )}
      {ready && (
        <Button
          type="button"
          variant="outline"
          aria-pressed={tilted}
          onClick={() => setTilted((value) => !value)}
          className="absolute top-3 left-3 h-10 bg-background px-3 text-sm"
        >
          {tilted ? '평면으로 보기' : '기울여 보기'}
        </Button>
      )}
    </div>
  )
}
```

- [x] **Step 3: 목록**

`components/public/PlotList.tsx` (새 파일):

```tsx
'use client'

/**
 * 구획 목록. 밭 구역별로 구획 번호 버튼을 나열한다.
 * 지도를 띄우지 못할 때, 그리고 지도보다 목록이 편한 사람이 쓴다.
 *
 * 참고: docs/02-design/features/site-renewal-2027.design.md 9.2
 */
import type { CSSProperties } from 'react'

import { HATCH_CSS, PLOT_COLOR } from '@/components/public/PlotLegend'
import { PLOT_CODE_LABEL, type PlotStatusCode } from '@/lib/schemas/application'
import { SITE_PLOTS, SITE_ZONES } from '@/lib/site-data'
import { cn } from '@/lib/utils'

interface PlotListProps {
  statuses: Record<number, PlotStatusCode>
  selected: number | null
  highlighted?: number[]
  onSelect: (plotNumber: number) => void
}

/** 칸 안에 적는 짧은 상태 이름. 선택 가능한 칸에는 번호만 적는다 */
const SHORT: Record<PlotStatusCode, string> = {
  A: '',
  H: '대기',
  C: '확정',
  B: '준비',
}

function cellStyle(code: PlotStatusCode, isSelected: boolean): CSSProperties {
  if (code === 'A') return isSelected ? {} : { borderColor: PLOT_COLOR.A }
  if (code === 'B') return { background: HATCH_CSS }
  return { background: `${PLOT_COLOR[code]}${code === 'H' ? '80' : '66'}` }
}

export function PlotList({
  statuses,
  selected,
  highlighted = [],
  onSelect,
}: PlotListProps) {
  return (
    <div className="space-y-8">
      {SITE_ZONES.map((zone) => (
        <section key={zone.zone} aria-labelledby={`plot-zone-${zone.zone}`}>
          <h3
            id={`plot-zone-${zone.zone}`}
            className="text-base font-semibold text-foreground"
          >
            밭 {zone.zone}
            <span className="font-normal text-muted-foreground">
              {' '}
              · {zone.name}
            </span>
          </h3>
          <ul className="mt-3 grid grid-cols-5 gap-2 sm:grid-cols-8 lg:grid-cols-12">
            {SITE_PLOTS.filter((p) => p.zone === zone.zone).map((p) => {
              const code = statuses[p.plotNumber] ?? 'B'
              const isSelected = selected === p.plotNumber
              return (
                <li key={p.plotNumber}>
                  <button
                    type="button"
                    disabled={code !== 'A'}
                    aria-pressed={isSelected}
                    aria-label={`${p.plotNumber}번 구획, ${PLOT_CODE_LABEL[code]}`}
                    onClick={() => onSelect(p.plotNumber)}
                    style={cellStyle(code, isSelected)}
                    className={cn(
                      'flex h-14 w-full flex-col items-center justify-center rounded-md border-2 border-transparent text-foreground outline-none transition-colors',
                      'focus-visible:ring-3 focus-visible:ring-ring/50 disabled:cursor-not-allowed',
                      code === 'A' && 'bg-card hover:bg-brand-50',
                      code !== 'A' && 'text-foreground/70',
                      isSelected &&
                        'border-primary bg-primary text-primary-foreground hover:bg-primary',
                      highlighted.includes(p.plotNumber) &&
                        !isSelected &&
                        'ring-3 ring-soil-600'
                    )}
                  >
                    <span className="text-lg leading-none font-semibold tabular-nums">
                      {p.plotNumber}
                    </span>
                    {SHORT[code] && (
                      <span className="mt-1 text-xs leading-none">
                        {SHORT[code]}
                      </span>
                    )}
                  </button>
                </li>
              )
            })}
          </ul>
        </section>
      ))}
    </div>
  )
}
```

- [x] **Step 4: 지도·목록 전환과 선택 패널**

`components/public/PlotPicker.tsx` (새 파일):

```tsx
'use client'

/**
 * 자리 고르기. 지도와 목록을 오가며 구획을 고르고, 아래 패널의 버튼으로 신청하러 간다.
 * 구획 상태는 20초마다, 그리고 화면으로 돌아올 때 다시 받는다.
 *
 * 참고: docs/02-design/features/site-renewal-2027.design.md 6.1, 6.5, 9.2
 */
import { useCallback, useEffect, useMemo, useState } from 'react'

import { LinkButton } from '@/components/public/LinkButton'
import { PlotLegend } from '@/components/public/PlotLegend'
import { PlotList } from '@/components/public/PlotList'
import { SiteMap } from '@/components/public/SiteMap'
import { Button } from '@/components/ui/button'
import { PLOT_AREA_PYEONG, PRICE_PER_PLOT_KRW, formatKrw } from '@/lib/pricing'
import { recruitmentNotice } from '@/lib/recruitment'
import type {
  PlotStatusCode,
  PlotStatusResponse,
} from '@/lib/schemas/application'

const REFRESH_MS = 20_000

/** 고를 수 없는 구획을 눌렀을 때의 설명 */
const TAKEN_MESSAGE: Record<Exclude<PlotStatusCode, 'A'>, string> = {
  H: '다른 분이 신청해 입금을 기다리는 자리입니다.',
  C: '신청이 끝난 자리입니다.',
  B: '준비 중인 자리입니다.',
}

interface PlotPickerProps {
  initial: PlotStatusResponse
  /** 접수 전이거나 닫혀 있을 때의 안내. 접수 중이면 null */
  initialNotice: string | null
  initialSelected: number | null
  /** 굵은 테두리로 표시할 가까운 빈 구획 */
  highlighted: number[]
}

function samePlots(a: PlotStatusResponse, b: PlotStatusResponse): boolean {
  return (
    a.open === b.open &&
    a.opensAt === b.opensAt &&
    a.plots.length === b.plots.length &&
    a.plots.every((p, i) => p.n === b.plots[i].n && p.s === b.plots[i].s)
  )
}

export function PlotPicker({
  initial,
  initialNotice,
  initialSelected,
  highlighted,
}: PlotPickerProps) {
  const [data, setData] = useState(initial)
  const [notice, setNotice] = useState(initialNotice)
  const [selected, setSelected] = useState(initialSelected)
  const [view, setView] = useState<'map' | 'list'>('map')
  const [mapFailed, setMapFailed] = useState(false)

  useEffect(() => {
    let stopped = false

    async function refresh() {
      if (document.visibilityState !== 'visible') return
      try {
        const res = await fetch('/api/plots/status', { cache: 'no-store' })
        if (!res.ok) return
        const next = (await res.json()) as PlotStatusResponse
        if (stopped) return
        setData((prev) => (samePlots(prev, next) ? prev : next))
        setNotice(recruitmentNotice(next, new Date()))
      } catch {
        // 다음 차례에 다시 받는다
      }
    }

    const timer = setInterval(refresh, REFRESH_MS)
    document.addEventListener('visibilitychange', refresh)
    window.addEventListener('pageshow', refresh)
    return () => {
      stopped = true
      clearInterval(timer)
      document.removeEventListener('visibilitychange', refresh)
      window.removeEventListener('pageshow', refresh)
    }
  }, [])

  const statuses = useMemo(() => {
    const map: Record<number, PlotStatusCode> = {}
    for (const plot of data.plots) map[plot.n] = plot.s
    return map
  }, [data])

  const available = data.plots.filter((p) => p.s === 'A').length
  const showMap = view === 'map' && !mapFailed
  const onMapUnavailable = useCallback(() => setMapFailed(true), [])

  const bigButton = 'h-11 px-4 text-base'

  return (
    <div>
      {notice && (
        <p className="mb-4 rounded-md border border-border bg-secondary p-3 text-sm leading-relaxed text-foreground sm:p-4 sm:text-base">
          {notice} 자리는 미리 둘러볼 수 있습니다.
        </p>
      )}
      {highlighted.length > 0 && (
        <p
          role="status"
          className="mb-4 rounded-md border border-border bg-secondary p-3 text-sm leading-relaxed text-foreground sm:p-4 sm:text-base"
        >
          고르신 자리는 다른 분이 먼저 신청했습니다. 가까운 빈 구획{' '}
          {highlighted.map((n) => `${n}번`).join(', ')}을 굵은 테두리로
          표시했습니다.
        </p>
      )}

      <div className="flex flex-wrap items-center justify-between gap-3">
        <PlotLegend />
        {!mapFailed && (
          <div className="flex gap-2" role="group" aria-label="보기 방식">
            <Button
              type="button"
              variant={view === 'map' ? 'default' : 'outline'}
              aria-pressed={view === 'map'}
              onClick={() => setView('map')}
              className={bigButton}
            >
              지도로 보기
            </Button>
            <Button
              type="button"
              variant={view === 'list' ? 'default' : 'outline'}
              aria-pressed={view === 'list'}
              onClick={() => setView('list')}
              className={bigButton}
            >
              목록으로 보기
            </Button>
          </div>
        )}
      </div>

      {mapFailed && (
        <p className="mt-4 text-sm text-muted-foreground">
          지도를 불러오지 못해 목록으로 보여 드립니다.
        </p>
      )}

      <div className="mt-4">
        {showMap ? (
          <>
            <SiteMap
              statuses={statuses}
              selected={selected}
              highlighted={highlighted}
              onSelect={setSelected}
              onUnavailable={onMapUnavailable}
              className="h-[64svh] max-h-[760px] min-h-[420px]"
            />
            <p className="mt-2 text-sm text-muted-foreground">
              구획을 누르면 아래에 번호가 나옵니다. 지도를 확대하면 구획마다
              번호가 보입니다.
            </p>
          </>
        ) : (
          <PlotList
            statuses={statuses}
            selected={selected}
            highlighted={highlighted}
            onSelect={setSelected}
          />
        )}
      </div>

      <div
        data-testid="plot-panel"
        aria-live="polite"
        className="sticky bottom-0 z-20 -mx-4 mt-6 border-t border-border bg-background px-4 pt-4 pb-[calc(env(safe-area-inset-bottom)+1rem)] sm:mx-0 sm:rounded-md sm:border sm:px-6 sm:pb-4"
      >
        <SelectionPanel
          selected={selected}
          status={selected === null ? undefined : (statuses[selected] ?? 'B')}
          available={available}
          notice={notice}
        />
      </div>
    </div>
  )
}

function SelectionPanel({
  selected,
  status,
  available,
  notice,
}: {
  selected: number | null
  status: PlotStatusCode | undefined
  available: number
  notice: string | null
}) {
  if (selected === null || status === undefined) {
    return (
      <p className="text-base leading-relaxed text-foreground">
        {available > 0 ? (
          <>
            초록색 구획을 눌러 자리를 골라 주세요. 남은 구획은{' '}
            <strong className="font-semibold tabular-nums">{available}개</strong>
            입니다.
          </>
        ) : (
          '남은 구획이 없습니다. 취소된 자리가 생기면 다시 열립니다.'
        )}
      </p>
    )
  }

  if (status !== 'A') {
    return (
      <p className="text-base leading-relaxed text-foreground">
        <strong className="font-semibold tabular-nums">{selected}번 구획</strong>{' '}
        · {TAKEN_MESSAGE[status]}
      </p>
    )
  }

  return (
    <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
      <p className="text-lg text-foreground">
        <strong className="font-semibold tabular-nums">{selected}번 구획</strong>{' '}
        · {PLOT_AREA_PYEONG}평 · {formatKrw(PRICE_PER_PLOT_KRW)}
      </p>
      {notice ? (
        <p className="text-base text-muted-foreground">{notice}</p>
      ) : (
        <LinkButton href={`/apply/${selected}`} className="h-12 px-6 text-lg">
          이 자리 신청
        </LinkButton>
      )}
    </div>
  )
}
```

- [x] **Step 5: 페이지와 옛 주소 넘기기**

`app/(public)/apply/page.tsx` (전체 교체):

```tsx
import type { Metadata } from 'next'

import { PlotPicker } from '@/components/public/PlotPicker'
import { db } from '@/lib/db'
import { listPlotStatus } from '@/lib/plot-status'
import { PLOT_AREA_PYEONG, PRICE_PER_PLOT_KRW, formatKrw } from '@/lib/pricing'
import { recruitmentNotice } from '@/lib/recruitment'
import { readSeason } from '@/lib/season'
import { parsePlotListParam, parsePlotParam } from '@/lib/site-data'

export const metadata: Metadata = {
  title: '분양 신청',
  description: `여월농장 주말 텃밭 분양 신청. 지도에서 자리를 고릅니다. ${PLOT_AREA_PYEONG}평 ${formatKrw(PRICE_PER_PLOT_KRW)}.`,
}

export const dynamic = 'force-dynamic'

/**
 * 자리 고르기. 로그인 없이 본다.
 *   ?plot=28          28번을 골라 둔 채로 연다
 *   ?near=28,31,45    가까운 빈 구획으로 표시한다 (신청하려던 자리가 먼저 나갔을 때)
 */
export default async function ApplyPage({
  searchParams,
}: {
  searchParams: Promise<{ plot?: string | string[]; near?: string | string[] }>
}) {
  const params = await searchParams
  const now = new Date()
  const season = await readSeason(db, now)
  const plots = await listPlotStatus(db, season.seasonYear)

  return (
    <>
      {/* 휴대폰에서 지도가 첫 화면에 들어오도록 머리 부분을 낮게 둔다 */}
      <section
        className="border-b border-border bg-secondary py-6 sm:py-10"
        aria-labelledby="apply-heading"
      >
        <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
          <p className="text-sm font-medium text-brand-700">
            {season.seasonYear} 시즌 분양 신청
          </p>
          <h1
            id="apply-heading"
            className="mt-2 font-heading text-h2 leading-[1.2] font-bold tracking-[-0.01em] text-foreground sm:mt-3 sm:text-h1"
          >
            자리 고르기
          </h1>
          <p className="mt-2 max-w-[52ch] text-sm leading-relaxed text-muted-foreground sm:mt-4 sm:text-base">
            빈 구획을 골라 신청합니다. 한 구획은 {PLOT_AREA_PYEONG}평,{' '}
            {formatKrw(PRICE_PER_PLOT_KRW)}이고 한 분이 한 구획을 신청할 수
            있습니다.
          </p>
        </div>
      </section>

      <section className="py-5 sm:py-10">
        <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
          <PlotPicker
            initial={{
              open: season.recruitment.open,
              opensAt: season.recruitment.opensAt,
              plots,
            }}
            initialNotice={recruitmentNotice(season.recruitment, now)}
            initialSelected={parsePlotParam(params.plot)}
            highlighted={parsePlotListParam(params.near)}
          />
        </div>
      </section>
    </>
  )
}
```

`next.config.ts` (전체 교체):

```ts
import type { NextConfig } from 'next'

const nextConfig: NextConfig = {
  // 옛 신청 완료·조회 주소를 저장해 둔 사람을 '내 텃밭'으로 보낸다
  async redirects() {
    return [
      { source: '/apply/success', destination: '/my', permanent: false },
      { source: '/apply/status', destination: '/my', permanent: false },
    ]
  },
}

export default nextConfig
```

- [x] **Step 6: 확인**

Run: `pnpm typecheck && pnpm lint`
Expected: 오류 없음.

개발 서버를 다시 띄운다(`next.config.ts`를 고쳤다). 로컬 DB는 접수 시작 전이라 지도만 보이고 버튼 자리에 안내가 나온다.

```bash
curl -s -o /dev/null -w "%{http_code}\n" http://localhost:3000/apply
curl -s -o /dev/null -w "%{http_code} %{redirect_url}\n" http://localhost:3000/apply/success
curl -s -o /dev/null -w "%{http_code} %{redirect_url}\n" http://localhost:3000/apply/status
curl -s http://localhost:3000/api/plots/status | head -c 120
```

Expected: `200`, `307 http://localhost:3000/my`, `307 http://localhost:3000/my`, `{"open":false,"opensAt":"2027-02-01T01:00:00.000Z","plots":[{"n":1,"s":"A"},…`.

화면은 작업 9의 화면 테스트와 작업 10의 눈으로 보는 확인에서 본다.

---

### Task 7: 신청 화면 (`/apply/[plotNumber]`)

한 화면에 이름, 휴대폰 번호, 동의 두 개, [신청하기]만 둔다.

**Files:**
- Create: `components/public/ApplyForm.tsx`, `app/(public)/apply/[plotNumber]/page.tsx`

**Interfaces:**
- Consumes: `POST /api/applications` (Task 5), `applyInputSchema`, `fieldErrors` (Task 1), `getMyApplication`, `countMissedClaims`, `MAX_MISSED_CLAIMS` (Task 3), `findPlot` (Task 4), `readSeason` (Task 2), `recruitmentNotice`, `paymentDueAt`, `formatDueKo` (Task 1), `parsePlotParam`, `SITE_ZONES` (Task 4), `getMember` (`lib/member-guard.ts`)
- Produces: `<ApplyForm plotNumber={number} />`. 입력란의 라벨은 `이름`, `휴대폰 번호`, 동의 칸은 `이용약관에 동의합니다`, `개인정보 수집·이용에 동의합니다`, 제출 버튼은 `신청하기`. 성공하면 `/my`로 간다

- [x] **Step 1: 신청 폼**

`components/public/ApplyForm.tsx` (새 파일):

```tsx
'use client'

/**
 * 신청 폼. 이름, 휴대폰 번호, 동의 두 개.
 * 검증은 서버와 같은 스키마(applyInputSchema)로 먼저 하고 POST /api/applications 를 부른다.
 *
 * 고른 자리가 방금 나갔으면(PLOT_TAKEN) 가까운 빈 구획을 버튼으로 보여 준다.
 * 누르면 적어 둔 이름과 번호로 그 구획을 바로 신청한다.
 *
 * 참고: docs/02-design/features/site-renewal-2027.design.md 6.1, 6.2
 */
import { useState, type FormEvent, type ReactNode } from 'react'
import Link from 'next/link'
import { useRouter } from 'next/navigation'

import { LinkButton } from '@/components/public/LinkButton'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { applyInputSchema, fieldErrors } from '@/lib/schemas/application'

type Fields = Partial<
  Record<'name' | 'phone' | 'termsAgreed' | 'privacyAgreed', string>
>

interface ApiError {
  code?: string
  message?: string
  fields?: Fields
  nearby?: unknown
}

const FALLBACK = '처리하지 못했습니다. 잠시 후 다시 시도해 주세요.'
const OFFLINE = '연결이 고르지 않습니다. 잠시 후 다시 눌러 주세요.'

export function ApplyForm({ plotNumber }: { plotNumber: number }) {
  const router = useRouter()
  const [name, setName] = useState('')
  const [phone, setPhone] = useState('')
  const [terms, setTerms] = useState(false)
  const [privacy, setPrivacy] = useState(false)
  const [fields, setFields] = useState<Fields>({})
  const [error, setError] = useState<string | null>(null)
  /** 방금 다른 사람이 가져간 구획과 그 주변의 빈 구획 */
  const [taken, setTaken] = useState<{ plot: number; nearby: number[] } | null>(
    null
  )
  const [pending, setPending] = useState(false)

  async function submit(target: number) {
    if (pending) return
    setError(null)

    const input = {
      plotNumber: target,
      name,
      phone,
      termsAgreed: terms,
      privacyAgreed: privacy,
    }
    const parsed = applyInputSchema.safeParse(input)
    if (!parsed.success) {
      setFields(fieldErrors(parsed.error.issues))
      return
    }
    setFields({})
    setPending(true)

    try {
      const res = await fetch('/api/applications', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(input),
      })
      if (res.ok) {
        // 이동이 끝날 때까지 버튼을 잠근 채로 둔다
        router.replace('/my')
        router.refresh()
        return
      }

      const body = (await res.json().catch(() => null)) as {
        error?: ApiError
      } | null
      const failure = body?.error ?? {}

      if (failure.code === 'UNAUTHORIZED') {
        router.push(`/login?next=${encodeURIComponent(`/apply/${plotNumber}`)}`)
        return
      }
      if (failure.code === 'ALREADY_APPLIED') {
        router.replace('/my')
        return
      }
      if (failure.code === 'PLOT_TAKEN') {
        const nearby = Array.isArray(failure.nearby)
          ? failure.nearby.filter((n): n is number => typeof n === 'number')
          : []
        setTaken({ plot: target, nearby })
      } else {
        if (failure.fields) setFields(failure.fields)
        setError(failure.message ?? FALLBACK)
      }
      setPending(false)
    } catch {
      setError(OFFLINE)
      setPending(false)
    }
  }

  function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    void submit(plotNumber)
  }

  return (
    <form onSubmit={onSubmit} noValidate className="space-y-7">
      <div>
        <label
          htmlFor="apply-name"
          className="mb-2 block text-base font-medium text-foreground"
        >
          이름
        </label>
        <Input
          id="apply-name"
          name="name"
          type="text"
          autoComplete="name"
          enterKeyHint="next"
          value={name}
          onChange={(event) => setName(event.target.value)}
          aria-invalid={Boolean(fields.name)}
          aria-describedby="apply-name-help"
          className="h-14 text-lg md:text-lg"
        />
        <p id="apply-name-help" className="mt-2 text-sm text-muted-foreground">
          텃밭을 실제로 이용하실 분의 이름을 적어 주세요.
        </p>
        <FieldError message={fields.name} />
      </div>

      <div>
        <label
          htmlFor="apply-phone"
          className="mb-2 block text-base font-medium text-foreground"
        >
          휴대폰 번호
        </label>
        <Input
          id="apply-phone"
          name="phone"
          type="tel"
          inputMode="numeric"
          autoComplete="tel"
          enterKeyHint="done"
          placeholder="010-1234-5678"
          value={phone}
          onChange={(event) => setPhone(event.target.value)}
          aria-invalid={Boolean(fields.phone)}
          className="h-14 text-lg md:text-lg"
        />
        <FieldError message={fields.phone} />
      </div>

      <fieldset className="space-y-4 border-t border-border pt-6">
        <legend className="sr-only">동의</legend>
        <Agreement
          id="apply-terms"
          checked={terms}
          onChange={setTerms}
          href="/terms"
          linkLabel="이용약관 보기"
          error={fields.termsAgreed}
        >
          이용약관에 동의합니다
        </Agreement>
        <Agreement
          id="apply-privacy"
          checked={privacy}
          onChange={setPrivacy}
          href="/privacy"
          linkLabel="개인정보 처리방침 보기"
          error={fields.privacyAgreed}
        >
          개인정보 수집·이용에 동의합니다
        </Agreement>
        <p className="text-sm leading-relaxed text-muted-foreground">
          이름과 휴대폰 번호는 분양 신청 확인과 입금 확인에 씁니다.
        </p>
      </fieldset>

      {error && (
        <p
          role="alert"
          className="rounded-md border border-destructive/40 bg-destructive/10 p-4 text-base text-destructive"
        >
          {error}
        </p>
      )}

      {taken ? (
        <div
          role="alert"
          className="rounded-md border border-border bg-secondary p-5"
        >
          <p className="text-lg font-medium text-foreground">
            {taken.plot}번 구획은 방금 다른 분이 먼저 신청했습니다.
          </p>
          {taken.nearby.length > 0 ? (
            <>
              <p className="mt-2 text-base leading-relaxed text-muted-foreground">
                가까운 빈 구획입니다. 누르면 적으신 이름과 번호로 바로
                신청합니다.
              </p>
              <div className="mt-4 flex flex-wrap gap-3">
                {taken.nearby.map((n) => (
                  <Button
                    key={n}
                    type="button"
                    disabled={pending}
                    onClick={() => void submit(n)}
                    className="h-12 px-5 text-lg"
                  >
                    {n}번 구획으로 신청
                  </Button>
                ))}
              </div>
            </>
          ) : (
            <p className="mt-2 text-base text-muted-foreground">
              지금은 남은 구획이 없습니다.
            </p>
          )}
          <LinkButton
            href={
              taken.nearby.length > 0
                ? `/apply?near=${taken.nearby.join(',')}&plot=${taken.nearby[0]}`
                : '/apply'
            }
            variant="outline"
            className="mt-4 h-11 px-4 text-base"
          >
            지도에서 다시 고르기
          </LinkButton>
        </div>
      ) : (
        <Button
          type="submit"
          disabled={pending}
          className="h-14 w-full text-lg"
        >
          {pending ? '신청하는 중…' : '신청하기'}
        </Button>
      )}
    </form>
  )
}

function FieldError({ message }: { message?: string }) {
  if (!message) return null
  return (
    <p role="alert" className="mt-2 text-base text-destructive">
      {message}
    </p>
  )
}

function Agreement({
  id,
  checked,
  onChange,
  href,
  linkLabel,
  error,
  children,
}: {
  id: string
  checked: boolean
  onChange: (checked: boolean) => void
  href: string
  linkLabel: string
  error?: string
  children: ReactNode
}) {
  return (
    <div>
      <label
        htmlFor={id}
        className="flex items-start gap-3 text-base text-foreground"
      >
        <input
          id={id}
          type="checkbox"
          checked={checked}
          onChange={(event) => onChange(event.target.checked)}
          aria-invalid={Boolean(error)}
          className="mt-0.5 size-6 shrink-0 accent-[var(--primary)]"
        />
        <span>{children}</span>
      </label>
      <Link
        href={href}
        target="_blank"
        className="ml-9 text-sm text-brand-700 underline underline-offset-4"
      >
        {linkLabel}
      </Link>
      {error && (
        <p role="alert" className="mt-1 ml-9 text-base text-destructive">
          {error}
        </p>
      )}
    </div>
  )
}
```

- [x] **Step 2: 페이지**

`app/(public)/apply/[plotNumber]/page.tsx` (새 파일):

```tsx
import type { Metadata } from 'next'
import { notFound, redirect } from 'next/navigation'

import { ApplyForm } from '@/components/public/ApplyForm'
import { LinkButton } from '@/components/public/LinkButton'
import {
  MAX_MISSED_CLAIMS,
  countMissedClaims,
  getMyApplication,
} from '@/lib/claims'
import { db } from '@/lib/db'
import { formatDueKo, paymentDueAt } from '@/lib/deadline'
import { ERRORS } from '@/lib/errors'
import { getMember } from '@/lib/member-guard'
import { findPlot } from '@/lib/plot-status'
import { PLOT_AREA_PYEONG, PRICE_PER_PLOT_KRW, formatKrw } from '@/lib/pricing'
import { recruitmentNotice } from '@/lib/recruitment'
import { readSeason } from '@/lib/season'
import { SITE_ZONES, parsePlotParam } from '@/lib/site-data'

export const metadata: Metadata = {
  title: '구획 신청',
  robots: { index: false, follow: false },
}

/** 신청할 수 없을 때 폼 대신 보여 줄 안내 */
interface Blocked {
  message: string
  href: string
  label: string
}

export default async function ApplyPlotPage({
  params,
}: {
  params: Promise<{ plotNumber: string }>
}) {
  const plotNumber = parsePlotParam((await params).plotNumber)
  if (plotNumber === null) notFound()

  const member = await getMember()
  if (!member) {
    redirect(`/login?next=${encodeURIComponent(`/apply/${plotNumber}`)}`)
  }

  const now = new Date()
  const season = await readSeason(db, now)
  const [mine, missed, plot] = await Promise.all([
    getMyApplication(db, member.userId, season.seasonYear),
    countMissedClaims(db, member.userId, season.seasonYear),
    findPlot(db, season.seasonYear, plotNumber),
  ])
  if (!plot) notFound()

  // 이미 신청이 있는 사람은 내 텃밭으로 보낸다
  const status = mine?.application.status
  if (status === 'PENDING_PAYMENT' || status === 'CONFIRMED') redirect('/my')

  const zone = SITE_ZONES.find((z) => z.zone === plot.zone)
  const notice = recruitmentNotice(season.recruitment, now)
  const backToMap = { href: '/apply', label: '자리 둘러보기' }

  let blocked: Blocked | null = null
  if (notice) {
    blocked = { message: notice, ...backToMap }
  } else if (missed >= MAX_MISSED_CLAIMS) {
    blocked = {
      message: ERRORS.TOO_MANY_RELEASES.message,
      href: '/contact',
      label: '전화 상담 요청하기',
    }
  } else if (plot.status !== 'AVAILABLE') {
    blocked = {
      message: `${plotNumber}번 구획은 다른 분이 먼저 신청했습니다.`,
      href: '/apply',
      label: '다른 자리 고르기',
    }
  }

  return (
    <section className="py-10 sm:py-16" aria-labelledby="apply-plot-heading">
      <div className="mx-auto max-w-xl px-4 sm:px-6">
        <p className="text-sm font-medium text-brand-700">
          {season.seasonYear} 시즌 분양 신청
        </p>
        <h1
          id="apply-plot-heading"
          className="mt-3 font-heading text-h2 leading-[1.2] font-bold tracking-[-0.01em] text-foreground tabular-nums"
        >
          {plotNumber}번 구획 신청
        </h1>

        <dl className="mt-6 divide-y divide-border border-y border-border text-base">
          <div className="flex gap-4 py-3">
            <dt className="w-16 shrink-0 text-muted-foreground">위치</dt>
            <dd className="text-foreground">
              밭 {plot.zone}
              {zone ? ` · ${zone.name}` : ''}
            </dd>
          </div>
          <div className="flex gap-4 py-3">
            <dt className="w-16 shrink-0 text-muted-foreground">면적</dt>
            <dd className="text-foreground">{PLOT_AREA_PYEONG}평</dd>
          </div>
          <div className="flex gap-4 py-3">
            <dt className="w-16 shrink-0 text-muted-foreground">금액</dt>
            <dd className="text-foreground tabular-nums">
              {formatKrw(PRICE_PER_PLOT_KRW)}
            </dd>
          </div>
        </dl>

        {blocked ? (
          <div className="mt-8">
            <p role="alert" className="text-lg leading-relaxed text-foreground">
              {blocked.message}
            </p>
            <LinkButton href={blocked.href} className="mt-6 h-12 px-6 text-lg">
              {blocked.label}
            </LinkButton>
          </div>
        ) : (
          <>
            {/* 문장을 문자열 하나로 둔다. JSX 에 나눠 쓰면 띄어쓰기가 빠지는 자리가 생긴다 */}
            <p className="mt-6 text-base leading-relaxed text-muted-foreground">
              {`신청하면 이 자리가 임시로 잡힙니다. 지금 신청하면 ${formatDueKo(paymentDueAt(now))} 입금하면 됩니다. 입금 계좌는 신청한 뒤 ‘내 텃밭’에 나옵니다.`}
            </p>
            <p className="mt-2 text-base leading-relaxed text-muted-foreground">
              {missed > 0
                ? '이미 한 번 신청을 취소했거나 입금 기한을 넘겼습니다. 한 번 더 그러면 온라인으로 신청할 수 없습니다.'
                : '신청을 취소하거나 입금 기한을 넘긴 것이 두 번이 되면 온라인으로 다시 신청할 수 없습니다.'}
            </p>
            <div className="mt-8">
              <ApplyForm plotNumber={plotNumber} />
            </div>
          </>
        )}
      </div>
    </section>
  )
}
```

- [x] **Step 3: 확인**

Run: `pnpm typecheck && pnpm lint`
Expected: 오류 없음.

```bash
curl -s -o /dev/null -w "%{http_code} %{redirect_url}\n" http://localhost:3000/apply/27
curl -s -o /dev/null -w "%{http_code}\n" http://localhost:3000/apply/999
curl -s -o /dev/null -w "%{http_code}\n" http://localhost:3000/apply/abc
```

Expected: `307 http://localhost:3000/login?next=%2Fapply%2F27`, `404`, `404`.

---

### Task 8: 내 텃밭 (`/my`)

**Files:**
- Create: `components/public/PlotLocator.tsx`, `components/public/CancelApplication.tsx`, `components/public/AltDepositorForm.tsx`, `components/public/PrintButton.tsx`
- Modify: `app/(public)/my/page.tsx` (전체 교체), `components/public/Header.tsx`, `components/public/Footer.tsx`, `components/public/MobileBottomCTA.tsx`

**Interfaces:**
- Consumes: `getMyApplication`, `countMissedClaims`, `MAX_MISSED_CLAIMS`, `MyApplication` (Task 3), `readSeason` (Task 2), `formatDueKo`, `formatDateKo`, `formatDateTimeKo`, `isOverdue`, `parseKstDate` (Task 1), `formatPhone`, `altDepositorSchema` (Task 1), `CORPS` (`lib/corps.ts`), `SITE`, `SITE_BOUNDS`, `SITE_PLOTS`, `SITE_ZONES`, `sitePlot`, `plotCenter` (Task 4), `POST /api/my/application/cancel`, `POST /api/my/application/depositor` (Task 5), `CopyButton` (`components/public/CopyButton.tsx`), `logoutMember` (`app/(public)/login/actions.ts`)
- Produces: `<PlotLocator plotNumber className? />`, `<CancelApplication plotNumber />` (버튼 `신청 취소` → `취소합니다`), `<AltDepositorForm current />` (버튼 `다른 이름으로 입금했어요`), `<PrintButton />`. `/my`의 상태 라벨: `입금 대기`, `확정`, `자리가 풀렸습니다`, `신청을 취소했습니다`

- [x] **Step 1: 구획 위치 약도**

`components/public/PlotLocator.tsx` (새 파일):

```tsx
/**
 * 구획 위치 약도. 지도 엔진 없이 SVG로 그린다 (인쇄해도 그대로 나온다).
 * 위쪽이 북쪽이다.
 */
import {
  SITE,
  SITE_BOUNDS,
  SITE_PLOTS,
  plotCenter,
  sitePlot,
  type LngLat,
} from '@/lib/site-data'
import { cn } from '@/lib/utils'

const [[WEST, SOUTH], [EAST, NORTH]] = SITE_BOUNDS
/** 위도 1도를 그림의 몇 단위로 볼지. 1단위가 약 1.1m다 */
const SCALE = 100_000
const COS = Math.cos((((SOUTH + NORTH) / 2) * Math.PI) / 180)
const PAD = 10
const WIDTH = (EAST - WEST) * COS * SCALE + PAD * 2
const HEIGHT = (NORTH - SOUTH) * SCALE + PAD * 2

function project([lng, lat]: LngLat): [number, number] {
  return [(lng - WEST) * COS * SCALE + PAD, (NORTH - lat) * SCALE + PAD]
}

function pathOf(ring: LngLat[]): string {
  const points = ring.map((p) => {
    const [x, y] = project(p)
    return `${x.toFixed(1)},${y.toFixed(1)}`
  })
  return `M${points.join('L')}Z`
}

function pathsOf(kind: 'parcel' | 'structure'): string {
  return SITE.features
    .filter((f) => f.properties.kind === kind)
    .map((f) => pathOf(f.geometry.coordinates[0]))
    .join('')
}

const PARCELS = pathsOf('parcel')
const STRUCTURES = pathsOf('structure')
const PLOTS = SITE_PLOTS.map((p) => pathOf(p.ring)).join('')

export function PlotLocator({
  plotNumber,
  className,
}: {
  plotNumber: number
  className?: string
}) {
  const plot = sitePlot(plotNumber)
  if (!plot) return null
  const [cx, cy] = project(plotCenter(plot))

  return (
    <svg
      viewBox={`0 0 ${WIDTH.toFixed(1)} ${HEIGHT.toFixed(1)}`}
      role="img"
      aria-label={`농장 약도. ${plotNumber}번 구획의 위치`}
      className={cn('h-auto', className)}
    >
      <path d={PARCELS} className="fill-secondary stroke-border" strokeWidth={0.8} />
      <path d={STRUCTURES} className="fill-[#d9d6cf]" />
      <path d={PLOTS} className="fill-brand-200 stroke-background" strokeWidth={0.4} />
      <path d={pathOf(plot.ring)} className="fill-brand-700" />
      <circle
        cx={cx}
        cy={cy}
        r={9}
        className="fill-none stroke-soil-600"
        strokeWidth={1.8}
      />
    </svg>
  )
}
```

- [x] **Step 2: 취소, 실제 입금자명, 인쇄**

`components/public/CancelApplication.tsx` (새 파일):

```tsx
'use client'

/**
 * 신청 취소. 한 번 더 물어본 뒤 POST /api/my/application/cancel 을 부른다.
 * 입금 대기일 때만 보인다.
 */
import { useState } from 'react'
import { useRouter } from 'next/navigation'

import { Button } from '@/components/ui/button'

const FALLBACK = '취소하지 못했습니다. 잠시 후 다시 시도해 주세요.'

export function CancelApplication({ plotNumber }: { plotNumber: number }) {
  const router = useRouter()
  const [confirming, setConfirming] = useState(false)
  const [pending, setPending] = useState(false)
  const [error, setError] = useState<string | null>(null)

  async function cancel() {
    if (pending) return
    setPending(true)
    setError(null)
    try {
      const res = await fetch('/api/my/application/cancel', { method: 'POST' })
      if (!res.ok) {
        const body = (await res.json().catch(() => null)) as {
          error?: { message?: string }
        } | null
        setError(body?.error?.message ?? FALLBACK)
        setPending(false)
        return
      }
      // 화면을 다시 받으면 '취소' 상태가 나온다
      router.refresh()
    } catch {
      setError(FALLBACK)
      setPending(false)
    }
  }

  if (!confirming) {
    return (
      <Button
        type="button"
        variant="outline"
        onClick={() => setConfirming(true)}
        className="h-11 px-4 text-base"
      >
        신청 취소
      </Button>
    )
  }

  return (
    <div
      role="group"
      aria-label="신청 취소 확인"
      className="w-full rounded-md border border-border p-5"
    >
      <p className="text-base leading-relaxed text-foreground">
        {plotNumber}번 구획 신청을 취소할까요? 취소하면 자리가 바로 풀려 다른
        분이 신청할 수 있습니다.
      </p>
      <p className="mt-2 text-sm leading-relaxed text-muted-foreground">
        신청을 취소하거나 입금 기한을 넘긴 것이 두 번이 되면 온라인으로 다시
        신청할 수 없습니다.
      </p>
      {error && (
        <p role="alert" className="mt-3 text-base text-destructive">
          {error}
        </p>
      )}
      <div className="mt-4 flex flex-wrap gap-3">
        <Button
          type="button"
          variant="destructive"
          disabled={pending}
          onClick={cancel}
          className="h-11 px-4 text-base"
        >
          {pending ? '취소하는 중…' : '취소합니다'}
        </Button>
        <Button
          type="button"
          variant="outline"
          disabled={pending}
          onClick={() => setConfirming(false)}
          className="h-11 px-4 text-base"
        >
          그대로 둡니다
        </Button>
      </div>
    </div>
  )
}
```

`components/public/AltDepositorForm.tsx` (새 파일):

```tsx
'use client'

/**
 * "다른 이름으로 입금했어요". 통장에 찍힌 실제 입금자명을 적는다.
 * 다음 입금 확인 때 그 이름으로도 찾는다. 입금 대기일 때만 보인다.
 */
import { useState, type FormEvent } from 'react'
import { useRouter } from 'next/navigation'

import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { altDepositorSchema } from '@/lib/schemas/application'

const FALLBACK = '저장하지 못했습니다. 잠시 후 다시 시도해 주세요.'

export function AltDepositorForm({ current }: { current: string | null }) {
  const router = useRouter()
  const [open, setOpen] = useState(false)
  const [value, setValue] = useState(current ?? '')
  const [pending, setPending] = useState(false)
  const [error, setError] = useState<string | null>(null)

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (pending) return

    const parsed = altDepositorSchema.safeParse({ altDepositorName: value })
    if (!parsed.success) {
      setError(parsed.error.issues[0]?.message ?? FALLBACK)
      return
    }
    setPending(true)
    setError(null)
    try {
      const res = await fetch('/api/my/application/depositor', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ altDepositorName: value }),
      })
      if (!res.ok) {
        const body = (await res.json().catch(() => null)) as {
          error?: { message?: string }
        } | null
        setError(body?.error?.message ?? FALLBACK)
        setPending(false)
        return
      }
      setOpen(false)
      setPending(false)
      router.refresh()
    } catch {
      setError(FALLBACK)
      setPending(false)
    }
  }

  if (!open) {
    return (
      <div className="flex flex-wrap items-center gap-3">
        {current && (
          <p className="text-base text-foreground">
            실제 입금자명: <strong className="font-semibold">{current}</strong>
          </p>
        )}
        <Button
          type="button"
          variant="outline"
          onClick={() => setOpen(true)}
          className="h-11 px-4 text-base"
        >
          {current ? '입금자명 바꾸기' : '다른 이름으로 입금했어요'}
        </Button>
      </div>
    )
  }

  return (
    <form onSubmit={save} noValidate className="rounded-md border border-border p-5">
      <label
        htmlFor="alt-depositor"
        className="block text-base font-medium text-foreground"
      >
        통장에 찍힌 입금자명
      </label>
      <p className="mt-1 text-sm leading-relaxed text-muted-foreground">
        가족 이름처럼 다른 이름으로 보냈다면 그 이름을 적어 주세요. 다음 입금
        확인 때 그 이름으로도 찾습니다. 비워 두고 저장하면 지워집니다.
      </p>
      <Input
        id="alt-depositor"
        name="altDepositorName"
        type="text"
        autoComplete="off"
        maxLength={20}
        value={value}
        onChange={(event) => setValue(event.target.value)}
        aria-invalid={Boolean(error)}
        className="mt-3 h-12 text-lg md:text-lg"
      />
      {error && (
        <p role="alert" className="mt-2 text-base text-destructive">
          {error}
        </p>
      )}
      <div className="mt-4 flex flex-wrap gap-3">
        <Button type="submit" disabled={pending} className="h-11 px-4 text-base">
          {pending ? '저장하는 중…' : '저장'}
        </Button>
        <Button
          type="button"
          variant="outline"
          disabled={pending}
          onClick={() => setOpen(false)}
          className="h-11 px-4 text-base"
        >
          닫기
        </Button>
      </div>
    </form>
  )
}
```

`components/public/PrintButton.tsx` (새 파일):

```tsx
'use client'

import { Button } from '@/components/ui/button'

/** 계좌와 기한을 종이로 뽑아 두려는 사람을 위한 인쇄 버튼 */
export function PrintButton() {
  return (
    <Button
      type="button"
      variant="outline"
      onClick={() => window.print()}
      className="h-11 px-4 text-base"
    >
      이 화면 인쇄하기
    </Button>
  )
}
```

- [x] **Step 3: 페이지**

`app/(public)/my/page.tsx` (전체 교체):

```tsx
import type { Metadata } from 'next'
import type { ReactNode } from 'react'
import Link from 'next/link'
import { redirect } from 'next/navigation'

import { AltDepositorForm } from '@/components/public/AltDepositorForm'
import { CancelApplication } from '@/components/public/CancelApplication'
import { CopyButton } from '@/components/public/CopyButton'
import { LinkButton } from '@/components/public/LinkButton'
import { PlotLocator } from '@/components/public/PlotLocator'
import { PrintButton } from '@/components/public/PrintButton'
import { Button } from '@/components/ui/button'
import {
  MAX_MISSED_CLAIMS,
  countMissedClaims,
  getMyApplication,
  type MyApplication,
} from '@/lib/claims'
import { CORPS } from '@/lib/corps'
import { db } from '@/lib/db'
import {
  formatDateKo,
  formatDateTimeKo,
  formatDueKo,
  isOverdue,
  parseKstDate,
} from '@/lib/deadline'
import { ERRORS } from '@/lib/errors'
import { getMember } from '@/lib/member-guard'
import { PLOT_AREA_PYEONG, formatKrw } from '@/lib/pricing'
import { formatPhone } from '@/lib/schemas/application'
import { readSeason } from '@/lib/season'
import { SITE_ZONES } from '@/lib/site-data'

import { logoutMember } from '../login/actions'

export const metadata: Metadata = {
  title: '내 텃밭',
  robots: { index: false, follow: false },
}

const BIG = 'h-12 px-6 text-lg'
const CONTACT_LINK = 'text-brand-700 underline underline-offset-4'

/**
 * 내 텃밭. 세션의 회원 ID로만 읽는다 (주소로 신청 ID를 받지 않는다).
 *
 * 참고: docs/02-design/features/site-renewal-2027.design.md 6.4
 */
export default async function MyPage() {
  const member = await getMember()
  if (!member) redirect(`/login?next=${encodeURIComponent('/my')}`)

  const now = new Date()
  const season = await readSeason(db, now)
  const [mine, missed] = await Promise.all([
    getMyApplication(db, member.userId, season.seasonYear),
    countMissedClaims(db, member.userId, season.seasonYear),
  ])
  const canApply = missed < MAX_MISSED_CLAIMS

  return (
    <section className="py-12 sm:py-20" aria-labelledby="my-heading">
      <div className="mx-auto max-w-3xl px-4 sm:px-6 lg:px-8">
        <h1
          id="my-heading"
          className="font-heading text-h2 leading-tight font-bold tracking-tight text-foreground"
        >
          내 텃밭
        </h1>

        <div className="mt-10">
          {!mine && <Empty canApply={canApply} />}
          {mine?.application.status === 'PENDING_PAYMENT' && (
            <Pending mine={mine} now={now} />
          )}
          {mine?.application.status === 'CONFIRMED' && (
            <Confirmed
              mine={mine}
              seasonYear={season.seasonYear}
              openDate={season.seasonOpenDate}
            />
          )}
          {mine?.application.status === 'RELEASED' && (
            <Released mine={mine} canApply={canApply} />
          )}
          {mine?.application.status === 'CANCELLED' && (
            <Cancelled mine={mine} canApply={canApply} />
          )}
        </div>

        <form action={logoutMember} className="mt-14 print:hidden">
          <Button type="submit" variant="outline" className="h-11 px-4 text-base">
            로그아웃
          </Button>
        </form>
      </div>
    </section>
  )
}

/** 상태 라벨, 구획 번호, 위치 약도 */
function PlotHeading({ mine, label }: { mine: MyApplication; label: string }) {
  const { application } = mine
  const zone = SITE_ZONES.find((z) => z.zone === mine.zone)

  return (
    <div className="flex items-start justify-between gap-6">
      <div>
        <p className="text-sm font-medium text-brand-700">{label}</p>
        <p className="mt-2 font-heading text-h1 leading-[1.2] font-bold tracking-[-0.01em] text-foreground tabular-nums">
          {application.plotNumber}번 구획
        </p>
        <p className="mt-3 text-base text-muted-foreground">
          밭 {mine.zone}
          {zone ? ` · ${zone.name}` : ''} · {PLOT_AREA_PYEONG}평
        </p>
        <p className="mt-1 text-base text-muted-foreground">
          신청자 {application.applicantName} ·{' '}
          <span className="whitespace-nowrap tabular-nums">
            {formatPhone(application.applicantPhone)}
          </span>
        </p>
        <Link
          href={`/apply?plot=${application.plotNumber}`}
          className={`mt-3 inline-block text-sm print:hidden ${CONTACT_LINK}`}
        >
          지도에서 위치 보기
        </Link>
      </div>
      <PlotLocator
        plotNumber={application.plotNumber}
        className="w-24 shrink-0 sm:w-32"
      />
    </div>
  )
}

function Row({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="flex flex-col gap-1 py-4 sm:flex-row sm:items-center sm:gap-6">
      <dt className="w-24 shrink-0 text-sm text-muted-foreground">{label}</dt>
      <dd className="flex flex-wrap items-center gap-3 text-lg font-medium text-foreground">
        {children}
      </dd>
    </div>
  )
}

function Pending({ mine, now }: { mine: MyApplication; now: Date }) {
  const { application } = mine
  const corp = CORPS[mine.corp]
  const overdue = isOverdue(application.paymentDueAt, now)

  return (
    <>
      <PlotHeading mine={mine} label="입금 대기" />

      {overdue && (
        <p
          role="alert"
          className="mt-6 rounded-md border border-destructive/40 bg-destructive/10 p-4 text-base leading-relaxed text-foreground"
        >
          기한이 지났습니다. 입금하셨다면 다음 확인 때 확정됩니다. 입금 전이라면
          자리가 풀릴 수 있습니다.
        </p>
      )}

      <dl className="mt-8 divide-y divide-border border-y border-border">
        <Row label="입금 계좌">
          <span className="text-xl tracking-tight tabular-nums">
            {corp.bank} {corp.account}
          </span>
          <CopyButton
            text={corp.account.replace(/-/g, '')}
            label="계좌번호 복사"
            className="h-10 px-3 text-sm print:hidden"
          />
        </Row>
        <Row label="예금주">{corp.holder}</Row>
        <Row label="금액">
          <span className="tabular-nums">{formatKrw(application.amountKrw)}</span>
        </Row>
        <Row label="입금자명">
          <span className="text-xl tracking-tight">{application.depositorName}</span>
          <CopyButton
            text={application.depositorName}
            label="입금자명 복사"
            className="h-10 px-3 text-sm print:hidden"
          />
        </Row>
        <Row label="입금 기한">{formatDueKo(application.paymentDueAt)}</Row>
      </dl>

      <ul className="mt-6 space-y-2 text-base leading-relaxed text-muted-foreground">
        <li>
          입금자명을 위에 적힌 그대로 써 주세요. 이름 뒤의 숫자는 구획
          번호입니다.
        </li>
        <li>
          입금 확인은 하루 한 번 밤에 합니다. 입금 다음 날 다시 확인해 주세요.
        </li>
        <li>여월농장은 전화나 문자로 입금을 요구하지 않습니다.</li>
      </ul>

      <div className="mt-8 space-y-4 print:hidden">
        <AltDepositorForm current={application.altDepositorName} />
        <div className="flex flex-wrap gap-3">
          <PrintButton />
          <CancelApplication plotNumber={application.plotNumber} />
        </div>
      </div>
    </>
  )
}

function Confirmed({
  mine,
  seasonYear,
  openDate,
}: {
  mine: MyApplication
  seasonYear: number
  openDate: string | null
}) {
  const opening = openDate ? parseKstDate(openDate) : null

  return (
    <>
      <PlotHeading mine={mine} label="확정" />
      <p className="mt-8 text-lg leading-relaxed text-foreground">
        입금을 확인했습니다. {seasonYear} 시즌 동안 이 자리가{' '}
        {mine.application.applicantName} 님의 텃밭입니다.
      </p>
      <p className="mt-3 text-base leading-relaxed text-muted-foreground">
        {opening
          ? `개장일은 ${formatDateKo(opening)}입니다.`
          : '개장일은 공지사항으로 안내합니다.'}
      </p>
      <div className="mt-8 flex flex-wrap gap-3 print:hidden">
        <PrintButton />
        <LinkButton href="/notice" variant="outline" className="h-11 px-4 text-base">
          공지사항 보기
        </LinkButton>
      </div>
      <p className="mt-6 text-sm leading-relaxed text-muted-foreground print:hidden">
        확정된 뒤에 취소하려면{' '}
        <Link href="/contact" className={CONTACT_LINK}>
          전화 상담 요청
        </Link>
        을 남겨 주세요.
      </p>
    </>
  )
}

function Released({ mine, canApply }: { mine: MyApplication; canApply: boolean }) {
  return (
    <>
      <p className="text-sm font-medium text-soil-600">자리가 풀렸습니다</p>
      <p className="mt-2 font-heading text-h2 leading-tight font-bold tracking-tight text-foreground">
        입금 기한이 지나 {mine.application.plotNumber}번 구획이 풀렸습니다.
      </p>
      <p className="mt-4 text-base leading-relaxed text-muted-foreground">
        입금했는데 자리가 풀렸다면{' '}
        <Link href="/contact" className={CONTACT_LINK}>
          전화 상담 요청
        </Link>
        을 남겨 주세요. 확인해서 연락드립니다.
      </p>
      <Again canApply={canApply} label="다시 고르기" />
    </>
  )
}

function Cancelled({ mine, canApply }: { mine: MyApplication; canApply: boolean }) {
  const { application } = mine

  return (
    <>
      <p className="text-sm font-medium text-soil-600">
        {application.cancelledBy === 'ADMIN'
          ? '신청이 취소됐습니다'
          : '신청을 취소했습니다'}
      </p>
      <p className="mt-2 font-heading text-h2 leading-tight font-bold tracking-tight text-foreground">
        {application.plotNumber}번 구획 신청이 취소됐습니다.
      </p>
      {application.cancelledAt && (
        <p className="mt-4 text-base text-muted-foreground">
          취소된 때: {formatDateTimeKo(application.cancelledAt)}
        </p>
      )}
      {application.refundStatus === 'DUE' && (
        <p className="mt-2 text-base text-foreground">환불 진행 중입니다.</p>
      )}
      {application.refundStatus === 'DONE' && (
        <p className="mt-2 text-base text-foreground">
          환불 완료
          {application.refundedAt
            ? ` (${formatDateKo(application.refundedAt)})`
            : ''}
        </p>
      )}
      <Again canApply={canApply} label="다시 고르기" />
    </>
  )
}

function Empty({ canApply }: { canApply: boolean }) {
  return (
    <>
      <p className="text-lg font-medium text-foreground">
        아직 신청한 구획이 없습니다.
      </p>
      <p className="mt-2 text-base leading-relaxed text-muted-foreground">
        지도에서 빈 자리를 골라 신청할 수 있습니다.
      </p>
      <Again canApply={canApply} label="자리 고르러 가기" />
    </>
  )
}

/** 다시 신청하러 가는 버튼. 두 번 놓쳤으면 전화 상담 요청으로 안내한다 */
function Again({ canApply, label }: { canApply: boolean; label: string }) {
  if (!canApply) {
    return (
      <p className="mt-6 text-base leading-relaxed text-foreground">
        {ERRORS.TOO_MANY_RELEASES.message}{' '}
        <Link href="/contact" className={CONTACT_LINK}>
          전화 상담 요청하기
        </Link>
      </p>
    )
  }
  return (
    <LinkButton href="/apply" className={`mt-6 ${BIG}`}>
      {label}
    </LinkButton>
  )
}
```

- [x] **Step 4: 인쇄할 때 머리글·바닥글·고정 버튼 숨기기**

세 파일에서 맨 바깥 요소의 `className`에 `print:hidden`을 더한다. 휴대폰 화면 아래에 고정된 '분양 신청하기' 버튼은 신청 흐름에서 내용을 가리므로 `/login`과 `/my`에서도 숨긴다.

- `components/public/Header.tsx`: `<header className="sticky top-0 z-40 w-full border-b border-border bg-background">` → `<header className="sticky top-0 z-40 w-full border-b border-border bg-background print:hidden">`
- `components/public/Footer.tsx`: `<footer className="mt-auto border-t border-border bg-muted/30">` → `<footer className="mt-auto border-t border-border bg-muted/30 print:hidden">`
- `components/public/MobileBottomCTA.tsx`: `<div className="md:hidden fixed bottom-0 …">`의 클래스 맨 뒤에 ` print:hidden`을 붙인다. 숨기는 조건(`hidden`)과 그 위의 주석을 아래로 바꾼다

```tsx
/**
 * 모바일에서 화면 하단에 고정되는 "분양 신청" CTA 버튼.
 * 신청 흐름(/apply, /login, /my)과 /admin 경로에서는 표시하지 않음.
 */
```

```tsx
  const hidden = ['/apply', '/login', '/my', '/admin'].some(
    (prefix) => pathname === prefix || pathname.startsWith(`${prefix}/`)
  )
```

- [x] **Step 5: 확인**

Run: `pnpm typecheck && pnpm lint`
Expected: 오류 없음.

```bash
curl -s -o /dev/null -w "%{http_code} %{redirect_url}\n" http://localhost:3000/my
```

Expected: `307 http://localhost:3000/login?next=%2Fmy`.

---

### Task 9: 화면 테스트 (Playwright)

지도에서 구획을 누르는 것, 목록에서 골라 로그인으로 가는 것, 신청하고 내 텃밭에서 확인한 뒤 취소하는 것을 실제 브라우저로 돌린다. 개발 서버와 개발용 DB(`local.db`)를 쓴다. 로그인은 테스트가 회원 세션 쿠키를 직접 만들어 넣는다(앱에는 시험용 로그인이 없다).

**Files:**
- Create: `playwright.config.ts`, `tests/e2e/helpers.ts`, `tests/e2e/global-setup.ts`, `tests/e2e/apply.spec.ts`
- Modify: `package.json`, `.gitignore`

**Interfaces:**
- Consumes: 작업 6~8의 화면과 글자, `GET /api/plots/status`
- Produces: `pnpm test:e2e`. `tests/e2e/helpers.ts`의 `openDevDb()`, `prepareE2e(client)`, `restoreE2e(client)`, `clearE2eApplications(client)`, `firstAvailablePlot(client)`, `memberCookie()`

테스트가 개발용 DB에서 하는 일:

- 시작할 때 접수 설정(`RECRUITMENT_OPEN`, `RECRUITMENT_OPENS_AT`)을 `E2E_SAVED_RECRUITMENT`에 적어 두고 접수를 연다. 끝나면 되돌리고 그 줄을 지운다. 앞선 실행이 중간에 끊겼으면 그때 적어 둔 값을 그대로 쓴다.
- 시험 회원(`e2e-user-1`)과 그 회원의 신청·변경 기록만 만들고 지운다.
- `TURSO_DATABASE_URL`이 `file:`로 시작하지 않으면 멈춘다. 실제 DB에서는 돌지 않는다.

- [x] **Step 1: 설정과 도우미**

`playwright.config.ts` (새 파일):

```ts
import { defineConfig, devices } from '@playwright/test'

/**
 * 화면 테스트. 개발 서버(http://localhost:3000)와 개발용 DB(local.db)를 쓴다.
 * 개발 서버가 떠 있으면 그대로 쓰고, 없으면 띄운다.
 * 로그인은 tests/e2e/helpers.ts 가 회원 세션 쿠키를 직접 만들어 넣는다.
 */
export default defineConfig({
  testDir: './tests/e2e',
  globalSetup: './tests/e2e/global-setup.ts',
  fullyParallel: false,
  workers: 1,
  timeout: 60_000,
  expect: { timeout: 10_000 },
  reporter: 'list',
  use: {
    baseURL: 'http://localhost:3000',
    trace: 'retain-on-failure',
  },
  projects: [
    {
      // 휴대폰 화면을 기준으로 본다
      name: 'mobile',
      use: {
        ...devices['Pixel 7'],
        // 지도(WebGL2)가 화면 없는 브라우저에서도 그려지게 한다
        launchOptions: {
          args: [
            '--use-gl=angle',
            '--use-angle=swiftshader',
            '--enable-unsafe-swiftshader',
            '--ignore-gpu-blocklist',
          ],
        },
      },
    },
  ],
  webServer: {
    command: 'pnpm dev',
    url: 'http://localhost:3000/login',
    reuseExistingServer: true,
    timeout: 120_000,
  },
})
```

`tests/e2e/helpers.ts` (새 파일):

```ts
/**
 * 화면 테스트 도우미. 개발용 DB(local.db)를 직접 만진다.
 *
 * - 실제 DB에서는 돌지 않는다 (TURSO_DATABASE_URL 이 file: 로 시작해야 한다)
 * - 시험 회원(e2e-user-1)과 그 회원의 신청만 만들고 지운다
 * - 접수 설정은 기억해 두었다가 끝나면 되돌린다
 */
import path from 'node:path'

import { createClient, type Client } from '@libsql/client'
import { config } from 'dotenv'
import { encode } from 'next-auth/jwt'

config({ path: path.resolve(process.cwd(), '.env.local'), quiet: true })

export const E2E_USER_ID = 'e2e-user-1'
/** 회원 세션 쿠키 이름 (http). lib/member-auth.ts 와 같아야 한다 */
export const MEMBER_COOKIE = 'yeowol.member-session'

const SAVED_KEY = 'E2E_SAVED_RECRUITMENT'
const RECRUITMENT_KEYS = ['RECRUITMENT_OPEN', 'RECRUITMENT_OPENS_AT']

export function openDevDb(): Client {
  const url = process.env.TURSO_DATABASE_URL ?? ''
  if (!url.startsWith('file:')) {
    throw new Error(
      '화면 테스트는 로컬 SQLite 파일에서만 돌린다 (TURSO_DATABASE_URL 이 file: 로 시작해야 한다)'
    )
  }
  return createClient({ url })
}

async function setSetting(client: Client, key: string, value: string) {
  await client.execute({
    sql: 'INSERT INTO settings (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value',
    args: [key, value],
  })
}

/** 시험 회원의 신청과 변경 기록을 지우고 잡고 있던 구획을 푼다 */
export async function clearE2eApplications(client: Client): Promise<void> {
  await client.execute({
    sql: "UPDATE plots SET status = 'AVAILABLE', application_id = NULL WHERE application_id IN (SELECT id FROM applications WHERE user_id = ?)",
    args: [E2E_USER_ID],
  })
  await client.execute({
    sql: 'DELETE FROM audit_logs WHERE actor = ?',
    args: [`user:${E2E_USER_ID}`],
  })
  await client.execute({
    sql: 'DELETE FROM applications WHERE user_id = ?',
    args: [E2E_USER_ID],
  })
}

/** 접수를 열고 시험 회원을 만든다 */
export async function prepareE2e(client: Client): Promise<void> {
  const rows = await client.execute(
    `SELECT key, value FROM settings WHERE key IN ('${RECRUITMENT_KEYS.join("','")}')`
  )
  const saved: Record<string, string> = {}
  for (const row of rows.rows) saved[String(row.key)] = String(row.value)
  // 앞선 실행이 중간에 끊겼으면 그때 적어 둔 값을 그대로 둔다
  await client.execute({
    sql: 'INSERT OR IGNORE INTO settings (key, value) VALUES (?, ?)',
    args: [SAVED_KEY, JSON.stringify(saved)],
  })

  await setSetting(client, 'RECRUITMENT_OPEN', 'true')
  await setSetting(client, 'RECRUITMENT_OPENS_AT', '2020-01-01T00:00:00+09:00')
  await client.execute({
    sql: "INSERT OR IGNORE INTO users (id, provider, provider_account_id) VALUES (?, 'kakao', 'e2e-1')",
    args: [E2E_USER_ID],
  })
  await clearE2eApplications(client)
}

/** 시험 자료를 지우고 접수 설정을 되돌린다 */
export async function restoreE2e(client: Client): Promise<void> {
  await clearE2eApplications(client)
  await client.execute({ sql: 'DELETE FROM users WHERE id = ?', args: [E2E_USER_ID] })

  const row = await client.execute({
    sql: 'SELECT value FROM settings WHERE key = ?',
    args: [SAVED_KEY],
  })
  if (row.rows.length === 0) return
  const saved = JSON.parse(String(row.rows[0].value)) as Record<string, string>
  for (const key of RECRUITMENT_KEYS) {
    if (key in saved) {
      await setSetting(client, key, saved[key])
    } else {
      await client.execute({ sql: 'DELETE FROM settings WHERE key = ?', args: [key] })
    }
  }
  await client.execute({ sql: 'DELETE FROM settings WHERE key = ?', args: [SAVED_KEY] })
}

export async function firstAvailablePlot(client: Client): Promise<number> {
  const result = await client.execute(
    "SELECT plot_number FROM plots WHERE status = 'AVAILABLE' AND season_year = (SELECT CAST(value AS INTEGER) FROM settings WHERE key = 'CURRENT_SEASON_YEAR') ORDER BY plot_number LIMIT 1"
  )
  if (result.rows.length === 0) throw new Error('선택 가능한 구획이 없다')
  return Number(result.rows[0].plot_number)
}

/** 시험 회원의 세션 쿠키. 앱이 쓰는 것과 같은 방식으로 만든다 */
export async function memberCookie() {
  const secret = process.env.NEXTAUTH_SECRET
  if (!secret) throw new Error('NEXTAUTH_SECRET 이 없다 (.env.local)')
  const value = await encode({
    token: { role: 'member', userId: E2E_USER_ID },
    secret,
    salt: MEMBER_COOKIE,
    maxAge: 60 * 60,
  })
  return {
    name: MEMBER_COOKIE,
    value,
    domain: 'localhost',
    path: '/',
    httpOnly: true,
    sameSite: 'Lax' as const,
  }
}
```

`tests/e2e/global-setup.ts` (새 파일):

```ts
import { openDevDb, prepareE2e, restoreE2e } from './helpers'

/** 테스트 앞뒤로 개발용 DB를 준비하고 되돌린다. 돌려주는 함수가 끝날 때 불린다 */
export default async function globalSetup() {
  const client = openDevDb()
  await prepareE2e(client)
  client.close()

  return async () => {
    const after = openDevDb()
    await restoreE2e(after)
    after.close()
  }
}
```

- [x] **Step 2: 테스트**

`tests/e2e/apply.spec.ts` (새 파일):

```ts
import { expect, test, type Page } from '@playwright/test'

import { SITE_BOUNDS, plotCenter, sitePlot } from '@/lib/site-data'

import {
  clearE2eApplications,
  firstAvailablePlot,
  memberCookie,
  openDevDb,
} from './helpers'

test.describe.configure({ mode: 'serial' })

let plot: number

test.beforeAll(async () => {
  const client = openDevDb()
  await clearE2eApplications(client)
  plot = await firstAvailablePlot(client)
  client.close()
})

async function statusOf(
  request: import('@playwright/test').APIRequestContext,
  plotNumber: number
): Promise<string | undefined> {
  const body = (await (await request.get('/api/plots/status')).json()) as {
    plots: { n: number; s: string }[]
  }
  return body.plots.find((p) => p.n === plotNumber)?.s
}

/** 웹 메르카토르에서의 가로·세로 위치 (0~1) */
const worldX = (lng: number) => (lng + 180) / 360
const worldY = (lat: number) =>
  (1 - Math.asinh(Math.tan((lat * Math.PI) / 180)) / Math.PI) / 2

/**
 * 지도 상자 안에서 구획 중심이 놓이는 자리(px). 지도가 처음 뜬 화면 기준이다.
 * 지도는 부지 전체를 여백 28px 을 두고 상자에 맞춘다 (components/public/SiteMap.tsx).
 */
function pixelOf(plotNumber: number, width: number, height: number) {
  const plot = sitePlot(plotNumber)
  if (!plot) throw new Error(`없는 구획: ${plotNumber}`)
  const [[west, south], [east, north]] = SITE_BOUNDS
  const pad = 28
  const scale = Math.min(
    (width - pad * 2) / (worldX(east) - worldX(west)),
    (height - pad * 2) / (worldY(south) - worldY(north))
  )
  const [lng, lat] = plotCenter(plot)
  return {
    x: width / 2 + (worldX(lng) - (worldX(west) + worldX(east)) / 2) * scale,
    y: height / 2 + (worldY(lat) - (worldY(south) + worldY(north)) / 2) * scale,
  }
}

/** 지도가 다 뜨기를 기다리고, 머리글 바로 아래로 올린 뒤 상자의 자리를 돌려준다 */
async function openMap(page: Page) {
  await page.goto('/apply')
  // 브이월드 타일을 받아야 한다 (인터넷 연결 필요)
  const map = page.locator('[data-map-ready="true"]')
  await expect(map).toBeVisible({ timeout: 30_000 })
  await map.evaluate((el) => {
    window.scrollTo(0, el.getBoundingClientRect().top + window.scrollY - 72)
  })
  const box = await map.boundingBox()
  if (!box) throw new Error('지도 상자가 없다')
  return box
}

test('지도가 제 크기로 뜨고 범례가 보인다', async ({ page }) => {
  const box = await openMap(page)

  await expect(page.getByRole('heading', { level: 1 })).toHaveText('자리 고르기')
  await expect(page.getByRole('list', { name: '구획 색 안내' })).toContainText(
    '선택 가능'
  )
  await expect(page.getByRole('button', { name: '기울여 보기' })).toBeVisible()

  // 지도 그림이 상자를 가득 채운다
  expect(box.height).toBeGreaterThan(400)
  const canvas = await page.locator('canvas.maplibregl-canvas').boundingBox()
  expect(canvas?.height).toBeCloseTo(box.height, -1)
  expect(canvas?.width).toBeCloseTo(box.width, -1)
})

test('지도에서 구획을 누르면 아래 패널에 그 구획이 나온다', async ({ page }) => {
  const box = await openMap(page)
  const panel = page.getByTestId('plot-panel')

  // 구획 한가운데를 누른다
  const exact = pixelOf(27, box.width, box.height)
  await page.touchscreen.tap(box.x + exact.x, box.y + exact.y)
  await expect(panel).toContainText('27번 구획')
  await expect(panel.getByRole('link', { name: '이 자리 신청' })).toHaveAttribute(
    'href',
    '/apply/27'
  )

  // 구획 밖을 살짝 빗나가게 눌러도 가장 가까운 구획이 잡힌다
  const near = pixelOf(1, box.width, box.height)
  await page.touchscreen.tap(box.x + near.x, box.y + near.y - 12)
  await expect(panel).toContainText('1번 구획')
})

test('로그인 없이 목록에서 고르면 로그인 화면으로 간다', async ({ page }) => {
  await page.goto('/apply')
  await page.getByRole('button', { name: '목록으로 보기' }).click()
  await page
    .getByRole('button', { name: `${plot}번 구획, 선택 가능`, exact: true })
    .click()

  const panel = page.getByTestId('plot-panel')
  await expect(panel).toContainText(`${plot}번 구획`)
  await expect(panel).toContainText('100,000원')

  await panel.getByRole('link', { name: '이 자리 신청' }).click()

  await expect(page).toHaveURL(new RegExp(`/login\\?next=%2Fapply%2F${plot}$`))
  await expect(page.getByRole('button', { name: '카카오 로그인' })).toBeVisible()
})

test('신청하고 내 텃밭에서 확인한 뒤 취소한다', async ({
  page,
  context,
  request,
}) => {
  await context.addCookies([await memberCookie()])

  // 신청 화면
  await page.goto(`/apply/${plot}`)
  await expect(page.getByRole('heading', { level: 1 })).toHaveText(
    `${plot}번 구획 신청`
  )
  await expect(page.getByText(/밤 12시까지 입금하면 됩니다\./)).toBeVisible()

  // 빈 채로 누르면 입력란 아래에 안내가 나오고 넘어가지 않는다
  await page.getByRole('button', { name: '신청하기' }).click()
  await expect(page.getByText('이름을 두 글자 이상 적어 주세요.')).toBeVisible()
  await expect(page.getByText('이용약관에 동의해 주세요.')).toBeVisible()

  await page.getByLabel('이름', { exact: true }).fill('시험이')
  await page.getByLabel('휴대폰 번호', { exact: true }).fill('010-0000-0001')
  await page.getByLabel('이용약관에 동의합니다').check()
  await page.getByLabel('개인정보 수집·이용에 동의합니다').check()
  await page.getByRole('button', { name: '신청하기' }).click()

  // 내 텃밭: 입금 대기
  await expect(page).toHaveURL(/\/my$/)
  await expect(page.getByText('입금 대기', { exact: true })).toBeVisible()
  await expect(page.getByText(`${plot}번 구획`, { exact: true })).toBeVisible()
  await expect(page.getByText(`시험이${plot}`, { exact: true })).toBeVisible()
  await expect(page.getByText(/밤 12시까지$/)).toBeVisible()
  await expect(page.getByText('100,000원', { exact: true })).toBeVisible()
  await expect(
    page.getByText('여월농장은 전화나 문자로 입금을 요구하지 않습니다.')
  ).toBeVisible()
  expect(await statusOf(request, plot)).toBe('H')

  // 이미 신청한 사람이 신청 화면에 오면 내 텃밭으로 돌아온다
  await page.goto(`/apply/${plot}`)
  await expect(page).toHaveURL(/\/my$/)

  // 다른 이름으로 입금했어요
  await page.getByRole('button', { name: '다른 이름으로 입금했어요' }).click()
  await page.getByLabel('통장에 찍힌 입금자명').fill('김영희')
  await page.getByRole('button', { name: '저장', exact: true }).click()
  await expect(page.getByText('실제 입금자명:')).toContainText('김영희')

  // 취소
  await page.getByRole('button', { name: '신청 취소' }).click()
  await page.getByRole('button', { name: '취소합니다' }).click()
  await expect(page.getByText('신청을 취소했습니다', { exact: true })).toBeVisible()
  await expect(page.getByRole('link', { name: '다시 고르기' })).toBeVisible()
  expect(await statusOf(request, plot)).toBe('A')
})
```

- [x] **Step 3: 명령과 산출물 제외**

`package.json`의 `scripts`에서 `"test:watch": "vitest",` 줄 아래에 한 줄을 더한다.

```json
    "test:e2e": "playwright test",
```

`.gitignore`의 `# testing` 묶음을 아래로 바꾼다.

```
# testing
/coverage
/test-results/
/playwright-report/
```

- [x] **Step 4: 실행**

Run: `pnpm test:e2e`
Expected: `4 passed`. 개발 서버가 꺼져 있으면 Playwright가 띄운다. 지도 테스트 둘은 브이월드 타일을 받아야 해서 인터넷 연결이 필요하다.

실행 뒤 개발용 DB가 원래대로인지 본다.

Run: `pnpm tsx scripts/check-db.ts`
Expected: 시험 회원과 신청이 남아 있지 않고, `RECRUITMENT_OPENS_AT`이 실행 전 값 그대로다.

Run: `pnpm test && pnpm typecheck && pnpm lint`
Expected: 모두 통과. Vitest는 `tests/**/*.test.ts`만 돌리므로 `tests/e2e/*.spec.ts`는 건드리지 않는다.

---

### Task 10: 전체 확인과 문서

**Files:**
- Modify: `docs/03-do/features/site-renewal-2027-step3.do.md` (이 문서), `docs/01-plan/features/site-renewal-2027.plan.md` (10장), `docs/02-design/features/site-renewal-2027.design.md` (6장, 9.2, 13장, 16장), `CLAUDE.md`

- [x] **Step 1: 전체 검사**

Run: `pnpm test`
Expected: 전체 PASS.

Run: `pnpm typecheck && pnpm lint`
Expected: 오류 없음.

개발 서버를 끄고 빌드한다(둘이 `.next`를 함께 쓴다).

Run: `pnpm build`
Expected: 성공. 라우트 목록에 `/apply`, `/apply/[plotNumber]`, `/my`, `/api/plots/status`, `/api/applications`, `/api/my/application/cancel`, `/api/my/application/depositor`가 있다. `.next/static/media/`에 `maplibre-gl-worker.*.mjs`가 있다.

- [x] **Step 2: 눈으로 보는 확인**

개발 서버를 다시 띄우고 휴대폰 크기와 PC 크기로 본다. 로컬 DB의 접수 시작 시각을 잠깐 과거로 바꾸고, 끝나면 되돌린다.

| 화면 | 볼 것 |
|---|---|
| `/apply` (접수 전) | 위쪽에 "2월 1일(월) 오전 10시부터 신청할 수 있습니다." 구획을 눌러도 신청 버튼 대신 같은 안내가 나온다 |
| `/apply` (지도) | 항공사진 위에 필지 경계(흰 점선), 시설(회색), 구획(초록). 처음 화면에 농장 전체가 들어온다. 구획을 누르면 흰 테두리가 생기고 아래 패널에 번호가 나온다. 확대하면 번호가 보인다. [기울여 보기]를 누르면 시설이 블록으로 선다 |
| `/apply` (목록) | 밭 구역 8개, 구획 버튼 102개. 휴대폰에서 한 줄에 5개 |
| `/apply?plot=28&near=28,31,45` | 28번이 골라져 있고 세 구획에 노란 테두리 |
| `/apply/27` | 이름, 휴대폰 번호, 동의 두 개, [신청하기]만 있다. 글자와 버튼이 크다 |
| `/my` (입금 대기) | 구획 번호, 약도, 계좌·예금주·금액·입금자명·기한, 안내 세 줄, 버튼. 호정 땅(1~64번)과 KJ팜 땅(65~102번)에서 계좌가 다르게 나온다 |
| `/my` (확정, 해제, 취소) | DB에서 상태를 바꿔 가며 본다 |
| `/my` 인쇄 미리보기 | 머리글·바닥글·버튼이 빠지고 구획과 계좌만 남는다 |

- [x] **Step 3: 문서 갱신**

- 이 문서: 상태를 '완료'로 바꾸고, 체크 상자를 채우고, 실행하면서 달라진 것을 적는다.
- 계획서 10장: '끝난 것'에 3단계를 더하고, '다음에 할 일'을 4단계(입금 대조)로 바꾼다. "4단계를 시작할 때 알아 둘 것"을 적는다.
- 설계서: 6장·9.2·13장에 "구현하면서 더한 것(3단계)"를, 16장에 "3단계에서 확인한 것"을 더한다.
- CLAUDE.md: 진행 상태의 3단계를 ✅로, 디렉토리 구조와 명령어에 새 파일과 `pnpm test:e2e`를 더한다.

---

## 확인한 결과 (2026-12-07)

| 확인 | 결과 |
|---|---|
| `pnpm test` | 21개 파일, 204개 통과 (2단계까지 66개 + 이번 138개) |
| 동시 신청 | 같은 구획에 10명이 동시에 신청하면 1명만 성공하고 9명은 `PLOT_TAKEN`. 연결 셋(서버 세 대)으로 나눠도 같다. 다섯 번 되풀이해 모두 통과 |
| `pnpm test:e2e` | 4개 통과: 지도가 제 크기로 뜬다 / 지도에서 구획을 누르면 패널에 나온다 / 로그인 없이 고르면 로그인으로 간다 / 신청 → 내 텃밭 → 실제 입금자명 → 취소. 실행 뒤 개발용 DB는 실행 전과 같다 |
| `pnpm typecheck`, `pnpm lint` | 오류 없음. 린트 경고 5개는 전부터 있던 것(`scripts/bank-check`, `AnnouncementEditor`) |
| `pnpm build` | 성공. `/apply`, `/apply/[plotNumber]`, `/my`, `/api/plots/status`, `/api/applications`, `/api/my/application/cancel`, `/api/my/application/depositor`가 있고 `.next/static/media/`에 `maplibre-gl-worker.*.mjs`가 있다 |
| 응답 | `/apply/success`·`/apply/status` → 307 `/my`. 로그인 없이 `/apply/27` → 307 `/login?next=%2Fapply%2F27`, `/my` → 307 `/login?next=%2Fmy`. `/apply/999`·`/apply/abc` → 404. 쿠키 없이 `POST /api/applications`·`/api/my/application/cancel` → 401 |
| 화면 (화면 없는 Chromium, 휴대폰 390×844와 PC 1280×900) | 접수 전 안내, 지도(항공사진·필지 경계·시설·구획), 구획 선택과 패널, 기울여 보기, 목록, 가까운 빈 구획 표시, 확대했을 때의 구획 번호, 신청 폼과 입력 오류, "방금 다른 분이 먼저" 뒤의 가까운 구획 버튼, 내 텃밭의 입금 대기·기한 지남·확정·해제·취소(환불 진행), 인쇄 화면을 찍어서 봤다. 호정 땅(26번)은 호정 계좌, KJ팜 땅(100번)은 KJ팜 계좌(예금주 케이제이팜)가 나온다 |
| 화면 (Aside, 실제 그래픽카드) | `/apply`의 지도가 뜨고 캔버스가 상자를 채운다 |

하지 않은 것:

- 카카오·구글로 실제 로그인한 뒤 `/apply/27`로 돌아오는 것은 다시 해 보지 않았다. 로그인 뒤 돌아가는 경로는 2단계에서 확인했고, 이번에는 로그인으로 보내는 주소(`/login?next=%2Fapply%2F27`)까지 확인했다.
- 실제 휴대폰에서는 보지 않았다. 손가락으로 구획을 누르는 감각과 어르신 사용성은 8단계에서 본다.
- 접수 첫날 수준의 부하(수백 명이 20초마다 상태를 받는 것)는 재지 않았다.

## Self-Review

**설계서와 맞춰 본 것**

| 설계서 | 작업 |
|---|---|
| 3.2 조건부 UPDATE + 부분 유니크 인덱스, `BEGIN IMMEDIATE` | 2, 3 |
| 6.1 화면 4단계, 접수 전 안내, 이미 신청한 사람은 `/my`로, 옛 주소 넘기기 | 6, 7, 8 |
| 6.2 임시 확보의 순서와 오류 6개, 휴대폰 번호 정리 | 1, 3, 5, 7 |
| 6.3 입금 기한 | 1 |
| 6.4 내 텃밭의 상태 5개, 취소, 실제 입금자명 | 3, 5, 8 |
| 6.5 구획 상태 조회, 20초마다 | 4, 5, 6 |
| 9.2 지도, 색과 범례, 선택 시트, 기울여 보기, 목록, 지도가 안 뜰 때 | 6 |
| 12장 내 정보만 보기, 공개 응답, 요청 제한 | 3, 5 |
| 13장 단위·DB·권한·화면 테스트 | 1~5, 9 |

**이번 단계에서 하지 않는 것**

- 입금 대조, 확정, 일괄 해제, 되살리기 (4단계). `/my`의 확정·해제 화면은 만들어 두고, 그 상태를 만드는 길은 4단계에서 생긴다.
- 전화 상담 요청 화면 `/contact` (5단계). '내 텃밭'과 신청 화면의 링크는 미리 걸어 둔다.
- 어드민의 구획 현황 지도, 구획 잠그기, 대리 신청 (6단계). `SiteMap`은 어드민에서도 쓸 수 있게 상태와 선택만 받는다.
- 헤더의 '내 텃밭' 링크, 홈·분양 안내·FAQ의 문구, 약관·처리방침 본문 (7단계).
