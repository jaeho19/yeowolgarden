# 개편 7단계: 문구·약관·처리방침, 헤더·푸터 Implementation Plan

> **상태: 완료 (2026-12-08).** 작업 브랜치는 로컬의 `feat/site-renewal-2027`. 커밋하지 않았다. 결과는 맨 아래 '실행 결과', '실행하면서 달라진 것', '남은 것'에 있다.

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** 홈페이지의 모든 안내 문장이 운영 가이드라인과 같다. 옛 방식(300구획, 인접 자동 배정, 여러 구좌, 신청번호 + 이메일 조회, 입금 후 1~3일 내 운영자 확인, 옛 계좌, 가족·동호회 단위)은 한 군데도 남지 않는다. 약관은 계약 상대·한 사람 한 구획·입금 기한·환불(날짜로)·이용 규칙·방치 구획을, 처리방침은 실제로 받는 항목·위탁·보관 기간을 적는다. 헤더에 '내 텃밭', 푸터에 '전화 상담 요청'과 두 법인이 있다. 운영자가 이번에 정한 환불 마감일(3월 31일)과 재신청 허용이 실제 동작에도 들어간다.

**Architecture:** 가이드라인(`docs/05-guide/farm-operating-guideline.md`)을 먼저 고치고, 홈페이지 문장은 거기서 옮긴다. 여러 화면이 함께 쓰는 문장(자주 묻는 질문, 약관 조항, 날짜가 든 문장)은 `lib/`의 데이터로 두고 화면은 그리기만 한다. 날짜(접수 시작 시각, 환불 마감일, 개장일)는 어드민 설정에서 읽어 환불 판정과 화면 문장이 같은 값을 쓴다. 단위 테스트가 이 데이터를 가이드라인 원문과 맞대어 보고, 옛 표현이 소스에 다시 들어오지 못하게 막는다.

**Tech Stack:** Next.js 16.2 (App Router), Drizzle ORM + libSQL, zod 4, Vitest 4, Playwright 1.60.

**설계서:** [site-renewal-2027.design.md](../../02-design/features/site-renewal-2027.design.md) 10.1('문구'·'수정' 줄), 11장(문구와 약관), 15장의 7번 · **운영 가이드라인:** [farm-operating-guideline.md](../../05-guide/farm-operating-guideline.md) (v0.3 → v0.4)

## Global Constraints

- 커밋·푸시·PR·배포를 하지 않는다. 각 작업의 마지막 단계는 커밋이 아니라 확인 명령이다.
- **실제 사이트와 실제 DB를 건드리지 않는다. 외부 서비스에 무엇도 보내지 않는다.** 화면 테스트는 개발 서버와 `local.db`만 쓴다.
- 이 저장소는 GitHub 공개 저장소다. 비밀번호·키 값을 코드, 문서, 테스트에 적지 않는다.
- **가이드라인이 단일 원본이다.** 가이드라인을 바꿔야 하면 가이드라인을 먼저 고치고 피클 요약본(`content/pickle-brief.md`)을 맞춘다. 요약본에는 계좌번호를 적지 않는다.
- **운영자가 정할 것은 추측하지 않고 묻는다.** 이번에 물어 정한 것은 아래 표에 있다. 아직 정하지 않은 것(대표자명·사업자등록번호·개인정보 보호책임자, 자물쇠 번호 알리는 방법, 현금영수증)은 홈페이지에 쓰지 않는다.
- 한 사람 한 구획. 가족이 여러 구획을 나란히 쓰라는 안내나 예외를 넣지 않는다. 운영자가 대신 신청해 준다는 뜻의 문장을 넣지 않는다.
- 화면은 `.impeccable.md`를 따른다: 이모지·그라데이션 없음, 한국어 라벨, 좌측 정렬, 친근한 존댓말. 약관은 가이드라인 문장을 그대로 옮기므로 평서체("~한다")로 쓴다.
- DB를 바꾸는 함수는 `db: AppDb`를 받고 `writeTx(db, fn)`으로 감싼다. 오류는 `DomainError(code)`. API 라우트는 인증, `parseBody()`, 함수 호출, `errorResponse()`만 한다.
- 변경 기록(`audit_logs`)에 이름·번호를 넣지 않는다.
- 페이지·라우트 코드를 쓰기 전에 `node_modules/next/dist/docs/`의 해당 문서를 읽는다(AGENTS.md).

## 계획을 쓰기 전에 확인한 것 (2026-12-08)

