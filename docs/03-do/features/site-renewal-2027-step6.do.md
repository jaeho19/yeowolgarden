# 개편 6단계: 어드민 정리 Implementation Plan

> **상태: 완료 (2026-12-08).** 작업 브랜치는 로컬의 `feat/site-renewal-2027`. 커밋하지 않았다. 결과는 맨 아래 '실행 결과', '실행하면서 달라진 것', '남은 것'에 있다.

> **완료 뒤 운영자 결정으로 바꾼 것 (2026-12-08).** 어드민 대리 신청을 없앴다(신청은 홈페이지에서만). 입금 자동 조회는 접수 첫 3일만 한 시간마다로 늘렸다. 아래 작업 2·6·7·9의 대리 신청 부분은 만들었다가 지운 기록이다. 맨 아래 '운영자 결정 이후 바꾼 것'을 본다.

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [x]`) syntax for tracking.

**Goal:** 운영자가 어드민에서 대리 신청을 넣고(안내 화면 인쇄), 신청을 취소하면 환불 대상이 정해지고, 환불을 마치면 표시한다. 구획 현황은 지도로 보며 구획을 '준비 중'으로 잠그거나 풀고 메모를 적는다. 대시보드는 구획 숫자, 거래내역 반영 상태, 처리할 일 개수를 한 화면에 보인다. 자동 배정 코드는 남아 있지 않다.

**Architecture:** DB를 바꾸는 일(대리 신청, 어드민 취소, 환불 완료, 구획 잠그기·메모, 접수 켜기·끄기, 접수 일정)은 `lib/`의 함수 하나가 `writeTx` 하나로 끝낸다. 환불 대상 판정은 DB를 모르는 순수 함수(`lib/refund.ts`)라 서버와 취소 확인 화면이 함께 쓴다. 대리 신청은 회원 신청과 같은 '구획 잡기 + 신청 넣기' 조각(`holdPlotInTx`)을 쓰고, 한 사람 한 구획은 휴대폰 번호의 부분 유니크 인덱스가 그대로 막는다. 화면은 서버 컴포넌트가 읽고, 누르는 일만 클라이언트 컴포넌트가 어드민 API를 부른다.

**Tech Stack:** Next.js 16.2 (App Router), Drizzle ORM + libSQL, zod 4, MapLibre GL JS 6, Vitest 4, Playwright 1.60.

**설계서:** [site-renewal-2027.design.md](../../02-design/features/site-renewal-2027.design.md) 4.1~4.2, 10.2(API), 10.3(어드민 메뉴), 13장(테스트), 15장의 6번 · **운영 가이드라인:** [farm-operating-guideline.md](../../05-guide/farm-operating-guideline.md) 2장(한 사람 한 구획), 4장(취소와 환불)

## Global Constraints

- 커밋·푸시·PR·배포를 하지 않는다. 각 작업의 마지막 단계는 커밋이 아니라 확인 명령이다.
- **실제 사이트와 실제 DB를 건드리지 않는다. 외부 서비스에 무엇도 보내지 않는다.** 화면 테스트는 개발 서버와 `local.db`만 쓴다.
- 이 저장소는 GitHub 공개 저장소다. 비밀번호·키 값을 코드, 문서, 테스트에 적지 않는다.
- **운영자가 정할 것은 추측하지 않고 묻는다.**
- **대리 신청도 한 사람 한 구획이다.** 가족이 여러 구획을 나란히 쓰게 하는 안내나 예외를 넣지 않는다(운영자, 2026-12-08).
- 서버 쪽(작업 1~5)을 먼저 끝내고 화면(작업 6~9)을 그다음에 한다.
- DB를 바꾸는 함수는 `db: AppDb`를 인자로 받고 `writeTx(db, fn)`(`lib/write-tx.ts`)으로 감싼다. `db.transaction()`을 직접 쓰지 않는다.
- 오류는 `DomainError(code)`로 던진다. 새 코드는 `lib/errors.ts`의 `ERRORS`에 HTTP 상태와 문장을 함께 넣는다. API 라우트는 인증(`requireAdmin()`), `parseBody()`, 함수 호출, `errorResponse()`만 한다.
- 변경 기록(`audit_logs`)에 이름·번호·메모·취소 사유를 넣지 않는다. 구획 번호와 상태만 적는다.
- 공개 응답(`/api/plots/status`)은 그대로 번호와 상태 글자만 준다. 구획 메모는 어드민에만 보인다.
- 화면은 `.impeccable.md`를 따른다: 이모지·그라데이션 없음, 한국어 라벨, 좌측 정렬, 친근한 존댓말. 어드민은 50~70대 운영자가 휴대폰·태블릿으로 쓴다. 버튼은 크게(`h-11` 이상), 한 줄에 한 가지 일. 되돌리기 어려운 일(취소)은 누르기 전에 무엇이 일어나는지 화면에 적고 한 번 더 누르게 한다.
- 페이지·라우트 코드를 쓰기 전에 `node_modules/next/dist/docs/`의 해당 문서를 읽는다(AGENTS.md). 이번에 읽은 문서: `03-file-conventions/page.md`(`params`·`searchParams`는 Promise), `route.md`, `dynamic-routes.md`.
- import 순서와 이름 규칙은 CLAUDE.md의 코딩 컨벤션을 따른다.

## 계획을 쓰기 전에 확인한 것 (2026-12-08)

| 확인한 것 | 결과 | 계획에 반영 |
|---|---|---|
| 지금 테스트 | `pnpm test` 478개 통과 | 각 작업은 이 숫자에서 늘어난다 |
| 자동 배정 흔적 | `allocation`, `availability`, `assign`, `lookup`을 `app/ components/ lib/ scripts/ tests/`에서 찾으면 `lib/rate-limit.ts`의 주석 한 줄만 나온다(옛 기능이 아니다) | 작업 10에서 한 번 더 찾는다 |
| 옛 설정 도우미 `lib/settings.ts` | `getCurrentSeasonYear()`가 설정이 없으면 `올해 + 1`을 쓴다. 대시보드·구획 현황·설정 화면 세 곳만 쓴다 | 세 화면을 `readSeason()`으로 바꾸고 파일을 지운다(작업 5, 7~9) |
| 접수 켜기·끄기 라우트 | `db.transaction()`을 직접 쓰고 검증·오류 응답을 손으로 만든다 | 작업 5. `lib/season.ts`의 함수와 `parseBody()`로 |
| 접수 시작 시각·개장일 | 어드민에서 바꿀 곳이 없다(시드만 넣는다). 개장일은 환불 판정의 기준이다 | 작업 5. 설정 화면에 둘 다 넣는다(설계서 10.3) |
| 구획 지도 | `SiteMap`은 모든 구획의 누름을 `onSelect`로 넘긴다. `PlotList`는 선택 가능 구획만 누를 수 있다 | 작업 7. `PlotList`에 `allSelectable`을 더한다 |
| 인쇄 | 어드민 사이드바·휴대폰 메뉴에 `print:hidden`이 없다 | 작업 6. 안내 화면을 인쇄할 때 메뉴를 숨긴다 |
| 개발용 DB | 102구획 모두 '선택 가능', 신청 0건, `SEASON_OPEN_DATE` 없음 | 화면 테스트는 시험 번호(`0100000…`)의 대리 신청만 넣고 지운다 |

**운영자에게 물어 정한 것 (2026-12-08)**

| 질문 | 답 | 반영 |
|---|---|---|
| 대리 신청을 접수가 꺼져 있을 때도 받을까 | **접수 중일 때만.** 온라인 신청과 같은 조건(스위치 + 시작 시각) | 작업 2. 아니면 `RECRUITMENT_CLOSED` |
| 개장일 당일에 확정 신청을 취소하면 | **개장일 당일까지 환불.** 개장일 다음 날 0시(한국 시각)부터 환불 없음 | 작업 1(`lib/refund.ts`) |
| 개장 후 환불, 개장 전 미환불 같은 예외 | **규칙대로만.** 운영자가 바꿀 수 없다 | 작업 3. 취소 API에 환불 여부를 받지 않는다 |
| 대리 신청에 집 전화를 받을까 | **휴대폰 번호만.** 온라인과 같다 | 작업 1(`mobilePhoneSchema`를 그대로) |

## 설계와 다르게 한 것, 더한 것

| 설계서 | 이 계획 | 이유 |
|---|---|---|
| 4.1: `SEASON_OPEN_DATE`는 환불 기준일 | 개장일이 정해지지 않았으면 개장 전으로 본다(확정 취소는 환불할 것). 취소 확인 화면과 설정 화면에 "개장일이 아직 없습니다"를 띄운다 | 개장일은 가이드라인에서 [미정]이다. 시즌은 3월에 시작하므로 그 전의 취소는 개장 전이 맞다. 막으면 정하지 않은 날짜를 넣게 된다 |
| 4.2: 운영취소 | 입금 대기 신청을 취소할 때, 그 신청이 처리하지 않은 입금(미매칭·다른 계좌)의 추정 후보면 취소하지 않는다(`OPEN_DEPOSIT_FIRST`). 입금 대조에서 먼저 처리하게 한다 | 돈을 보낸 사람을 '입금 전 취소'로 처리해 환불을 놓치지 않게. 일괄 해제와 같은 규칙이다 |
| 4.2: 운영취소 | 취소 사유를 적을 수 있다(200자, 신청의 `admin_note`에 덧붙인다). 기록에는 넣지 않는다 | 나중에 왜 취소했는지 보기 위해서 |
| 6.2 (회원 신청) | 대리 신청은 놓친 횟수(해제·본인 취소 2번)를 보지 않는다 | 두 번 놓친 분은 문의를 남기고 운영자가 처리하는 것이 설계 0.2의 8번이다. 대리 신청이 그 길이다 |
| 10.2: 대리 신청 | 운영자가 "신청자에게 약관과 개인정보 수집·이용을 안내하고 동의를 받았다"를 확인해야 들어간다. 그 시각을 동의 시각으로 적는다 | 신청에는 동의가 필요하다. 전화 요청 직접 등록(5단계)과 같은 방식 |
| 10.2: 대리 신청 | 신청 메모(200자)를 함께 받을 수 있다(예: "현장 접수"). `admin_note`에 둔다 | |
| 10.2: `PATCH /api/admin/plots/[id]` | 잠그기는 '선택 가능' 구획만 된다(신청이 있는 구획은 `PLOT_IN_USE`). 이미 잠긴 구획을 다시 잠그거나, 잠기지 않은 구획을 풀면 아무것도 바꾸지 않고 성공 | 신청을 먼저 취소하게 한다. 두 번 눌러도 같은 결과 |
| 10.3: 설정 | `POST /api/admin/settings/season` `{ opensAt, seasonOpenDate }`를 더한다. 시각은 한국 시각으로 받는다 | 접수 시작 시각과 개장일을 어드민에서 바꿀 곳이 없었다 |
| 10.3: 대리 신청 안내 화면 | `/admin/applications/[id]`. 입금 대기면 계좌·예금주·금액·입금자명·기한을 '내 텃밭'과 같은 문장으로 보이고 인쇄한다. 나중에 다시 열어 인쇄할 수도 있다 | 대리 신청은 로그인 계정이 없어 '내 텃밭'을 볼 수 없다 |
| 9.2: 어드민 구획 현황 | 지도·목록에서 구획을 누르면 아래 패널에 신청자·상태·기한, 메모, 잠그기·풀기, '이 구획 대리 신청'이 나온다 | |
| 10.3: 대시보드 '처리할 일' | 미매칭 입금, 다른 계좌 입금, 해제할 수 있는 기한 지난 신청, 환불할 것, 직접 회신할 전화, 오늘 요청문에 넣을 전화. 각각 그 화면으로 가는 링크 | 계획서 10장 '6단계를 시작할 때 알아 둘 것' |
| `Season` | `recruitmentSwitch`(스위치 값)를 더한다 | 대시보드·설정이 "켜졌지만 시작 시각 전"을 보여 준다 |

## 파일 구조

| 파일 | 역할 | 작업 |
|---|---|---|
| `lib/refund.ts` | 환불 대상 판정 (순수 함수) | 1 |
| `lib/schemas/admin.ts` | 어드민 입력 검증: 대리 신청, 취소, 구획 고치기, 접수 켜기·끄기, 접수 일정 | 1 |
| `lib/errors.ts` | `NOT_ACTIVE`, `OPEN_DEPOSIT_FIRST`, `NOT_REFUND_DUE`, `PLOT_IN_USE` | 1 |
| `lib/claims.ts` | `holdPlotInTx()` (구획 잡기 + 신청 넣기)를 떼어 내 회원 신청과 대리 신청이 함께 쓴다 | 2 |
| `lib/admin-applications.ts` | 대리 신청, 어드민 취소, 환불 완료, 어드민 신청 목록, 신청 한 건 | 2, 3 |
| `lib/admin-plots.ts` | 어드민 구획 목록, 잠그기·풀기·메모 | 4 |
| `lib/season.ts` | `recruitmentSwitch`, 접수 켜기·끄기, 접수 일정 쓰기 | 5 |
| `lib/settings.ts` | 지운다 | 5 |
| `app/api/admin/applications/route.ts` | `POST` 대리 신청 | 2 |
| `app/api/admin/applications/[id]/cancel/route.ts` | `POST` 어드민 취소 | 3 |
| `app/api/admin/applications/[id]/refund-done/route.ts` | `POST` 환불 완료 | 3 |
| `app/api/admin/plots/[id]/route.ts` | `PATCH` 잠그기·풀기·메모 | 4 |
| `app/api/admin/settings/recruitment/route.ts` | `POST` 접수 켜기·끄기 (`writeTx`로) | 5 |
| `app/api/admin/settings/season/route.ts` | `POST` 접수 시작 시각·개장일 | 5 |
| `app/admin/(panel)/applications/page.tsx`, `components/admin/applications/*.tsx` | 신청 관리: 목록, 걸러 보기, 취소, 환불 완료 | 6 |
| `app/admin/(panel)/applications/new/page.tsx`, `components/admin/applications/ProxyApplyForm.tsx` | 대리 신청 | 6 |
| `app/admin/(panel)/applications/[id]/page.tsx` | 신청 안내 화면 (인쇄) | 6 |
| `components/admin/AdminSidebar.tsx`, `AdminMobileNav.tsx` | 인쇄할 때 숨긴다 | 6 |
| `app/admin/(panel)/plots/page.tsx`, `components/admin/plots/*.tsx` | 구획 현황 지도와 패널 | 7 |
| `components/public/PlotList.tsx` | `allSelectable` | 7 |
| `lib/admin-dashboard.ts`, `app/admin/(panel)/page.tsx` | 대시보드 | 8 |
| `app/admin/(panel)/settings/page.tsx`, `components/admin/RecruitmentToggle.tsx`, `components/admin/SeasonScheduleForm.tsx` | 설정 | 8 |
| `tests/e2e/helpers.ts`, `tests/e2e/admin-applications.spec.ts`, `tests/e2e/admin-plots.spec.ts` | 화면 테스트 | 9 |
| `CLAUDE.md`, 계획서 10장, 설계서 | 문서 갱신 | 10 |

이 문서는 함수의 이름과 타입, 규칙, 테스트 항목을 정한다. 코드는 각 파일에 바로 쓴다(이 세션에서 계획을 쓰고 곧바로 실행한다).

---

### Task 1: 환불 판정, 입력 검증, 오류 코드

**Files:**
- Create: `lib/refund.ts`, `lib/schemas/admin.ts`
- Modify: `lib/errors.ts`
- Test: `tests/unit/refund.test.ts`, `tests/unit/admin-schema.test.ts`

**Interfaces (Produces):**

```ts
// lib/refund.ts
/** 개장일 다음 날 0시(한국 시각). 이 순간부터 확정 취소는 환불하지 않는다. 개장일이 없거나 형식이 틀리면 null */
export function refundCutoffOf(seasonOpenDate: string | null): Date | null
/** 확정 신청을 지금 취소하면 환불할 것인가. 개장일이 없으면 개장 전으로 본다 */
export function isRefundable(at: Date, seasonOpenDate: string | null): boolean
/** 취소할 때 적을 환불 상태. 입금 대기 취소는 늘 NONE */
export function refundStatusOnCancel(
  status: 'PENDING_PAYMENT' | 'CONFIRMED',
  at: Date,
  seasonOpenDate: string | null
): 'NONE' | 'DUE'

// lib/schemas/admin.ts
export const NOTE_MAX = 200
export const proxyApplySchema   // { plotNumber, name, phone, consent: true, note: string('') }
export const adminCancelSchema  // { reason: string('') }
export const plotPatchSchema    // { blocked?: boolean, notes?: string | null } 하나 이상. 빈 메모는 null
export const recruitmentToggleSchema // { open: boolean }
export const seasonScheduleSchema    // { opensAt: 'YYYY-MM-DDTHH:mm', seasonOpenDate: 'YYYY-MM-DD' | '' }
export type ProxyApplyInput, PlotPatch, SeasonScheduleInput
/** 'YYYY-MM-DDTHH:mm'(한국 시각) → '…:00+09:00' */
export function kstLocalToIso(local: string): string
/** ISO → 'YYYY-MM-DDTHH:mm'(한국 시각). 입력란의 처음 값 */
export function isoToKstLocal(iso: string): string
```

새 오류 코드:

| 코드 | 상태 | 문장 |
|---|---|---|
| `NOT_ACTIVE` | 409 | 입금 대기나 확정인 신청만 취소할 수 있습니다. |
| `OPEN_DEPOSIT_FIRST` | 409 | 이 신청으로 보이는 입금이 '입금 대조'에 남아 있습니다. 그 입금을 먼저 처리해 주세요. |
| `NOT_REFUND_DUE` | 409 | 환불할 것으로 표시된 신청이 아닙니다. |
| `PLOT_IN_USE` | 409 | 신청이 있는 구획은 잠글 수 없습니다. 신청을 먼저 취소해 주세요. |

- [x] **Step 1: 테스트를 쓴다**

`tests/unit/refund.test.ts` (개장일 `2027-03-06`):
- 개장일이 없으면(`null`, `''`, `'3월 6일'`) 언제 취소해도 환불할 것
- 3월 5일 23:59 KST → 환불할 것
- 3월 6일(개장일) 23:59:59 KST → 환불할 것 (운영자: 개장일 당일까지 환불)
- 3월 7일 00:00 KST → 환불 없음
- `refundCutoffOf('2027-03-06')` = `2027-03-07T00:00:00+09:00`
- 입금 대기 취소는 개장 전이라도 `NONE`

`tests/unit/admin-schema.test.ts`:
- 대리 신청: 이름·휴대폰 규칙이 회원 신청과 같다(숫자 든 이름, `02-123-4567` 거절, `010-1234-5678` → `01012345678`). `consent`가 `true`가 아니면 "신청자에게 약관과 개인정보 수집·이용을 안내하고 동의를 받았는지 확인해 주세요." 메모는 공백을 한 칸으로, 200자 넘으면 거절, 없으면 `''`
- 취소: 사유 없으면 `''`, 200자 넘으면 거절
- 구획 고치기: 빈 객체 거절, `{ blocked: true }`·`{ notes: '  물 빠짐 나쁨 ' }` 통과(메모 다듬기), `{ notes: '   ' }` → `null`, 200자 넘는 메모 거절
- 접수 일정: `2027-02-01T10:00` 통과, `2027-02-01 10:00`·`2027-13-01T10:00` 거절, 개장일 `''` 통과(지우기), `2027-03-06` 통과, `3/6` 거절
- `kstLocalToIso('2027-02-01T10:00')` = `'2027-02-01T10:00:00+09:00'`, `isoToKstLocal('2027-02-01T01:00:00.000Z')` = `'2027-02-01T10:00'`

- [x] **Step 2: 실패를 확인한다** — Run: `pnpm vitest run tests/unit/refund.test.ts tests/unit/admin-schema.test.ts` / Expected: 모듈이 없어 실패
- [x] **Step 3: 구현한다** — `isRefundable`은 `cutoff === null || at < cutoff`. `refundCutoffOf`는 `parseKstDate()`(`lib/deadline.ts`)에 하루를 더한다. 스키마는 `personNameSchema`, `mobilePhoneSchema`, `cleanText`를 그대로 쓴다
- [x] **Step 4: 통과를 확인한다** — 같은 명령, 그리고 `pnpm typecheck`

---

### Task 2: 대리 신청 (`POST /api/admin/applications`)

**Files:**
- Modify: `lib/claims.ts` (`holdPlotInTx` 떼어 내기)
- Create: `lib/admin-applications.ts`, `app/api/admin/applications/route.ts`
- Test: `tests/db/admin-applications.test.ts`, `tests/auth/admin-api.test.ts`

**Interfaces:**

```ts
// lib/claims.ts
export interface HoldInput {
  seasonYear: number
  userId: string | null
  plotNumber: number
  name: string
  phone: string
  createdVia: 'WEB' | 'ADMIN'
  adminNote: string | null
}
/** 구획을 AVAILABLE → HELD 로 잡고 입금 대기 신청을 넣는다. 트랜잭션 안에서만 부른다.
 *  오류: PLOT_TAKEN, NOT_FOUND, ALREADY_APPLIED, PHONE_ALREADY_USED */