| 확인한 것 | 결과 | 계획에 반영 |
|---|---|---|
| 지금 테스트 | `pnpm test` 540개 통과 | 각 작업은 이 숫자에서 늘어난다 |
| 옛 표현 | `/plots`(제목 '인접 자동 배정', 구좌별 가격표, `BANK_INFO_DISPLAY`, "입금 후 1~3일 내 운영자 확인 → 자동 배정 → 본인 조회 페이지"), `/faq`(자동 배정, 여러 구좌, 신청번호와 이메일, 옛 계좌 문장), `/about`(300구획, 여러 구좌·인접·가족·동호회), 홈 Hero(전 300구획), 푸터·`/notice`·`/privacy`의 `/apply/status` 링크, `.env.example`의 `BANK_INFO_DISPLAY`·`OPERATOR_PHONE`, README 한 줄 | 작업 4~7에서 지우고, 작업 3의 테스트가 다시 못 들어오게 막는다 |
| 서로 다른 규칙 | 운영시간(FAQ 매일 6~20시 / 오시는 길 주말 10~17시), 흡연(약관 금지 / 오시는 길 지정 장소), 취사(약관 사전 승인 / 오시는 길 지정 장소), 쓰레기(FAQ 되가져가기 / 약관 분리배출), 약관의 완납 기한 7일(실제는 3일째 밤 12시), 처리방침의 수집 항목(이메일·IP, 실제로는 받지 않는다), 처리방침의 Turso 위치 '미국'(1차 구축 문서는 도쿄 `nrt`) | 운영자 답(아래)대로 맞춘다 |
| 입금 확인 안내 | `/my` "입금 확인은 하루 한 번 밤에 합니다. 입금 다음 날 다시 확인해 주세요.", `/contact` "입금 확인은 하루에 한 번 합니다" | 가이드라인 3장·11장 문장으로 |
| 환불 판정 | `lib/refund.ts`가 개장일(`SEASON_OPEN_DATE`) 다음 날 0시부터 환불 없음으로 본다 | 운영자가 환불 마감일을 개장일과 따로 정했다. 작업 1 |
| 두 번 놓친 회원 | `/my`·`/apply/[번호]`가 "온라인 신청이 제한됐습니다. 전화 상담 요청을 남겨 주세요."라고 하지만, 대리 신청이 없어져 운영자가 할 수 있는 일이 없다 | 운영자 결정으로 '재신청 허용'을 만든다. 작업 2 |
| 개발 서버 | 3000번을 쓰는 프로세스가 있다 | 화면 확인과 `pnpm test:e2e`에 그대로 쓰고, `pnpm build` 전에 끈다 |

**운영자에게 물어 정한 것 (2026-12-08)**

| 질문 | 답 | 반영 |
|---|---|---|
| 약관의 환불 기준일 (개장일 미정) | **2월 1일 접수 시작, 3월 31일까지 환불, 4월 2일 개장** | 작업 1(환불 마감일을 설정에 따로 둔다), 가이드라인 1·4·11장 |
| 시즌 종료일 | **11월 30일(화)** | 가이드라인 1·8장, 약관, 처리방침의 보관 기간 |
| 개인정보 보관 기간 | **시즌 끝나고 1년** (2027 시즌은 2028년 11월 30일까지) | 처리방침. 지우는 스크립트는 남은 일 |
| 대표자명·사업자등록번호·보호책임자 | **나중에 알려 준다** | 비워 두고 값이 들어오면 보이게 만든다. 배포 전 할 일 |
| 현장 접수일 | **하지 않는다** | 가이드라인 2장에서 지운다 |
| 운영시간 | **매일 오전 6시~오후 8시** | 가이드라인 1·11장, FAQ, 오시는 길 |
| 흡연 | **금지** | 가이드라인 5·11장, 약관, FAQ, 오시는 길 |
| 취사·불 | **금지, 도시락은 쉼터에서** | 같음 |
| 쓰레기 | **되가져가기** | 같음 |
| [제안]으로만 있던 규칙 (6장 시설물·작물, 8장 방치 구획, 9장 안전과 분쟁, 5장 아이·통로) | **모두 약관에 넣는다** | [확정]으로 올린다. 방치 구획의 정리 요청은 '내 텃밭' 기능이 없어 "농장이 정리를 요청한다"로만 쓴다 |
| 사이트가 이미 그렇게 동작하는 [제안] (입금 기한, 입금자명, 다른 이름 입금, 입금 전 취소, 환불 절차, 먼저 고른 사람·다 차면 마감, 구획 102개) | **모두 확정** | [확정]으로 올리고 약관·FAQ에 쓴다 |
| 두 번 놓친 회원 | **문의하면 운영자가 풀어 준다** | 작업 2(어드민 '다시 신청할 수 있게 하기') |

## 설계와 다르게 한 것, 더한 것

| 설계서 | 이 계획 | 이유 |
|---|---|---|
| 4.1: `SEASON_OPEN_DATE`가 환불 기준일 | 환불 기준은 새 설정 `REFUND_DEADLINE_DATE`(환불 마감일). 그날 당일까지 확정 취소는 환불할 것, 다음 날 0시(한국 시각)부터 환불 없음. 개장일은 '내 텃밭'·안내 화면에 보이는 날짜로만 쓴다. 마감일이 비어 있으면 지금처럼 환불할 것으로 본다 | 운영자가 3월 31일 환불 마감, 4월 2일 개장으로 따로 정했다 |
| 설정 시드 | `SEASON_OPEN_DATE = <해>-04-02`, `REFUND_DEADLINE_DATE = <해>-03-31`을 기본값으로 넣는다(이미 있으면 그대로) | 배포 때 시드가 실제 DB에 두 값을 넣는다. 가이드라인 날짜와 같다는 것을 테스트가 본다 |
| 0.2의 8번: 두 번 놓치면 "문의를 남기게 한다" | 신청에 `missed_waived_at`을 더하고, 어드민 신청 관리에서 [다시 신청할 수 있게 하기]를 누르면 그 회원의 이번 시즌 놓친 신청에 시각을 적는다. 시각이 있는 신청은 놓친 횟수에 세지 않는다 | 대리 신청이 없어져 문의 뒤에 할 일이 없었다(운영자 결정 2026-12-08) |
| 11장: 문구를 한 번에 고친다 | 자주 묻는 질문(`lib/faq.ts`)과 약관 조항(`lib/terms.ts`), 날짜 문장(`lib/season-calendar.ts`)을 데이터로 두고 `tests/unit/guide-copy.test.ts`가 가이드라인 원문과 같은지 본다 | "가이드라인과 다른 문장이 없다"를 사람이 아니라 테스트가 지킨다 |
| 10.1: 홈 버튼 '자리 고르기'와 '내 텃밭' | 헤더·휴대폰 아래쪽 고정 버튼·안내 페이지의 `/apply` 버튼 이름도 '자리 고르기'로 맞춘다 | 신청 화면의 제목이 '자리 고르기'다 |
| — | 접수 시작 시각 '오전 10시'를 가이드라인 2장·11장과 요약본에 넣는다 | 설계 0.2의 7번(운영자 확정). 계획서 10장이 7단계에서 보라고 남겼다 |