export async function holdPlotInTx(tx: AppTx, input: HoldInput, now: Date): Promise<ClaimResult>

// lib/admin-applications.ts
export interface ProxyClaimInput { plotNumber: number; name: string; phone: string; note: string }
/** 오류: RECRUITMENT_CLOSED, PLOT_TAKEN, NOT_FOUND, PHONE_ALREADY_USED */
export async function proxyClaimPlot(db: AppDb, input: ProxyClaimInput, now?: Date): Promise<ClaimResult>
```

규칙:
- 접수 중일 때만(`readSeason().recruitment.open`). 아니면 `RECRUITMENT_CLOSED`(운영자, 2026-12-08).
- 놓친 횟수는 보지 않는다. `user_id`는 비운다. `created_via = 'ADMIN'`, 동의 시각 = 지금, 메모가 있으면 `admin_note`.
- 휴대폰 번호의 부분 유니크 인덱스가 한 사람 한 구획을 막는다. 걸리면 `PHONE_ALREADY_USED`, 문장은 어드민용 "이 휴대폰 번호로 신청한 구획이 이미 있습니다. 신청 관리에서 찾아보세요."
- 기록: `PROXY_CLAIM`, actor `admin`, payload `{ plotNumber }`.
- 라우트: `requireAdmin()` → `parseBody(proxyApplySchema)` → `proxyClaimPlot` → `201 { applicationId, plotNumber, paymentDueAt }`.

- [x] **Step 1: 테스트를 쓴다**

`tests/db/admin-applications.test.ts` (`seedScenario`, 접수 연 상태):
- 대리 신청이 들어간다: `user_id` 없음, `created_via = ADMIN`, 입금자명 `홍길동<번호>`, 기한(신청일 포함 3일째 밤 12시), 메모, 동의 시각. 구획은 HELD, `application_id`가 이 신청
- 접수가 꺼져 있거나 시작 시각 전이면 `RECRUITMENT_CLOSED`, 구획은 그대로
- 회원이 같은 번호로 신청해 있으면 `PHONE_ALREADY_USED`(문장이 어드민용), 구획은 AVAILABLE로 남는다
- 대리 신청한 번호로 회원이 신청하면 `PHONE_ALREADY_USED`
- 같은 번호로 대리 신청 두 번 → 두 번째는 `PHONE_ALREADY_USED`
- 번호가 다르면 대리 신청 여러 건이 들어간다(회원 계정이 없어도)
- 잡힌 구획·잠긴 구획 → `PLOT_TAKEN`, 없는 구획 → `NOT_FOUND`
- 두 번 놓친 회원의 번호로도 대리 신청은 된다
- 대리 신청도 입금 대조로 확정된다(`ingestAt`으로 `홍길동<번호>` 10만 원)
- 기록에 이름·번호가 없다

`tests/auth/admin-api.test.ts` (5단계의 `callback-api.test.ts`처럼 `next/headers`와 `@/lib/db`를 바꿔 끼운다):
- 새 어드민 라우트 여섯 개(대리 신청, 취소, 환불 완료, 구획 고치기, 접수 켜기·끄기, 접수 일정)를 쿠키 없이 부르면 401, 회원 쿠키로 부르면 401
- 대리 신청 201, 같은 번호 다시 409 `PHONE_ALREADY_USED`, 동의 없으면 400과 `fields.consent`

- [x] **Step 2: 실패를 확인한다** — Run: `pnpm vitest run tests/db/admin-applications.test.ts tests/auth/admin-api.test.ts`
- [x] **Step 3: 구현한다** — `claimPlot`의 3~4번(구획 잡기, 신청 넣기, 유니크 오류 바꾸기)을 `holdPlotInTx`로 옮기고 `claimPlot`이 그것을 부른다. 기존 `tests/db/claims.test.ts`가 그대로 통과해야 한다
- [x] **Step 4: 통과를 확인한다** — Run: `pnpm vitest run tests/db tests/auth` / Expected: 기존 테스트 포함 통과

---

### Task 3: 어드민 취소와 환불 완료

**Files:**
- Modify: `lib/admin-applications.ts`
- Create: `app/api/admin/applications/[id]/cancel/route.ts`, `app/api/admin/applications/[id]/refund-done/route.ts`
- Test: `tests/db/admin-applications.test.ts`, `tests/auth/admin-api.test.ts`

**Interfaces:**

```ts
/** 오류: NOT_FOUND, NOT_ACTIVE, OPEN_DEPOSIT_FIRST */
export async function cancelByAdmin(
  db: AppDb, applicationId: string, input: { reason: string }, now?: Date
): Promise<{ plotNumber: number; refundStatus: 'NONE' | 'DUE' }>

/** 오류: NOT_FOUND, NOT_REFUND_DUE */
export async function markRefundDone(
  db: AppDb, applicationId: string, now?: Date
): Promise<{ plotNumber: number }>

export interface AdminDepositView { txAt: number; amountKrw: number; depositor: string; corp: CorpKey }
export interface AdminApplicationView {
  id: string; plotNumber: number; zone: number; corp: CorpKey
  applicantName: string; applicantPhone: string
  depositorName: string; altDepositorName: string | null
  status: ApplicationStatus; createdVia: 'WEB' | 'ADMIN'
  paymentDueAt: number; createdAt: number
  confirmedAt: number | null; releasedAt: number | null
  cancelledAt: number | null; cancelledBy: 'USER' | 'ADMIN' | null
  refundStatus: RefundStatus; refundedAt: number | null
  adminNote: string | null
  /** 이 신청에 연결된 입금 (환불할 때 어느 계좌로 받았는지 본다) */
  deposits: AdminDepositView[]
}
/** 이번 시즌 신청 전부. 최근 것부터 */
export async function listAdminApplications(db: DbReader, seasonYear: number): Promise<AdminApplicationView[]>
/** 신청 한 건 (안내 화면). 없으면 null */
export async function getAdminApplication(db: DbReader, applicationId: string): Promise<AdminApplicationView | null>
```

규칙:
- 입금 대기·확정만 취소한다. 아니면 `NOT_ACTIVE`, 없으면 `NOT_FOUND`('없는 신청입니다.').
- 입금 대기인데 처리하지 않은 입금의 추정 후보면(`heldByOpenDeposits`) `OPEN_DEPOSIT_FIRST`.
- 환불 상태는 `refundStatusOnCancel(상태, now, 개장일)`. 운영자가 바꿀 수 없다.
- 신청 → `CANCELLED`, `cancelled_by = ADMIN`, `cancelled_at`. 사유가 있으면 `admin_note` 뒤에 `취소 사유: …`를 붙인다(` / `로 잇는다).
- 구획: 이 신청이 잡고 있는 HELD·CONFIRMED → AVAILABLE, `application_id = null`.
- 운영자 취소는 회원의 놓친 횟수에 들지 않는다(3단계 규칙 그대로).
- 기록: `ADMIN_CANCEL` `{ plotNumber, from, refundStatus }`, `REFUND_DONE` `{ plotNumber }`.
- 환불 완료: `refund_status = 'DUE'`인 것만 `DONE`, `refunded_at = now`.

- [x] **Step 1: 테스트를 쓴다**

`tests/db/admin-applications.test.ts`에 더한다:
- 입금 대기 취소: 신청 CANCELLED(ADMIN), 환불 NONE, 구획 AVAILABLE, 그 구획을 다른 회원이 바로 신청할 수 있다, 회원의 놓친 횟수는 그대로 0
- 확정 취소(개장일 없음) → DUE, 구획 AVAILABLE
- 확정 취소, 개장일 3월 6일: 3월 6일 낮 → DUE, 3월 7일 0시 → NONE
- 사유가 `admin_note`에 붙는다(대리 신청 메모가 있으면 그 뒤에)
- 해제·취소된 신청 → `NOT_ACTIVE`, 없는 신청 → `NOT_FOUND`
- 입금 대기인데 미매칭 입금의 후보(`홍길동<번호>` 9만 원) → `OPEN_DEPOSIT_FIRST`, 아무것도 바뀌지 않음
- 환불 완료: DUE → DONE, `refunded_at`. 다시 누르면 `NOT_REFUND_DUE`. NONE인 신청도 `NOT_REFUND_DUE`
- `listAdminApplications`: 최근 것부터, 연결된 입금(일시·금액·입금자명·계좌)이 붙는다, 다른 시즌은 빠진다
- 기록에 사유·이름이 없다

`tests/auth/admin-api.test.ts`에 더한다: 취소 200 `{ plotNumber, refundStatus }`, 다시 취소 409 `NOT_ACTIVE`, 사유 201자 400, 환불 완료 200 → 다시 409

- [x] **Step 2: 실패를 확인한다** — Run: `pnpm vitest run tests/db/admin-applications.test.ts tests/auth/admin-api.test.ts`
- [x] **Step 3: 구현한다**
- [x] **Step 4: 통과를 확인한다** — 같은 명령, `pnpm typecheck`

---

### Task 4: 구획 잠그기·풀기·메모 (`PATCH /api/admin/plots/[id]`)

**Files:**
- Create: `lib/admin-plots.ts`, `app/api/admin/plots/[id]/route.ts`
- Test: `tests/db/admin-plots.test.ts`, `tests/auth/admin-api.test.ts`

**Interfaces:**

```ts
export interface AdminPlotView {
  id: string; plotNumber: number; zone: number; parcel: string; corp: CorpKey
  status: PlotStatus; notes: string | null
  /** 이 구획을 잡고 있는 신청 */
  application: {
    id: string; applicantName: string; applicantPhone: string
    status: ApplicationStatus; paymentDueAt: number; createdVia: 'WEB' | 'ADMIN'
  } | null
}
export async function listAdminPlots(db: DbReader, seasonYear: number): Promise<AdminPlotView[]>