## 파일 구조

| 파일 | 역할 | 작업 |
|---|---|---|
| `lib/refund.ts` | 환불 판정의 기준을 환불 마감일로 | 1 |
| `lib/season.ts`, `lib/schemas/admin.ts`, `app/api/admin/settings/season/route.ts` | `refundDeadline` 읽기·쓰기·검증 | 1 |
| `lib/plot-seed.ts` | 개장일·환불 마감일 기본값 | 1 |
| `lib/admin-applications.ts` | 어드민 취소가 환불 마감일로 판정, `allowReapply()`, 목록에 `reapplyBlocked` | 1, 2 |
| `components/admin/SeasonScheduleForm.tsx`, `app/admin/(panel)/settings/page.tsx` | 설정에 환불 마감일 | 1 |
| `components/admin/applications/CancelPanel.tsx`, `ApplicationList.tsx`, `app/admin/(panel)/applications/page.tsx`, `app/admin/(panel)/page.tsx` | 환불 문장, 재신청 허용 버튼, 대시보드 알림 | 1, 2 |
| `db/schema.ts`, `db/migrations/0004_*.sql` | `applications.missed_waived_at` | 2 |
| `lib/claims.ts`, `lib/errors.ts` | 놓친 횟수에서 허용된 것 빼기, `NOT_BLOCKED`, `TOO_MANY_RELEASES` 문장 | 2 |
| `app/api/admin/applications/[id]/allow-reapply/route.ts` | `POST` 재신청 허용 | 2 |
| `docs/05-guide/farm-operating-guideline.md`, `content/pickle-brief.md` | 가이드라인 v0.4, 요약본 v0.3 | 3 |
| `lib/season-calendar.ts` | 시즌 날짜(접수·환불 마감·개장·종료)와 날짜가 든 문장 | 3 |
| `lib/faq.ts`, `lib/terms.ts` | 자주 묻는 질문, 약관 조항 (가이드라인에서 옮긴 문장) | 3 |
| `lib/corps.ts` | 대표자명·사업자등록번호 자리(지금은 비어 있음), `PRIVACY_OFFICER` | 3 |
| `tests/unit/guide-copy.test.ts`, `tests/unit/season-calendar.test.ts`, `tests/unit/pickle-brief.test.ts` | 가이드라인과 같은지, 옛 표현 없는지 | 3 |
| 홈(`Hero`, `RecruitmentNotice`), `/plots`, `/faq`, `/terms`, `/privacy`, `/about`, `/access`, `/contact`, `/my`, `/notice` | 문구 | 4~6 |
| `components/public/Header.tsx`, `Footer.tsx`, `MobileBottomCTA.tsx`, `ApplyForm.tsx` | 헤더·푸터, 버튼 이름, 번호 안내 | 6 |
| `.env.example`, `README.md` | 옛 값·옛 설명 | 6 |
| `tests/e2e/public-pages.spec.ts`, `tests/e2e/admin-applications.spec.ts`, `tests/e2e/callbacks.spec.ts`, `tests/e2e/helpers.ts` | 화면 테스트 | 7 |
| `CLAUDE.md`, 계획서 9·10장, 설계서 | 문서 | 8 |

---

### Task 1: 환불 마감일 (운영자 결정: 3월 31일까지 환불, 4월 2일 개장)

**Interfaces:**

```ts
// lib/refund.ts — 인자가 개장일에서 환불 마감일로 바뀐다. 계산은 같다(그날 다음 날 0시부터 환불 없음)
export function refundCutoffOf(refundDeadline: string | null): Date | null
export function isRefundable(at: Date, refundDeadline: string | null): boolean
export function refundStatusOnCancel(status, at, refundDeadline): 'NONE' | 'DUE'

// lib/season.ts
export interface Season { …; seasonOpenDate: string | null; refundDeadline: string | null }
export async function updateSeasonSchedule(
  db, input: { opensAt: string; seasonOpenDate: string | null; refundDeadline: string | null }, now?
)

// lib/schemas/admin.ts
seasonScheduleSchema // { opensAt, seasonOpenDate: ymd | '', refundDeadline: ymd | '' }
```

규칙:
- 설정 키 `REFUND_DEADLINE_DATE`('YYYY-MM-DD', 한국 날짜). 비우면 지운다. 기록 `UPDATE_SEASON_SCHEDULE`에 `refundDeadline`을 더한다.
- 어드민 취소(`cancelByAdmin`)는 `season.refundDeadline`으로 판정한다.
- 취소 확인 문장: 환불 대상이면 "환불 마감일(3월 31일(수)) 전 취소라 100,000원을 환불할 것으로 표시합니다. …", 마감일이 없으면 "환불 마감일이 아직 설정되지 않아 환불할 것으로 봅니다.", 지났으면 "환불 마감일(3월 31일(수))이 지나 환불하지 않습니다."
- 설정 화면: 접수 시작 시각, 환불 마감일("확정된 신청을 이 날까지 취소하면 전액 환불, 다음 날 0시부터는 환불하지 않습니다. 약관에 이 날짜가 나옵니다."), 개장일("'내 텃밭'과 안내 화면에 나오는 날짜입니다.").
- 대시보드 접수 칸: 개장일과 환불 마감일. 환불 마감일이 없으면 "환불 마감일이 아직 설정되지 않았습니다. 약관에 나오는 날짜이니 설정에 넣어 주세요."
- 시드 기본값: `SEASON_OPEN_DATE = <해>-04-02`, `REFUND_DEADLINE_DATE = <해>-03-31` (있으면 그대로).

- [x] **Step 1: 테스트를 고친다** — `tests/unit/refund.test.ts`(마감일 `2027-03-31`: 3월 31일 23:59:59 환불, 4월 1일 0시 환불 없음, 4월 2일 개장일에도 환불 없음), `tests/unit/admin-schema.test.ts`(환불 마감일 `''`·날짜 통과, `3/31` 거절), `tests/db/season.test.ts`(`refundDeadline` 읽기·쓰기·지우기), `tests/db/admin-applications.test.ts`(환불 판정을 `REFUND_DEADLINE_DATE`로), `tests/db/plot-seed.test.ts`(기본값 두 개, 이미 있으면 그대로), `tests/auth/admin-api.test.ts`(일정 API에 `refundDeadline`)
- [x] **Step 2: 실패를 확인한다** — Run: `pnpm vitest run tests/unit/refund.test.ts tests/unit/admin-schema.test.ts tests/db/season.test.ts tests/db/admin-applications.test.ts tests/db/plot-seed.test.ts tests/auth/admin-api.test.ts`
- [x] **Step 3: 구현한다** — 위 Interfaces와 화면 문장
- [x] **Step 4: 통과를 확인한다** — 같은 명령, `pnpm typecheck`

---

### Task 2: 재신청 허용 (운영자 결정: 문의하면 운영자가 풀어 준다)

**Interfaces:**

```ts
// db/schema.ts — applications
missedWaivedAt: integer('missed_waived_at', { mode: 'timestamp_ms' }) // 운영자가 재신청을 허용한 시각. 있으면 놓친 횟수에 세지 않는다

// lib/admin-applications.ts
/** 이 신청의 회원이 이번 시즌 다시 신청할 수 있게 한다. 놓친 신청 전부에 시각을 적는다
 *  오류: NOT_FOUND, NOT_BLOCKED */
export async function allowReapply(db: AppDb, applicationId: string, now?: Date): Promise<{ plotNumber: number; waived: number }>
// AdminApplicationView 에 reapplyBlocked: boolean (이 회원이 지금 막혀 있고, 이 신청이 그 회원의 가장 최근 놓친 신청)
```

규칙:
- 놓친 신청 = `RELEASED` 또는 `CANCELLED`(본인 취소)이고 `missed_waived_at`이 비어 있는 것. 운영자 취소는 지금처럼 세지 않는다.
- `allowReapply`: 신청이 없거나 회원 계정이 없으면 `NOT_FOUND`. 그 회원의 놓친 횟수가 `MAX_MISSED_CLAIMS`(2) 미만이면 `NOT_BLOCKED`(409, "이 분은 지금도 홈페이지에서 다시 신청할 수 있습니다."). 맞으면 그 회원·시즌의 놓친 신청 전부에 `now`를 적는다(다시 두 번 놓치면 또 막힌다).
- 기록: `ALLOW_REAPPLY` `{ plotNumber, waived }`, actor `admin`.
- 라우트: `POST /api/admin/applications/[id]/allow-reapply` → 200 `{ plotNumber, waived }`.
- 신청 관리 카드: `reapplyBlocked`면 '온라인 재신청 막힘' 표시와 [다시 신청할 수 있게 하기] → 화면 안에서 한 번 더 묻는다("○○ 님이 홈페이지에서 다시 신청할 수 있게 합니다. 지금까지 놓친 2번을 세지 않습니다." [네, 허용합니다] [그만두기]).
- 공개 문장(`TOO_MANY_RELEASES`): "온라인 신청이 제한됐습니다. 다시 신청하시려면 전화 상담 요청을 남겨 주세요. 운영자가 확인한 뒤 다시 신청하실 수 있게 해 드립니다."
- 가이드라인 2장에 규칙, 10장 '운영자에게 넘기는 것'에 "온라인 신청이 막혔다는 문의"(작업 3).