/** 오류: NOT_FOUND, PLOT_IN_USE */
export async function updatePlot(
  db: AppDb, plotId: string, patch: PlotPatch, now?: Date
): Promise<{ plotNumber: number; status: PlotStatus; notes: string | null }>
```

규칙:
- `blocked: true`: `WHERE status = 'AVAILABLE'`로 BLOCKED. 이미 BLOCKED면 그대로 성공, HELD·CONFIRMED면 `PLOT_IN_USE`.
- `blocked: false`: BLOCKED → AVAILABLE. 이미 AVAILABLE이거나 신청이 있으면 그대로 둔다.
- `notes`: 어느 상태에서나 바꾼다. `null`이면 지운다.
- 기록: `UPDATE_PLOT` `{ plotNumber, blocked?, notesChanged }` (메모 글은 넣지 않는다).

- [x] **Step 1: 테스트를 쓴다**

`tests/db/admin-plots.test.ts`:
- 선택 가능 구획을 잠그면 BLOCKED, 그 구획은 회원 신청·대리 신청 모두 `PLOT_TAKEN`, 공개 상태(`listPlotStatus`)는 `B`
- 잠금을 풀면 AVAILABLE, 다시 신청된다
- 입금 대기·확정 구획을 잠그면 `PLOT_IN_USE`, 상태 그대로
- 잠긴 구획을 다시 잠그거나 풀린 구획을 풀면 바뀌는 것 없이 성공
- 메모를 적고 지운다(어느 상태에서나), 메모와 잠그기를 한 번에
- 없는 구획 → `NOT_FOUND`
- `listAdminPlots`: 번호순, 입금 대기 구획에 신청자 이름·번호·기한, 빈 구획은 `application: null`
- 기록에 메모 글이 없다

`tests/auth/admin-api.test.ts`: PATCH 200, 빈 본문 400, 신청 있는 구획 잠그기 409

- [x] **Step 2~4:** Run: `pnpm vitest run tests/db/admin-plots.test.ts tests/auth/admin-api.test.ts` 실패 → 구현 → 통과

---

### Task 5: 접수 켜기·끄기와 접수 일정 (`writeTx` 전환)

**Files:**
- Modify: `lib/season.ts`, `app/api/admin/settings/recruitment/route.ts`, `tests/db/season.test.ts`
- Create: `app/api/admin/settings/season/route.ts`
- Delete: `lib/settings.ts` (쓰는 화면 셋은 작업 7~8에서 `readSeason()`으로 바꾼다. 이 작업에서 import만 먼저 고친다)
- Test: `tests/db/season.test.ts`, `tests/auth/admin-api.test.ts`

**Interfaces:**

```ts
export interface Season {
  seasonYear: number
  recruitment: Recruitment
  /** 접수 스위치(RECRUITMENT_OPEN). 켜져 있어도 시작 시각 전이면 recruitment.open 은 false */
  recruitmentSwitch: boolean
  seasonOpenDate: string | null
}
export async function setRecruitmentOpen(db: AppDb, open: boolean, now?: Date): Promise<{ open: boolean }>
export async function updateSeasonSchedule(
  db: AppDb,
  input: { opensAt: string; seasonOpenDate: string | null }, // opensAt 은 ISO(+09:00)
  now?: Date
): Promise<{ opensAt: string; seasonOpenDate: string | null }>
```

규칙:
- 설정 한 줄은 `INSERT … ON CONFLICT(key) DO UPDATE`로 쓴다. 개장일을 비우면 키를 지운다.
- 기록: `TOGGLE_RECRUITMENT` `{ open }`(지금과 같은 이름), `UPDATE_SEASON_SCHEDULE` `{ opensAt, seasonOpenDate }`.
- 라우트 둘 다 `requireAdmin()` → `parseBody()` → 함수 → 200.

- [x] **Step 1: 테스트를 쓴다** — `tests/db/season.test.ts`에: `recruitmentSwitch`(기존 `toEqual` 두 곳에 넣는다), 켜기·끄기(없던 키도 생긴다, 기록 한 줄), 접수 일정(시작 시각이 `readSeason`에 반영, 개장일 넣기·지우기). `tests/auth/admin-api.test.ts`에: 켜기 200 `{ open: true }`, 본문이 틀리면 400, 일정 200
- [x] **Step 2~4:** Run: `pnpm vitest run tests/db/season.test.ts tests/auth/admin-api.test.ts` 실패 → 구현 → 통과. 그다음 `pnpm test && pnpm typecheck && pnpm lint`로 서버 쪽 전체를 확인한다

---

### Task 6: 신청 관리 화면 (목록·취소·환불 완료, 대리 신청, 안내 화면)

**Files:**
- Modify: `app/admin/(panel)/applications/page.tsx`, `components/admin/AdminSidebar.tsx`, `components/admin/AdminMobileNav.tsx`
- Create: `app/admin/(panel)/applications/new/page.tsx`, `app/admin/(panel)/applications/[id]/page.tsx`, `components/admin/applications/ApplicationList.tsx`, `components/admin/applications/CancelPanel.tsx`, `components/admin/applications/ProxyApplyForm.tsx`

**화면:**

`/admin/applications` — 제목 '신청 관리', 설명 "이번 시즌 신청입니다. 신청자가 확정 뒤에 취소를 원하거나, 홈페이지를 쓰기 어려운 분을 대신해 신청할 때 씁니다.", 큰 버튼 **[대리 신청]**(→ `/admin/applications/new`).
- 걸러 보기 버튼: 전체 · 입금 대기 · 확정 · 환불할 것 · 취소·해제 (각 건수). 검색칸 "이름, 전화번호, 구획 번호". `?q=27`로 들어오면 검색칸에 넣는다(구획 현황에서 온다).
- 한 건: `27번 구획 · 홍길동 · 호정`, 상태 표시(입금 대기 / 확정 / 기한 만료 해제 / 취소), '대리 신청' 표시, 전화, 입금자명(실제 입금자명), 기한 또는 확정·취소 일시, 메모, 환불(환불할 것 / 환불 완료 날짜), 연결된 입금(`2월 2일(화) 오후 12시 · 100,000원 · 홍길동27 · 호정 계좌`).
- 버튼: [안내 화면](입금 대기) → `/admin/applications/[id]`, [취소](입금 대기·확정) → 아래에 확인 패널, [환불 완료로 표시](환불할 것).
- 확인 패널(`CancelPanel`): 무엇이 일어나는지 적는다.
  - 입금 대기: "입금 전이라 환불할 것이 없습니다. 취소하면 27번 구획이 바로 풀려 다른 분이 신청할 수 있습니다."
  - 확정, 환불 대상: "개장 전 취소라 100,000원을 환불할 것으로 표시합니다. 입금한 계좌로 돌려 드린 뒤 [환불 완료로 표시]를 눌러 주세요." 개장일이 없으면 "(개장일이 아직 설정되지 않아 개장 전으로 봅니다)"
  - 확정, 환불 없음: "개장일(3월 6일(토))이 지나 환불하지 않습니다."
  - 사유 칸(선택), [취소하기](빨간색) [그만두기]. 실패하면 서버 문장을 보여 준다.
- 환불 완료는 `window.confirm` 한 번("27번 구획 홍길동 님에게 100,000원을 돌려 드렸나요?").

`/admin/applications/new` — 제목 '대리 신청'. 접수 중이 아니면 안내만("지금은 접수 중이 아니라 대리 신청도 받지 않습니다." + 설정 링크). 입력: 구획 번호(`?plot=27`이면 채워 둔다), 실제로 쓰실 분 이름, 휴대폰 번호, 메모(선택), 확인 칸 "신청자에게 이용약관과 개인정보 수집·이용을 안내하고 동의를 받았습니다." 안내 문장: "한 분이 한 구획만 신청할 수 있습니다. 이름과 휴대폰 번호는 실제로 쓰실 분 것으로 적습니다." [신청 넣기] → 성공하면 안내 화면으로 간다. 선택 가능한 구획 번호를 입력란 아래에 보여 준다(밭별).

`/admin/applications/[id]` — 안내 화면. 입금 대기면 '내 텃밭'의 입금 대기와 같은 표(입금 계좌·예금주·금액·입금자명·입금 기한)와 같은 세 문장, [이 화면 인쇄하기]. 화면에만(인쇄 안 됨): "대리 신청은 로그인 계정이 없어 '내 텃밭'에서 볼 수 없습니다. 이 화면을 인쇄해 드리거나 보여 드리세요." 입금 대기가 아니면 상태와 날짜만, [신청 관리로]. 없는 ID는 `notFound()`.

인쇄: 사이드바와 휴대폰 메뉴에 `print:hidden`.

- [x] **Step 1:** Next.js 문서 `page.md`(Promise인 `params`·`searchParams`), `not-found.md`를 읽는다
- [x] **Step 2:** 구현한다
- [x] **Step 3:** Run: `pnpm typecheck && pnpm lint` / Expected: 통과. 개발 서버에서 휴대폰 폭으로 세 화면을 열어 본다

---

### Task 7: 구획 현황 지도 (`/admin/plots`)

**Files:**
- Modify: `app/admin/(panel)/plots/page.tsx`, `components/public/PlotList.tsx`
- Create: `components/admin/plots/AdminPlotBoard.tsx`, `components/admin/plots/PlotDetailPanel.tsx`

**화면:** 제목 '구획 현황', 상태별 숫자(선택 가능 · 입금 대기 · 확정 · 준비 중), 범례(`PlotLegend`), [지도로 보기]/[목록으로 보기]. 지도는 `SiteMap`(상태는 DB에서 읽은 것), 지도를 못 띄우면 목록. 목록은 `PlotList allSelectable`(모든 구획을 누를 수 있다).

구획을 누르면 아래 패널(`PlotDetailPanel`):
- `27번 구획 · 밭 3 · 112-1 · 호정 · 입금 대기`
- 신청이 있으면: 이름, 전화, 신청 상태, 기한(입금 대기), '대리 신청' 표시, [신청 관리에서 보기](`/admin/applications?q=27`), 입금 대기면 [안내 화면]
- 선택 가능: [이 구획 대리 신청](`/admin/applications/new?plot=27`), [준비 중으로 잠그기]("잠그면 홈페이지 지도에 '준비 중'으로 나오고 신청할 수 없습니다.")
- 준비 중: [잠금 풀기]
- 메모(200자) 칸과 [메모 저장]. 메모는 홈페이지에 나오지 않는다고 적는다
- 누르면 `patchJson('/api/admin/plots/<id>')` → `router.refresh()`. 실패하면 서버 문장

- [x] **Step 1:** `PlotList`에 `allSelectable?: boolean`(기본 false)을 더한다. 켜면 모든 칸이 눌린다. 공개 화면은 그대로
- [x] **Step 2:** 구현한다
- [x] **Step 3:** Run: `pnpm typecheck && pnpm lint`. 개발 서버에서 지도와 목록을 연다

---

### Task 8: 대시보드와 설정 화면

**Files:**
- Create: `lib/admin-dashboard.ts`, `components/admin/SeasonScheduleForm.tsx`
- Modify: `app/admin/(panel)/page.tsx`, `app/admin/(panel)/settings/page.tsx`, `components/admin/RecruitmentToggle.tsx`
- Test: `tests/db/admin-dashboard.test.ts`

**Interfaces:**

```ts
export interface DashboardTodo {
  key: 'unmatched' | 'wrongAccount' | 'releasable' | 'refundDue' | 'callbackOperator' | 'callbackTargets'
  label: string
  count: number
  href: string
}
export interface Dashboard {
  season: Season
  plots: Record<PlotStatus, number>
  totalPlots: number
  applications: Record<ApplicationStatus, number>
  syncs: SyncView[]
  warnStale: boolean
  todos: DashboardTodo[]
}
export async function getDashboard(db: DbReader, now?: Date): Promise<Dashboard>
```

처리할 일(순서대로): 미매칭 입금(`/admin/bank#unmatched`), 다른 계좌 입금(`#wrong-account`), 해제할 수 있는 기한 지난 신청(`#overdue`), 환불할 것(`/admin/applications?view=refund`), 직접 회신할 전화(`/admin/callbacks`), 오늘 요청문에 넣을 전화(`/admin/callbacks`).