- [x] **Step 1: 테스트를 쓴다** — `tests/db/claims.test.ts`(허용된 놓침은 세지 않는다), `tests/db/admin-applications.test.ts`(두 번 놓친 회원 → 허용 → 0번, 다시 신청된다; 한 번만 놓쳤으면 `NOT_BLOCKED`; 운영자 취소만 있으면 `NOT_BLOCKED`; 없는 신청 `NOT_FOUND`; 목록의 `reapplyBlocked`는 가장 최근 놓친 신청 하나만; 기록에 이름이 없다), `tests/auth/admin-api.test.ts`(쿠키 없이·회원 쿠키로 401, 200, 다시 409)
- [x] **Step 2: 마이그레이션** — Run: `pnpm db:generate --name missed_waived` → `pnpm db:migrate` (개발용 DB만)
- [x] **Step 3: 실패 확인 → 구현 → 통과** — Run: `pnpm vitest run tests/db/claims.test.ts tests/db/admin-applications.test.ts tests/auth/admin-api.test.ts`, `pnpm typecheck`

---

### Task 3: 가이드라인 v0.4, 요약본 v0.3, 문장 데이터와 맞대기 테스트

**가이드라인 v0.4에서 바꾸는 것** (운영자 답 그대로):
- '먼저 정해 주실 것'은 남은 셋(자물쇠 번호 알리는 방법, 현금영수증, 대표자명·사업자등록번호·개인정보 보호책임자)만. 정한 것은 '정한 것 (2026-12-08)' 표로 옮긴다.
- 1장: 시즌(2027년 4월 2일(금) 개장 ~ 11월 30일(화)), 운영시간(매일 오전 6시~오후 8시), 운영 법인 이름을 은행 예금주 표기와 맞춘다(케이제이팜(KJ팜)), 계약 상대(구획이 속한 법인, 설계 0.2의 6번).
- 2장: 접수 시작 오전 10시(설계 0.2의 7번), 현장 접수일 삭제, [제안] 셋을 [확정], 구획 102개, 두 번 놓치면 막히고 문의하면 운영자가 풀어 준다.
- 3장: 가격 [확정](개장 뒤에 신청해도 같은 금액), 입금자명·다른 이름·입금 기한 [확정]. 입금자명 예시는 있는 구획 번호(`홍길동27`)로.
- 4장: 입금 전 취소 [확정], 환불은 2027년 3월 31일(수)까지 전액·4월 1일(목) 0시부터 없음·예외 없음, 환불 절차(전화 상담 요청 → 입금한 계좌로) [확정].
- 5장: 흡연 금지, 불 쓰는 조리 금지·도시락은 쉼터, 쓰레기 되가져가기, 아이·통로 [확정].
- 6장·8장·9장: [확정]. 8장 정리 요청은 "농장이 요청한다"로. 9장에 지금 약관의 작황·재해 조항을 [현행]으로 옮긴다.
- 10장: '운영자에게 넘기는 것'에 온라인 신청이 막혔다는 문의.
- 11장: 신청 시작 답에 오전 10시, 환불 답을 날짜로, 새 질문 여섯(개장, 운영시간, 담배, 취사, 쓰레기, 온라인 신청이 막혔다).

**요약본 v0.3:** 10장·11장과 같게. '아직 정하지 않은 것'은 자물쇠 번호와 현금영수증 둘.

**Interfaces:**

```ts
// lib/season-calendar.ts (DB를 모르는 순수 함수. 화면이 readSeason() 결과를 넘긴다)
export const SEASON_END_MONTH_DAY = '11-30'
export function seasonEndDate(seasonYear: number): string       // '2027-11-30'
export function formatFullDateKo(date: Date): string            // '2027년 3월 31일(수)'
export function formatMonthDayKo(date: Date): string            // '3월 31일'
export interface SeasonDates { opensAt: Date | null; refundDeadline: Date | null; refundCutoff: Date | null; openDate: Date | null; endDate: Date }
export function seasonDates(season: SeasonLike): SeasonDates
export function termsRefundRules(season: SeasonLike): string[]  // 약관·분양 안내 (가이드라인 4장)
export function faqRefundAnswer(season: SeasonLike): string     // FAQ·내 텃밭 (가이드라인 11장)

// lib/faq.ts
export interface FaqItem { q: string; a: string; fromGuide?: boolean; link?: { href: string; label: string } }
export const CONTACT_FAQ: FaqItem[]                             // /contact 의 다섯 (운영자가 고른 것)
export function faqGroups(season: SeasonLike): { title: string; items: FaqItem[] }[]

// lib/terms.ts
export interface TermsArticle { title: string; clauses: string[]; table?: … }
export function termsArticles(season: SeasonLike): TermsArticle[]
```

`tests/unit/guide-copy.test.ts`:
- 가이드라인 11장 표를 읽어 `fromGuide` 질문의 답이 글자 그대로 같다(`/contact` 다섯과 `/faq`)
- 약관 조항(날짜 문장 제외)이 가이드라인에 글자 그대로 있다. 날짜 문장은 시드 기본값으로 만들면 가이드라인 4장과 같다
- 시드 기본값(`seedSettings`)의 날짜가 가이드라인의 날짜와 같다
- 옛 표현이 `app/ components/ lib/ content/`에 없다: '300구획', '전 300', '구좌', '자동 배정', '인접', '동호회', '신청번호', '1~3일 내', 'BANK_INFO', '351-1352', '/apply/status', '본인 조회', '3월 초'
- 요약본: 11장 각 줄이 `- 질문 → 답`으로 들어 있다, `[미정]` 2개

- [x] **Step 1:** 가이드라인과 요약본을 고친다
- [x] **Step 2:** 테스트를 쓰고 실패를 확인한다 — Run: `pnpm vitest run tests/unit/guide-copy.test.ts tests/unit/season-calendar.test.ts tests/unit/pickle-brief.test.ts`
- [x] **Step 3:** `lib/season-calendar.ts`, `lib/faq.ts`, `lib/terms.ts`를 쓴다. 옛 표현 검사는 작업 4~6을 마친 뒤에 통과한다

---

### Task 4: 홈, 분양 안내, 자주 묻는 질문

- **홈**: Hero 띠 시즌 `4월 — 11월`, 규모 `102구획 · 5평`(도형 파일 수와 `PLOT_AREA_PYEONG`), 가격 `formatKrw(PRICE_PER_PLOT_KRW) / 구획`. 버튼 [자리 고르기 →](`/apply`) [내 텃밭](`/my`). `RecruitmentNotice`는 서버에서 설정을 읽는다: 접수 전 "2월 1일(월) 오전 10시부터 신청을 받습니다.", 접수 중 "지금 신청을 받고 있습니다.", 꺼짐 "지금은 신청을 받지 않습니다." 일정 표(접수·환불 마감·개장·시즌 끝)와 신청 방법 네 줄(가이드라인 2장 순서).
- **분양 안내(`/plots`)**: 제목 "5평 한 구획, 지도에서 직접 고릅니다". 띠(구획 102·5평, 100,000원/구획, 1년에 한 번 계좌이체). 가격(한 구획 가격, 추가 비용 없음, 개장 뒤 같은 금액, 한 분 한 구획). 신청 방법(순서, 홈페이지에서만, 가족이 대신할 때). 시설(가이드라인 7장). 시즌 일정(설정의 날짜). 입금과 확인(계좌는 고른 뒤 화면에, 예금주 두 법인, 입금자명, 기한, 확인 시각, 문자 없음, 전화·문자로 입금 요구 안 함, 환불 문장). `BANK_INFO_DISPLAY`와 구좌표는 없다. 설정을 읽으므로 `force-dynamic`.
- **자주 묻는 질문(`/faq`)**: `faqGroups(season)`를 그린다. 묶음: 신청, 요금·입금·환불, 이용, 재배, 문의. 아래 안내는 전화 상담 요청으로.

- [x] Next.js 문서 `03-file-conventions/page.md`, `route-segment-config`(dynamic)를 읽는다
- [x] 구현한다. Run: `pnpm typecheck && pnpm lint`. 개발 서버에서 휴대폰 폭으로 연다

---

### Task 5: 약관, 개인정보 처리방침

- **약관(`/terms`)**: `termsArticles(season)`. 제1조 목적과 계약 상대(두 법인과 지번 표), 제2조 분양 대상과 기간, 제3조 신청, 제4조 요금과 입금, 제5조 취소와 환불(날짜), 제6조 이용 규칙, 제7조 재배 규칙, 제8조 방치 구획과 시즌 종료, 제9조 안전과 책임, 제10조 문의. 부칙: 2027 시즌 신청부터 적용. 대표자명·사업자등록번호는 값이 생기면 제1조 표에 나온다.
- **처리방침(`/privacy`)**: 처리 목적, 항목(신청: 이름·휴대폰 번호·입금자명·실제 입금자명·동의 시각 / 로그인: 카카오 회원번호·구글 계정 식별 번호, 이름·이메일·사진은 받지 않음 / 입금: 입금 일시·금액·입금자명·보낸 은행 표기, 출금·잔액은 저장 안 함 / 전화 상담 요청: 이름·휴대폰 번호·통화하기 좋은 시간·문의 종류·내용·동의 시각·통화 결과), 받지 않는 것(주민등록번호, 이메일, 홈페이지는 IP를 저장하지 않음. 호스팅 업체의 접속 기록은 남을 수 있음), 보관 기간(시즌 끝나고 1년, 로그인 식별 번호는 마지막으로 쓴 시즌 끝나고 1년), 파기, 제3자 제공 없음, 처리 위탁(Turso 데이터 보관·서버 일본 도쿄, Netlify 홈페이지 서버, 피클 전화 회신), 로그인 제공자, 정보주체의 권리(열람은 '내 텃밭', 정정·삭제·처리정지는 전화 상담 요청), 쿠키(로그인 유지용만, 분석 도구 없음), 안전 조치, 보호책임자(값이 생기면 나온다), 시행일.

- [x] 구현한다. Run: `pnpm typecheck && pnpm lint`

---

### Task 6: 소개, 오시는 길, 전화 상담 요청, 내 텃밭, 헤더·푸터