**대시보드 화면:** 제목 '대시보드', `2027 시즌`. 
1. 접수: "접수 중" / "접수 스위치는 켜져 있습니다. 2월 1일(월) 오전 10시부터 받습니다." / "접수 꺼짐". 개장일 또는 "개장일이 아직 설정되지 않았습니다". [설정] 링크.
2. 처리할 일: 개수가 있는 것은 굵게, 없으면 흐리게. 모두 0이면 "지금 처리할 일이 없습니다."
3. 구획: 102개, 상태별 숫자, [구획 현황 보기].
4. 거래내역 반영: 계좌별 마지막 반영 시각, 끊겼으면 경고(입금 대조 화면과 같은 문장). [입금 대조 보기].
5. 신청: 상태별 숫자, [신청 관리 보기].

**설정 화면:** `readSeason()`으로 읽는다. 
- 접수 스위치(`RecruitmentToggle`, `postJson`으로 바꾼다): "켜져 있고 시작 시각이 지나야 신청을 받습니다."
- 접수 일정(`SeasonScheduleForm`): 접수 시작 시각(`datetime-local`, 한국 시각), 개장일(`date`, 비우면 미정). 개장일 설명: "확정된 신청을 취소할 때 개장일 당일까지는 전액 환불, 다음 날부터는 환불하지 않습니다." [저장]
- 옛 '시즌·가격 변경' 상자는 지운다.

- [x] **Step 1:** `tests/db/admin-dashboard.test.ts`: 빈 DB(구획 102개 선택 가능, 처리할 일 모두 0), 입금 대기 2·확정 1·환불할 것 1·미매칭 1·직접 회신 1을 만든 뒤 숫자, 기한 지난 신청은 두 계좌가 기한 뒤에 반영됐을 때만 '해제할 수 있음'으로 센다
- [x] **Step 2:** 실패 확인 → 구현 → Run: `pnpm vitest run tests/db/admin-dashboard.test.ts`
- [x] **Step 3:** 화면을 구현하고 `lib/settings.ts`를 지운다. Run: `pnpm typecheck && pnpm lint`

---

### Task 9: 화면 테스트

**Files:**
- Modify: `tests/e2e/helpers.ts`
- Create: `tests/e2e/admin-applications.spec.ts`, `tests/e2e/admin-plots.spec.ts`

도우미: `E2E_PROXY_PHONE_PREFIX = '0100000'` 번호의 대리 신청(`user_id` 없음)과 그 기록을 지우고 구획을 푼다(`clearE2eProxyApplications`). 구획 테스트는 손댄 구획의 상태·메모를 되돌린다(`restorePlot`). 접수 설정은 `prepareE2e`/`restoreE2e`가 연다·되돌린다.

`admin-applications.spec.ts` (직렬):
1. 어드민이 아니면 `/admin/applications`에서 로그인 화면으로 간다(회원 쿠키여도)
2. 대리 신청 → 안내 화면: 구획 번호, 입금 계좌(그 구획 법인의 계좌), 입금자명 `시험대리<번호>`, 입금 기한, [이 화면 인쇄하기]
3. 같은 번호로 다른 구획 대리 신청 → "이 휴대폰 번호로 신청한 구획이 이미 있습니다"
4. 신청 관리에서 그 신청을 찾아 [취소] → "입금 전이라 환불할 것이 없습니다" → [취소하기] → '취소' 표시, 구획이 공개 상태에서 `A`
5. (입금 수신 열쇠가 있을 때) 대리 신청 → 시험 입금으로 확정 → [취소] → "환불할 것으로 표시합니다" → [취소하기] → '환불할 것' 걸러 보기에 있다 → [환불 완료로 표시] → '환불 완료'