- **소개(`/about`)**: 300구획·구좌·인접·동호회 문장을 지운다. 운영 법인 둘. 교통은 서울에서 차로 약 30분, 7호선 부천종합운동장역 5번 출구에서 걸어서 약 12분. 규모 102구획, 시즌 4월~11월. 재배는 운영자에게 물어볼 수 있다(6장).
- **오시는 길(`/access`)**: 주차 "주말 오전에는 붐빕니다", 안내사항을 가이드라인 1·5장으로(운영시간, 자물쇠, 농기구, 목줄, 담배·조리 금지와 도시락은 쉼터, 쓰레기 되가져가기). 버튼 '자리 고르기'.
- **전화 상담 요청(`/contact`)**: `CONTACT_FAQ`(다섯 질문은 그대로, 신청 시작과 입금 확인 답을 11장 새 문장으로).
- **내 텃밭(`/my`)**: 입금 대기의 확인 안내를 가이드라인 3장으로("입금 확인은 2월 1일부터 3일까지는 오전 10시부터 밤 10시까지 한 시간마다, 그 뒤에는 매일 밤 9시에 합니다." "확인되면 이 화면이 '확정'으로 바뀝니다. 문자는 따로 보내 드리지 않습니다."). 확정 화면에 환불 문장(`faqRefundAnswer`).
- **공지(`/notice`)**, 처리방침 아래 버튼: `/apply/status` → '내 텃밭'(`/my`).
- **헤더**: 메뉴 + [내 텃밭](외곽선) + [자리 고르기]. 휴대폰 메뉴에도 둘.
- **푸터**: 법인 둘(이름, 대표자·사업자등록번호는 값이 생기면), 주소. 바로가기: 분양 안내, 자리 고르기, 내 텃밭, 오시는 길, 자주 묻는 질문, 공지사항, 전화 상담 요청. © 여월농장.
- **휴대폰 아래쪽 고정 버튼**: '자리 고르기'. **신청 폼**: 휴대폰 번호 아래 "실제로 쓰실 분의 번호를 적어 주세요. 가족이 대신 신청하실 때도 같습니다."
- `.env.example`의 `BANK_INFO_DISPLAY`·`OPERATOR_PHONE`과 '사업 정보' 묶음을 지운다. README의 옛 기능 설명을 고친다.

- [x] 구현한다. Run: `pnpm typecheck && pnpm lint && pnpm vitest run tests/unit/guide-copy.test.ts` (옛 표현 검사가 여기서 통과한다)

---

### Task 7: 화면 테스트

`tests/e2e/public-pages.spec.ts`:
1. 홈·분양 안내·자주 묻는 질문·약관·처리방침·소개·오시는 길·전화 상담 요청을 열면 옛 표현이 없다(본문 글자)
2. 헤더에 '내 텃밭'(→ `/my`), 푸터에 '전화 상담 요청'(→ `/contact`)과 두 법인 이름
3. 약관에 환불 마감일이 날짜로 나온다(개발용 DB 설정값으로 기대 문장을 만든다. 없으면 '정해지면 공지')
4. 분양 안내에 계좌번호가 없다

`tests/e2e/admin-applications.spec.ts`에 더한다: 시험 회원이 두 번 신청·취소 → `/my`에 제한 문장 → 어드민 신청 관리에서 [다시 신청할 수 있게 하기] → `/my`에 [자리 고르러 가기]. 환불 시험의 건너뛰기 조건을 환불 마감일로.

`tests/e2e/callbacks.spec.ts`: 요약본의 `[미정]` 수 9 → 2, 고정 버튼 이름.

- [x] 개발 서버를 띄우고 Run: `pnpm test:e2e` / Expected: 기존 25개와 새 테스트 통과. 끝나면 개발용 DB에 시험 신청이 남지 않는다

---

### Task 8: 문서 갱신, 전체 확인

- [x] **Step 1:** `CLAUDE.md`(진행 상태 7단계 ✅, 디렉토리 구조에 새 파일, 핵심 기능의 환불), 계획서 9장(확정 표)·10장, 설계서(4.1 설정·컬럼, 10.2 API, 10.5 신설, 11장, 13장, 14장 배포 할 일, 16장, Version History), 이 문서(상태·결과)
- [x] **Step 2:** Run: `pnpm test && pnpm typecheck && pnpm lint`. 개발 서버를 끄고(3000번이 비었는지 본다) `pnpm build`. 개발 서버를 다시 띄우고 `pnpm test:e2e`. 끝나면 `pnpm tsx scripts/check-db.ts`로 개발용 DB를 본다

---

## 실행 결과 (2026-12-08)

| 확인 | 결과 |
|---|---|
| `pnpm test` | 45개 파일, **600개 통과** (시작 540개) |
| `pnpm typecheck` | 통과 |
| `pnpm lint` | 오류 0, 경고 5 (모두 전부터 있던 것: `AnnouncementEditor`의 `watch()`, `scripts/bank-check/step*_*.js`의 안 쓰는 변수) |
| `pnpm build` | 통과. 날짜를 읽는 공개 페이지(`/`, `/plots`, `/faq`, `/terms`, `/about`, `/contact`)는 동적, `/privacy`·`/access`는 정적. 새 라우트 `/api/admin/applications/[id]/allow-reapply` |
| `pnpm test:e2e` | **33개 통과** (시작 25개. 공개 페이지 7개와 재신청 허용 1개를 더했다) |
| `scripts/check-db.ts` | 102구획 모두 선택 가능, 신청·입금·반영 기록 0건. 설정에 `REFUND_DEADLINE_DATE=2027-03-31`, `SEASON_OPEN_DATE=2027-04-02`, `RECRUITMENT_OPENS_AT=2027-02-01T10:00:00+09:00` |
| 화면 확인 | 개발 서버에서 공개 페이지 열 곳의 본문 글자를 뽑아 날짜·법인·옛 표현을 봤다. 데스크톱 1280px·1024px, Pixel 7에서 홈·분양 안내·약관·처리방침·푸터를 찍어 봤다 |

마이그레이션 `0004_missed_waived`는 개발용 DB(`local.db`)에만 적용했다. 시드(`pnpm db:seed`)를 개발용 DB에 한 번 돌려 날짜 기본값을 넣었다. 실제 사이트·실제 DB·외부 서비스에는 아무것도 보내지 않았다.

## 실행하면서 달라진 것

| 계획 | 실제 | 이유 |
|---|---|---|
| `allowReapply`: 회원 계정이 없으면 `NOT_FOUND` | `NOT_BLOCKED` | 계정이 없는 신청(옛 대리 신청)은 놓친 횟수를 세지 않으므로 막힌 적이 없다 |
| 설정 칸 제목 '접수 일정' | '시즌 일정' (접수 시작 시각, 환불 마감일, 개장일) | 세 날짜를 함께 둔다 |
| 가이드라인 11장에 새 질문 여섯 | 15개 → 38개 | 약관·분양 안내에 쓰는 규칙(입금자명, 기한, 취소, 시설, 재배, 방치, 시즌 끝 등)을 자주 묻는 질문에도 같은 문장으로 넣었다. 요약본도 38줄 |
| `CONTACT_FAQ` 상수, `FaqItem.fromGuide` | `contactFaq(season)` 함수, 모든 답이 가이드라인에서 온다. 전화에서만 쓰는 두 질문은 `phoneOnly`로 표시해 `/faq`에 싣지 않는다 | 신청 시작 답에 설정의 날짜가 들어간다. 그래서 `/contact`도 동적 페이지가 됐다 |
| 헤더는 `md`부터 펼침 | `lg`(1024px)부터 펼친다. 메뉴 버튼은 44px | 768px에서 메뉴 일곱과 버튼 둘이 한 줄에 들어가지 않는다 |
| 휴대폰 아래쪽 고정 버튼 | `nav` '화면 아래 바로가기'로 감쌌다 | 푸터에도 '자리 고르기' 링크가 생겨 화면 테스트가 고정 버튼만 찾을 이름이 필요했다 |
| — | 가이드라인 1장의 법인 이름 'KJ팜'을 '케이제이팜(KJ팜)'으로 고쳤다(약관 제1조도) | 10장·`lib/corps.ts`·계획서 9장 예금주명과 달랐다. 계획 작업 3에 적어 둔 것을 빠뜨렸었다 |
| — | 가이드라인 13장에 입금 행의 거래 메모(`bank_memo`)와 로그인 회원번호의 보관 기간을 넣었다 | 실제로 저장하는 항목을 처리방침에 빠짐없이 적으려고 |
| — | 신청 폼 동의 아래에 "시즌이 끝나고 1년 뒤에 지웁니다." | 운영자가 정한 보관 기간을 동의하는 화면에도 보인다 |
| — | `lib/season-calendar.ts`에 `seasonMonthsLabel`("4월 — 11월") | 홈 띠와 소개의 시즌 표시를 개장일 설정에서 읽는다 |
| — | 소개 페이지의 교통 문장을 "7호선 부천종합운동장역 5번 출구에서 걸어서 약 12분"으로 | 옛 "부천역에서 버스" 문장 대신, 오시는 길에 있는 도보 약도와 같은 내용 |
| 옛 표현 검사 18개 | 21개 ('가족 단위', '하루 한 번 밤에', '주식회사 KJ팜' 추가) | 화면에서 찾은 것을 다시 못 들어오게 |
| `/notice` 아래 버튼만 바꾼다 | 위 문장도 "신청 상태는 로그인해서 '내 텃밭'에서 보실 수 있습니다." | 옛 '본인 신청 조회'를 가리키던 문장 |

## 남은 것

- **대표자명·사업자등록번호·개인정보 보호책임자**: 운영자가 알려 주면 `lib/corps.ts`의 `ceo`·`bizNo`·`PRIVACY_OFFICER`에 넣는다. 약관 제1조 표, 푸터, 처리방침 10번에 저절로 나온다. 가이드라인 '먼저 정해 주실 것' 12번과 '정한 것' 표를 함께 고친다.
- **처리방침의 피클 '나라' 칸**이 '—'다. 피클이 정보를 어디에 두는지 확인해 적는다.
- **처리방침 시행일**(`PRIVACY_EFFECTIVE`, 2027년 2월 1일): 배포일에 맞출지 배포 때 본다. 구글 `Publish app`은 새 처리방침이 올라간 뒤에 누른다(설계서 14장).
- **보관 기간대로 지우는 스크립트**가 없다. 2027 시즌 정보는 2028년 11월 30일까지 둔다고 적었으니 그 전에 만든다.
- 가이드라인·요약본의 날짜(4월 2일, 3월 31일, 11월 30일)는 문서에 적힌 값이다. 설정에서 날짜를 바꾸면 홈페이지는 따라 바뀌지만 가이드라인·요약본은 손으로 고친다. 시드 날짜가 가이드라인과 같은지는 테스트가 본다.
- `[미정]` 둘(출입문 자물쇠 번호 알리는 방법, 현금영수증)은 홈페이지에 쓰지 않았다.
- 8단계: 어르신 사용성 점검 때 약관·처리방침의 길이와 글자 크기, 자주 묻는 질문 36개의 묶음이 쓸 만한지 본다.