`admin-plots.spec.ts` (직렬):
1. 어드민이 아니면 로그인 화면
2. 구획 현황에 상태별 숫자와 지도·목록 버튼이 나온다
3. 목록에서 선택 가능 구획을 눌러 [준비 중으로 잠그기] → 패널이 '준비 중', 공개 `/api/plots/status`에서 `B` → [잠금 풀기] → `A`
4. 메모를 적고 저장 → 새로고침해도 남는다 → 지운다
5. 대시보드에 '처리할 일', '구획', '거래내역 반영'이 나오고 구획 숫자의 합이 102

- [x] **Step 1:** 테스트를 쓴다
- [x] **Step 2:** 개발 서버를 띄우고 Run: `pnpm test:e2e` / Expected: 기존 16개와 새 테스트 모두 통과. 끝나면 `local.db`의 시험 신청 0건, 구획 상태·메모 그대로

---

### Task 10: 옛 기능 확인, 문서 갱신, 전체 확인

**Files:**
- Modify: `CLAUDE.md`, `docs/01-plan/features/site-renewal-2027.plan.md` 10장, `docs/02-design/features/site-renewal-2027.design.md`, 이 문서

- [x] **Step 1: 자동 배정 흔적을 찾는다** — `allocation|availability|assign|autoAssign|lookup|BANK_INFO`를 `app components lib scripts tests`에서 찾는다. 옛 기능이 있으면 지운다
- [x] **Step 2: 문서를 고친다** — `CLAUDE.md`: 진행 상태 `6단계: 어드민 정리 ✅`, 디렉토리 구조에 `lib/admin-applications.ts`, `lib/admin-plots.ts`, `lib/admin-dashboard.ts`, `lib/refund.ts`, `lib/settings.ts` 삭제. 계획서 10장: 끝난 것에 6단계, 다음은 7단계와 알아 둘 것. 설계서: 10장 끝에 '구현하면서 더한 것(6단계)', 13장, 16장, Version History. 이 문서: 맨 위 상태, '실행하면서 달라진 것', '남은 것'
- [x] **Step 3: 전체를 확인한다** — Run: `pnpm test && pnpm typecheck && pnpm lint`. 개발 서버를 끄고(3000번이 비었는지 본다) Run: `pnpm build`. 개발 서버를 다시 띄우고 Run: `pnpm test:e2e`. 끝나면 `pnpm tsx scripts/check-db.ts`로 개발용 DB가 처음 상태(신청 0건, 102구획 선택 가능)인지 본다

---

## 실행 결과 (2026-12-08)

| 확인 | 결과 |
|---|---|
| `pnpm test` | 564개 통과 (시작할 때 478개) |
| `pnpm typecheck`, `pnpm lint` | 통과 (린트 경고 5개는 전부터 있던 것: `scripts/bank-check/*.js`의 안 쓰는 변수, 공지 폼의 `watch()`) |
| `pnpm build` | 통과. 새 라우트 `/api/admin/applications`, `[id]/cancel`, `[id]/refund-done`, `/api/admin/plots/[id]`, `/api/admin/settings/season` |
| `pnpm test:e2e` | 26개 통과 (시작할 때 16개. 신청 관리 5개, 구획 현황·대시보드 5개를 더했다) |
| 끝난 뒤 개발용 DB | 102구획 모두 선택 가능, 신청 0건, 입금 0건, 구획 메모 없음, 시험이 남긴 변경 기록 없음 |
| 자동 배정 흔적 | `allocation`, `availability`, `assign`, `autoAssign`, `lookup` 없음. `BANK_INFO`는 공개 `/plots` 화면의 문구 한 곳에만 남았다(아래 '남은 것') |
| 휴대폰 폭 화면 | 대시보드, 설정, 신청 관리(취소 확인 패널), 대리 신청, 안내 화면(인쇄 모양 포함), 구획 현황(지도)을 Pixel 7 크기로 찍어 확인했다. 브라우저 콘솔 오류 없음 |

## 실행하면서 달라진 것

| 계획 | 실제 | 이유 |
|---|---|---|
| 작업 6: 환불 완료는 `window.confirm` | 화면 안에서 한 번 더 묻는다("○○ 님에게 100,000원을 돌려 드렸나요?" → [네, 돌려 드렸습니다] [아직입니다]) | 취소 확인 패널과 같은 방식. 휴대폰에서 브라우저 알림창은 글씨가 작고 화면 테스트도 막힌다 |
| 작업 8: 접수 스위치는 `postJson`으로만 바꾼다 | 브라우저 알림창(`confirm`)도 없애고 화면 안에서 묻는다([접수 끄기] → "접수를 끌까요? 바로 신청을 받지 않습니다." → [네, 끕니다]) | 위와 같다 |
| 작업 6: 검색 | 세 자리까지의 숫자는 구획 번호, 네 자리 넘는 숫자(하이픈 무시)는 전화번호, 그 밖은 이름·입금자명·실제 입금자명으로 찾는다 | `?q=27`(구획 현황에서 오는 주소)이 전화번호 끝자리에 걸리지 않게 |
| 작업 6: 걸러 보기 | 걸러 보기 이름과 주소 값(`?view=`)을 `components/admin/applications/views.ts`에 두고 서버 페이지와 목록이 함께 쓴다 | 서버 페이지가 클라이언트 파일을 읽지 않게 |
| 작업 3: `AdminApplicationView` | `amountKrw`를 더했다 | 취소 확인과 환불 문장에 금액을 쓴다 |
| 작업 6: 안내 화면의 세 문장 | "입금 확인은 하루 한 번 밤에 합니다." 뒤의 "입금 다음 날 다시 확인해 주세요."를 뺐다 | 대리 신청은 '내 텃밭'으로 확인할 수 없다. 어떻게 알려 드릴지는 운영자가 정한다(아래 '남은 것') |
| 작업 7: 패널 | 구획 이름 줄을 두 줄로 나눴다(`27번 구획 · 입금 대기` / `밭 3 · 밭 이름 · 호정 · 112-1`). [이 구획 대리 신청]은 접수 중일 때만 보인다. 잠그기 버튼 이름은 [준비 중으로 잠그기], 잠그면 "잠갔습니다. 공개 화면에 준비 중으로 나옵니다."가 뜬다. 신청 보기 버튼 이름은 [신청 보기] | 접수가 꺼져 있으면 대리 신청이 `RECRUITMENT_CLOSED`로 막힌다 |
| 작업 8: 대시보드 | 개장일이 없으면 "개장일이 아직 설정되지 않았습니다. 환불 기준일이니 정해지면 설정에 넣어 주세요."를 띄운다. 스위치가 켜져 있지만 시작 시각을 읽을 수 없으면 그렇다고 적는다 | |
| 작업 9: 도우미 | `clearE2eProxyApplications`가 시험 입금과 신청의 연결도 끊는다. `snapshotPlot`·`restorePlot`(상태·메모와 시험 중의 `UPDATE_PLOT` 기록), `seasonOpenDateOf`를 더했다. 시험 번호 앞부분은 전화 요청과 같은 `0100000`이다(테이블이 달라 섞이지 않는다) | |
| 작업 9: 환불 화면 테스트 | 개발용 DB의 개장일이 지났으면 건너뛴다 | 접수 설정 말고는 개발용 DB의 설정을 바꾸지 않기로 했다 |

**실행하면서 알게 된 것**

- Playwright로 화면을 찍으면(`page.screenshot`) 입력칸에 `caret-color: transparent`가 들어가 개발 서버가 "hydration mismatch"를 띄운다. 앱 문제가 아니다. 찍지 않고 열면 콘솔 오류가 없다.
- 백그라운드로 띄운 `pnpm dev`를 멈춰도 `next dev`의 `start-server.js`(node) 프로세스가 남아 3000번을 쥐고 있었다(계획서 10장에 적힌 그대로). 그 프로세스를 끝내자 `next dev`도 끝나 3000번이 비었다.

## 남은 것

- ~~운영자가 정할 것: 대리 신청한 분에게 확정을 어떻게 알려 드릴지.~~ 운영자가 대리 신청을 없애기로 해 풀렸다(아래 '운영자 결정 이후 바꾼 것').
- **개장일(`SEASON_OPEN_DATE`)이 정해지면 설정 화면에 넣는다.** 비어 있는 동안의 확정 취소는 개장 전으로 보아 환불할 것이 된다. 대시보드와 취소 확인 화면에 알림이 뜬다.
- **공개 `/plots`(분양 안내)의 옛 문구(7단계).** 계좌를 `BANK_INFO_DISPLAY` 환경변수 또는 호정 계좌 하나로 보여 주고, "입금 후 1~3일 내 운영자 확인 → 자동 배정 → 본인 조회 페이지"가 남아 있다. 설계서 11장의 '없앨 표현'과 같다. `.env.example`의 `BANK_INFO_DISPLAY`도 이때 지운다(설계서 14장).
- ~~대리 신청한 분이 나중에 같은 번호로 온라인 신청하면 막힌다.~~ 대리 신청이 없어져 생기지 않는다.
- 어드민 취소·환불 완료·구획 잠그기의 변경 기록은 DB(`audit_logs`)에만 있고 화면에서 볼 곳은 없다.

## 운영자 결정 이후 바꾼 것 (2026-12-08)

6단계를 마친 뒤 운영자가 두 가지를 정했다.

| 운영자 결정 | 내용 |
|---|---|
| 대리 신청 없애기 | 신청은 홈페이지에서만 받는다. 어드민의 대리 신청 기능(화면·API)을 지운다. 대신 신청해 달라는 분에게는 "신청은 홈페이지에서만 받습니다"라고 안내한다. 가족이 대신 신청하면 이름·번호는 실제로 쓰실 분 것으로 적고, 입금자 이름도 화면에 나온 대로(쓰실 분 이름 + 구획 번호) 한다 |
| 입금 확인은 첫 3일만 한 시간마다 | 2027-02-01~03은 오전 10시~밤 10시에 한 시간마다, 그 뒤에는 매일 밤 9시에 한 번. 확정은 '내 텃밭'에서만 보인다. 문자는 보내지 않고 운영자 휴대폰으로도 알리지 않는다. 운영자 PC가 켜져 있고 Aside가 떠 있어야 한다 |

**지운 것**

- `app/api/admin/applications/route.ts`(대리 신청 `POST`), `app/admin/(panel)/applications/new/page.tsx`, `components/admin/applications/ProxyApplyForm.tsx`, 안내 화면 `app/admin/(panel)/applications/[id]/page.tsx`(대리 신청 때문에 만든 인쇄 화면)
- `lib/admin-applications.ts`의 `proxyClaimPlot`, `getAdminApplication`, 화면용 `createdVia`. `lib/schemas/admin.ts`의 `proxyApplySchema`
- 신청 관리의 [대리 신청] 버튼과 '대리 신청' 표시, [안내 화면] 버튼. 구획 현황 패널의 [이 구획 대리 신청], '· 대리 신청', [안내 화면]. 어드민 메뉴의 `print:hidden`(인쇄할 화면이 없어졌다)
- 시험: `proxyApplySchema` 7개, `proxyClaimPlot` 14개, 대리 신청 API 4개, 신청 한 건 읽기 1개. 화면 테스트 도우미 `clearE2eProxyApplications`, `E2E_PROXY_PHONE_PREFIX`

**바꾼 것**

- `lib/claims.ts`: `holdPlotInTx`를 다시 회원 신청 안에서만 쓴다(내보내지 않는다. `createdVia`는 늘 `WEB`).
- DB의 `applications.user_id`(비어도 된다)와 `created_via`(`WEB`|`ADMIN`)는 그대로 두었다. 지난 시즌 자료와 마이그레이션을 건드리지 않으려고. 이제 `ADMIN`으로 들어가는 신청은 없다.
- 취소 확인 패널: "신청하신 분의 '내 텃밭'에 취소됐다고 나옵니다."를 늘 띄운다(모든 신청이 회원 신청이다).
- 신청 관리 설명: "확정 뒤에 취소를 원하는 분이 있을 때 씁니다. 신청은 홈페이지에서만 받습니다."
- 접수 스위치 설명: "끄면 신청을 받지 않습니다". 전화 요청 화면의 '운영자에게 넘길 것' 설명에서 대리 신청을 뺐다.
- 화면 테스트 `admin-applications.spec.ts`: 시험 회원이 홈페이지로 신청한 것을 어드민이 취소·환불 완료한다(4개). 신청 관리에 신청 넣는 버튼이 없고 `/admin/applications/new`가 404인지도 본다.
- 운영 가이드라인 v0.3(2장·3장·10장·11장)과 피클 요약본 v0.2: 대신 신청 요청은 운영자에게 넘기지 않고 피클이 홈페이지로 안내한다. 입금 확인 시각을 새 일정으로. 요약본 시험 2개를 더했다.
- `scripts/bank-check/register-task.ps1`: 매일 21:00 트리거에 더해 `-RushStart 2027-02-01 -RushDays 3 -RushFrom 10:00 -RushUntil 22:00`(기본값)으로 하루 한 번짜리 트리거 셋을 만든다. 각각 한 시간 간격, 12시간 30분 동안 반복해 10시부터 22시까지 13번 돈다. `-RushDays 0`이면 매일 21:00만. `-WhatIf`로만 확인했고 등록하지 않았다. `nightly.py`는 고치지 않았다(성공한 조회는 그날 다음 조회를 막지 않는다. 조회를 누른 뒤 실패한 계좌만 그날 더 조회하지 않는다).
- 어드민 '입금 대조' 설명에 첫 3일 한 시간마다를 적었다.

**확인**

| 확인 | 결과 |
|---|---|
| `pnpm test` | 540개 통과 (대리 신청 시험 26개를 지우고 요약본 시험 2개를 더했다) |
| `pnpm typecheck`, `pnpm lint` | 통과 (린트 경고 5개는 전부터 있던 것) |
| `pnpm build` | 통과 |
| `pnpm test:e2e` | 25개 통과 |
| 은행 조회 시험 | `python -m unittest discover -s scripts/bank-check -p "test_*.py"` 29개 통과. 실제 조회는 하지 않았다 |
| `register-task.ps1 -WhatIf` | 매일 21:00 + 2027-02-01·02·03 10:00~22:00 한 시간마다. 등록되지 않았다 |

**7단계로 넘기는 것**

- 공개 문구를 새 결정에 맞춘다: `/my`의 "입금 확인은 하루 한 번 밤에 합니다. 입금 다음 날 다시 확인해 주세요.", `/contact`의 자주 묻는 질문(입금 확인), `/plots`의 "입금 후 1~3일 내 운영자 확인 → 자동 배정 → 본인 조회 페이지". 원본은 가이드라인 v0.3 3장·11장이다.
- 전화 신청·대신 신청 안내: 신청은 홈페이지에서만, 가족이 대신하면 쓰실 분 이름·번호로, 입금자 이름도 화면에 나온 대로.

**8단계(리허설)에서 볼 것**

- 농협 빠른조회를 한 시간마다 두 계좌씩 불러도 막히지 않는지 모른다. 리허설에서 하루 몇 번 연달아 돌려 본다. 막히면 그 계좌는 그날 더 조회하지 않으므로(`nightly-state.json`), 첫 3일 동안 운영자가 대시보드의 '거래내역 반영'을 한 번씩 본다.
- 첫 3일은 운영자 PC를 낮에도 켜 두고 Aside를 띄워 둔다. 로그아웃하면 작업이 돌지 않는다(Interactive 실행). 화면이 잠긴 채로도 조회가 되는지는 아직 모른다. 리허설에서 본다.
