# 개편 4단계: 입금 대조와 밤 9시 자동 조회 Implementation Plan

> **상태: 완료 (2026-12-08).** 테스트 402개, PC 스크립트 테스트 29개, 화면 테스트 10개 통과. 타입 검사·린트·빌드 통과. 운영자 승인을 받아 실제 농협 빠른조회로 두 계좌를 조회해 개발 서버로 보냈고, 호정의 1원 입금이 어드민 '입금 대조'에 미매칭으로 떴다. 작업 스케줄러에는 등록하지 않았다(`-WhatIf`만). 커밋하지 않았다. 작업 브랜치는 로컬의 `feat/site-renewal-2027`.

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** 두 계좌의 입금 내역이 홈페이지로 들어오면 입금자명과 금액으로 신청을 찾아 한꺼번에 확정한다. 맞추지 못한 입금과 기한 지난 미입금만 운영자가 어드민 '입금 대조' 화면에서 처리한다. 입금 내역은 운영자 PC가 매일 밤 9시에 농협 빠른조회로 읽어 보낸다.

**Architecture:** 대조 규칙은 DB를 모르는 순수 함수(`lib/bank/match.ts`)다. 입금 한 줄은 쓰기 트랜잭션 하나에서 저장과 확정을 함께 끝낸다(`lib/bank/ingest.ts`). 자동 조회(`POST /api/bank/ingest`, 전용 열쇠)와 파일 올리기(`POST /api/admin/bank/upload`)가 같은 `ingestDeposits()`로 들어오고, 같은 입금은 지문(`row_key`)이 같아 한 번만 처리된다. 반영할 때마다 `bank_syncs`에 한 줄을 남기고, 이것이 "오늘 반영됨"과 일괄 해제의 근거가 된다. 운영자 PC의 `nightly.py`는 Aside로 빠른조회 화면의 표를 읽어 지문을 만들고 보낸다. 잔액은 서버로 오지 않는다.

**Tech Stack:** Next.js 16.2 (App Router), Drizzle ORM + libSQL, zod 4, SheetJS(xlsx) 0.20.3, Vitest 4, Playwright 1.60, Python 3.13 (표준 라이브러리만), Aside CLI, Windows 작업 스케줄러.

**설계서:** [site-renewal-2027.design.md](../../02-design/features/site-renewal-2027.design.md) 3.4(입금 내역이 들어오는 길), 4.1·4.2(데이터, 상태가 바뀌는 길), 7장(입금 대조), 13장(테스트)

## Global Constraints

- 커밋·푸시·PR·배포를 하지 않는다. 각 작업의 마지막 단계는 커밋이 아니라 확인 명령이다.
- 이 저장소는 GitHub 공개 저장소다. 비밀번호·키 값을 코드, 문서, 테스트에 적지 않는다. 입금 수신 열쇠는 `process.env.BANK_INGEST_TOKEN`으로만 읽는다.
- **실제 농협 빠른조회는 운영자에게 먼저 묻고 돌린다.** 묻기 전에는 스크립트를 쓰고 단위 테스트만 한다.
- **작업 스케줄러 등록은 하지 않는다.** `register-task.ps1`은 만들기만 하고, 확인은 `-WhatIf`로만 한다. 등록은 배포 때 한다(설계서 14장 7번).
- 농협 엑셀 원본이 아직 없다. 파일 읽기는 머리글 이름으로 열을 찾게 만들고, 원본을 받으면 확정할 것을 이 문서 끝에 남긴다.
- 은행 조회 값(계좌번호·계좌 비밀번호·사업자번호)은 운영자 PC의 `C:\Users\<사용자>\.yeowol\bank.env`에만 있다. 읽어서 화면에 찍거나 대화·문서·저장소에 옮기지 않는다.
- 페이지·라우트 코드를 쓰기 전에 `node_modules/next/dist/docs/`의 해당 문서를 읽는다(AGENTS.md). 이번에 읽은 문서: `01-app/03-api-reference/03-file-conventions/route.md`(`params`는 Promise, 본문은 `request.formData()`).
- **자동으로 자리를 빼앗지 않는다.** 미입금 해제는 운영자가 목록을 보고 누를 때만 일어난다. 두 계좌가 모두 그 신청의 기한 뒤에 성공적으로 반영됐을 때만 해제할 수 있다.
- 다른 법인 계좌로 들어온 입금은 자동으로 확정하지 않는다.
- 입금 행만 저장한다. 출금과 잔액은 저장하지 않는다. 잔액은 지문을 만들 때만 쓰고 버린다.
- 구획과 신청은 한 트랜잭션에서 조건부 UPDATE로 함께 바꾸고 `audit_logs`에 남긴다. 누가 했는지는 `system:bank`, `admin`으로 적는다. 기록에 이름·입금자명은 넣지 않는다.
- DB를 바꾸는 함수는 `db: AppDb`를 인자로 받고 `writeTx(db, fn)`(`lib/write-tx.ts`)으로 감싼다. `db.transaction()`을 직접 쓰지 않는다.
- 오류는 `DomainError(code)`로 던진다. 새 코드는 `lib/errors.ts`의 `ERRORS`에 HTTP 상태와 문장을 함께 넣는다. API 라우트는 인증, 입력 검증, 함수 호출, `errorResponse()`만 한다.
- 가격은 구획당 100,000원(`lib/pricing.ts`). 대조는 신청에 적힌 금액(`applications.amount_krw`)과 비교한다.
- 어드민 API는 `requireAdmin()`으로 시작한다. 회원 세션으로 부르면 401이다.
- 화면은 `.impeccable.md`를 따른다: 이모지·그라데이션 없음, 한국어 라벨, 좌측 정렬. 어드민은 50~70대 운영자가 휴대폰·태블릿으로 쓴다. 버튼은 크게, 한 줄에 한 가지 일.
- import 순서와 이름 규칙은 CLAUDE.md의 코딩 컨벤션을 따른다.

## 계획을 쓰기 전에 확인한 것 (2026-12-07)

| 확인한 것 | 결과 | 계획에 반영 |
|---|---|---|
| 지금 테스트 | `pnpm test` 204개 통과 | 각 작업은 이 숫자에서 늘어난다 |
| 개발 서버 | `http://localhost:3000`이 떠 있다 | 그대로 쓴다. `pnpm build`는 서버를 끄고 돌린다 |
| Next.js 16의 라우트 | `params`는 Promise다(`await ctx.params`). 파일은 `await request.formData()`로 받는다 | 작업 7 |
| 엑셀을 읽을 패키지 | SheetJS(`xlsx`). npm 등록소의 것은 0.18.5에서 멈췄고, 새 판은 `https://cdn.sheetjs.com/xlsx-0.20.3/xlsx-0.20.3.tgz`로 설치한다. `XLSX.read(Uint8Array)`로 xls·xlsx를 읽고, `sheet_to_json(ws, { header: 1 })`로 줄·칸 배열을 얻는다. 날짜 칸은 기본으로 숫자(엑셀 날짜 번호)로 온다 | 작업 6. 글자·숫자 두 경우를 다 읽는다 |
| 농협 엑셀 원본 | 없다. 실제 파일이 xls인지, HTML 표를 xls라고 이름 붙인 것인지 모른다 | 작업 6. 머리글 이름으로 열을 찾는다. xls·xlsx·HTML 표(UTF-8, EUC-KR)를 다 받는다 |
| 빠른조회 결과 표 | 앞 세션은 화면을 글자로 떠서 눈으로 읽었다. 표의 HTML 구조와 기간 고르는 단추, 쪽 넘김은 기록해 두지 않았다 | 작업 10. 표는 머리글 이름으로 찾는다. 기간·쪽 넘김은 실제 조회로 확인한다(운영자에게 묻고) |
| 반영 기록을 둘 곳 | 설계서 4.1에 반영 기록 테이블이 없다. `audit_logs`에 넣으면 "두 계좌의 마지막 성공 반영 시각"을 JSON 안에서 찾아야 한다 | 작업 1. `bank_syncs` 테이블을 더한다 |
| 어드민 메뉴 | `AdminSidebar`와 `AdminMobileNav`가 같은 목록을 따로 갖고 있다 | 작업 8. 목록을 `admin-nav.ts` 한 곳으로 옮기고 '입금 대조'를 더한다 |
| `.env.local` | `BANK_INGEST_TOKEN`이 없다 | 작업 9. 임의 값을 만들어 넣는다(화면에 찍지 않는다) |
| 운영자 PC | Python 3.13.14, Aside CLI, Node 24.19, pnpm 11.20 | 작업 10 |

## 설계와 다르게 한 것, 더한 것

| 설계서 | 이 계획 | 이유 |
|---|---|---|
| 4.1: 테이블 8개 | `bank_syncs`를 더한다(반영 한 번에 한 줄: 계좌, 성공·실패, 조회 시각, 건수, 실패 사유) | 7.3의 "반영 상태"와 "두 계좌가 모두 기한 뒤에 성공적으로 반영됐을 때만 해제"가 이 기록을 본다 |
| 7.2: 함수가 입금 목록과 후보 목록을 받는다 | `matchDeposit(입금 한 줄, 신청 목록)`. 입금마다 트랜잭션 안에서 신청 목록을 새로 읽어 넘긴다 | 앞 줄이 확정한 신청이 다음 줄의 후보에서 빠져야 한다. 한 사람이 두 번 보낸 입금을 둘 다 확정으로 치지 않는다 |
| 7.2의 5: 사유 `NO_CANDIDATE`, `AMBIGUOUS`, `AMOUNT_MISMATCH`, `ALREADY_RELEASED` 등 | `ALREADY_CONFIRMED`를 더한다. 같은 번호·같은 이름의 신청이 이미 확정돼 있으면 이름만으로 다른 신청을 찾지 않고 이 사유로 남긴다 | 두 번 보낸 입금이 이름이 같은 다른 사람의 신청을 확정하는 일을 막는다. 운영자는 환불할 입금을 바로 알아본다 |
| 7.2의 2: 다른 법인이면 `WRONG_ACCOUNT` (숫자가 있을 때) | 숫자가 없어도, 이름이 같은 입금 대기 신청이 이 법인에 없고 다른 법인에 1건이면 `WRONG_ACCOUNT` | "다른 계좌로 보낸 입금까지 본 뒤에 푼다"(7.3)가 성립하려면 이름만 쓴 입금도 잡아야 한다 |
| 7.2: 대조는 입금이 들어올 때 한 번 | 반영할 때마다 **앞서 못 맞춘 입금을 다시 대조한다** | 계획서 3.4의 "다른 이름으로 입금했어요 → 다음 대조 때 그 이름으로 찾는다". 입금이 먼저 들어오고 이름을 나중에 적는 경우다 |
| 7.3: 미매칭이 남아 있으면 경고 | 경고에 더해, **처리 안 된 입금의 추정 후보인 신청은 일괄 해제에서 뺀다**. 일괄 해제는 화면에 보인 신청 ID만 받아 그중 지금도 조건이 맞는 것만 푼다 | 금액이 달라 못 맞춘 입금이 있는 신청을 실수로 푸는 일을 막는다. 화면을 본 뒤에 새로 조건이 맞게 된 신청은 풀리지 않는다 |
| 7.1: 응답 `{ received, new, matched, unmatched }` | `rematched`(다시 대조해 확정한 건수)와 `done`을 더한다. 서버는 6초 동안 처리하고 남으면 `done: false`를 준다. 보내는 쪽이 같은 내용을 다시 보내면 이어서 처리한다 | 입금 한 건에 트랜잭션 하나라 건수가 많으면 서버 함수 시간 제한에 걸릴 수 있다. 같은 내용을 다시 보내도 안전하므로(지문) 끊어서 처리한다. 반영 기록은 다 끝났을 때만 남긴다 |
| 7.3: 파일 올리기는 계좌를 파일에서 읽는다 | 파일의 머리글 위쪽에서 계좌번호를 찾고, 못 찾으면 화면에서 고른 계좌를 쓴다. 둘이 다르면 받지 않는다 | 원본을 보지 못했다. 계좌번호가 가려져 나오면 고르게 한다 |
| 10.2: `revive`는 신청만 받는다 | 그대로 둔다. 여기에 더해 미매칭 입금을 **해제된 신청에 연결하면 되살리기까지 한 번에** 한다 | 늦게 들어온 입금은 미매칭 목록에 "해제된 신청"으로 뜬다. 그 자리에서 끝내게 한다 |
| 7.4: 은행이 오류를 내면 그날 다시 시도하지 않는다 | 조회 단추를 누른 뒤의 실패는 모두 그날 다시 조회하지 않는다. 누르기 전의 실패(입력란에 값이 안 들어감)는 한 번만 다시 한다 | 틀린 값으로 조회가 쌓이는 것을 막는 규칙이다. 조회를 누르지 않았으면 오류 횟수가 쌓이지 않는다 |

## 실행하면서 달라진 것 (2026-12-07~08)

계획대로 되지 않아 고친 것들이다. 아래 작업의 코드는 고친 뒤의 것이다.

| 무엇이 | 왜 | 어떻게 고쳤나 |
|---|---|---|
| `BankUploadForm`의 이어 보내기 (작업 8) | 반복문 안에서 `total`을 다시 쓰자 타입 검사가 `never`로 좁혀 오류를 냈다 | 이어 보내기를 `uploadAll()` 함수로 떼어 건수를 지역 변수로 더한다 |
| 파일 올리기 화면 테스트 (작업 9) | 계획에는 API 테스트만 있었다. 폼에서 파일을 골라 올리는 길은 눌러 보지 않았다 | `admin-bank.spec.ts`에 엑셀 파일을 골라 두 번 올리는 테스트를 더했다(둘째는 새 입금 0건). 시험 입금은 `clearE2eUploads()`가 지운다. 화면 테스트는 10개 |
| `history.js`의 린트 경고 (작업 10) | 알림창 처리의 `catch (e)`가 쓰지 않는 변수로 걸렸다 | 파일 머리에 그 규칙을 끄는 주석을 달았다 |
| **빠른조회 표의 날짜 칸 (작업 10)** | 실제 조회의 표 머리글은 `구분, 거래일자, 출금금액(원), 입금금액(원), 거래후잔액(원), 거래내용, 거래기록사항, 거래점`이었다. `거래일시` 열이 없고 **`거래일자` 칸에 날짜와 시각이 함께** 있다. 스크립트는 `거래일자`가 있으면 `거래시간` 열이 따로 있다고 보아 "열을 찾지 못함"으로 실패했다 | `nightly.py`의 `find_columns()`·`to_tx_at()`과 `lib/bank/excel.ts`의 `whenOf()`가 `거래일자` 칸 안의 시각도 읽는다. 시각 열이 있으면 그것을 먼저 쓴다. 시험을 실제 머리글로 바꿨다 |
| 조회를 다시 하는 조건 (작업 10) | 기간 단추를 못 찾은 경우도 "조회를 누르기 전"이라 한 번 더 돌게 되어 있었다. 화면이 바뀐 것이라 다시 해도 결과가 같다 | `FetchError`에 `retryable`을 두고, 입력란에 값이 안 들어간 경우만 한 번 다시 한다 |
| 호정 계좌가 그날 막힘 (작업 10) | 위 날짜 칸 문제로 호정 조회가 "조회를 누른 뒤 실패"가 되어 규칙대로 그날 막혔다. 은행은 값을 받아들였다(표가 왔고 알림창이 없었다). 실패는 스크립트가 표를 읽는 쪽이었다 | 운영자에게 다시 묻고 막힘을 푼 뒤 두 계좌를 한 번씩 조회했다 |

## 파일 구조

| 파일 | 역할 | 작업 |
|---|---|---|
| `lib/schemas/bank.ts` | 대조 상태 값, 사유 문장, 수신 본문 스키마 | 1 |
| `lib/errors.ts` | 새 오류 코드 7개 | 1 |
| `lib/corps.ts` | 법인의 짧은 이름(`label`) | 1 |
| `db/schema.ts`, `db/migrations/0003_bank_syncs.sql` | `bank_syncs` 테이블 | 1 |
| `lib/bank/row-key.ts` | 입금 지문, 한국 시각 문자열 | 1 |
| `scripts/bank-check/row-key-vectors.json` | 지문 시험값 (서버와 PC 스크립트가 함께 쓴다) | 1 |
| `lib/bank/match.ts` | 대조 규칙 (순수 함수) | 2 |
| `lib/bank/overdue.ts` | 해제할 수 있는지 판정 (순수 함수) | 2 |
| `lib/bank/settle.ts` | 트랜잭션 안에서 쓰는 조각: 신청 목록 읽기, 확정, 되살리기 | 3 |
| `lib/bank/ingest.ts` | 입금 행 저장과 확정, 다시 대조, 반영 기록 | 3 |
| `tests/helpers/bank-scenario.ts` | 입금 테스트의 공통 준비 | 3 |
| `lib/bank/reconcile.ts` | 신청 연결, 무관한 입금, 일괄 해제, 되살리기 | 4 |
| `lib/bank/ingest-auth.ts` | 전용 열쇠 확인 (고정 시간 비교) | 5 |
| `app/api/bank/ingest/route.ts` | `POST` 자동 조회분 받기 | 5 |
| `lib/bank/excel.ts` | 농협 엑셀 읽기: 표 → 입금 행 | 6 |
| `app/api/admin/bank/upload/route.ts` | `POST` 엑셀 파일 올리기 | 7 |
| `app/api/admin/bank/transactions/[id]/link/route.ts`, `…/ignore/route.ts` | `POST` 신청 연결, 무관한 입금 | 7 |
| `app/api/admin/applications/release-overdue/route.ts` | `POST` 일괄 해제 | 7 |
| `app/api/admin/applications/[id]/revive/route.ts` | `POST` 되살리기 | 7 |
| `lib/bank/overview.ts` | 어드민 화면이 읽는 것: 반영 상태, 처리할 입금, 기한 지난 미입금 | 8 |
| `components/admin/admin-nav.ts` | 어드민 메뉴 목록 | 8 |
| `components/admin/bank/{post.ts,BankUploadForm.tsx,OpenDepositList.tsx,OverdueReleaseList.tsx}` | 화면의 동작 | 8 |
| `app/admin/(panel)/bank/page.tsx` | 입금 대조 화면 | 8 |
| `tests/e2e/{helpers.ts,apply.spec.ts,admin-bank.spec.ts}` | 화면 테스트: 입금 넣기 → 확정 표시, 어드민 화면 | 9 |
| `scripts/bank-check/history.js` | 빠른조회 거래내역: 입력 → 기간 → 조회 → 표 내보내기 | 10 |
| `scripts/bank-check/nightly.py`, `test_nightly.py` | 밤 9시 자동 조회와 단위 테스트 | 10 |
| `scripts/bank-check/register-task.ps1` | 작업 스케줄러 등록 (만들기만 한다) | 10 |
| `.env.example`, `CLAUDE.md`, 계획서 10장, 설계서 | 문서 갱신 | 11 |

코드 블록 앞에 `` `경로` (새 파일): `` 또는 `` `경로` (전체 교체): ``라고 적힌 것은 그 블록이 파일 전체다.

---

### Task 1: 반영 기록 테이블, 오류 코드, 수신 본문 검증, 입금 지문

**Files:**
- Create: `lib/schemas/bank.ts`, `lib/bank/row-key.ts`, `scripts/bank-check/row-key-vectors.json`, `db/migrations/0003_bank_syncs.sql`(drizzle-kit이 만든다), `tests/unit/bank-schema.test.ts`, `tests/unit/bank-row-key.test.ts`
- Modify: `db/schema.ts`, `lib/errors.ts`, `lib/corps.ts`, `tests/db/schema.test.ts`, `tests/unit/errors.test.ts`

**Interfaces:**
- Produces:
  - `lib/schemas/bank.ts`: `BANK_MATCH_STATUS`, `type BankMatchStatus = 'MATCHED' | 'UNMATCHED' | 'WRONG_ACCOUNT' | 'IGNORED'`, `BANK_MATCH_REASON`, `type BankMatchReason = 'NO_CANDIDATE' | 'AMBIGUOUS' | 'AMOUNT_MISMATCH' | 'ALREADY_RELEASED' | 'ALREADY_CONFIRMED'`, `BANK_SOURCE`, `type BankSource = 'AUTO_FETCH' | 'FILE_UPLOAD'`, `BANK_SYNC_STATUS`, `type BankSyncStatus = 'OK' | 'FAILED'`, `BANK_MATCH_REASON_LABEL`, `BANK_SOURCE_LABEL`, `MAX_INGEST_ROWS = 500`, `ingestBodySchema`(→ `{ account: CorpKey; status: 'OK' | 'FAILED'; fetchedAt: Date; reason?: string; rows: { txAt: Date; amountKrw: number; depositor: string; bankMemo: string | null; rowKey: string }[] }`), `linkBodySchema`(→ `{ applicationId: string }`), `releaseBodySchema`(→ `{ applicationIds: string[] }`)
  - `lib/errors.ts`: 새 코드 `BAD_FILE`(400), `TX_ALREADY_HANDLED`(409), `NOT_LINKABLE`(409), `NOT_RELEASED`(409), `PLOT_NOT_AVAILABLE`(409), `APPLICANT_HAS_ACTIVE`(409), `PAYLOAD_TOO_LARGE`(413)
  - `lib/corps.ts`: `Corp.label`(`'호정'`, `'케이제이팜'`)
  - `db/schema.ts`: `bankSyncs` 테이블, `type BankSync`
  - `lib/bank/row-key.ts`: `kstIsoSeconds(date: Date): string`, `rowKeyOf(input: { corp: CorpKey; txAt: Date; amountKrw: number; depositor: string; balanceKrw: number }): string`

- [x] **Step 1: 실패하는 테스트 작성**

`tests/unit/bank-schema.test.ts` (새 파일):

```ts
import { describe, expect, it } from 'vitest'

import {
  ingestBodySchema,
  linkBodySchema,
  releaseBodySchema,
} from '@/lib/schemas/bank'

const KEY = 'a'.repeat(64)

function row(over: Record<string, unknown> = {}) {
  return {
    txAt: '2027-02-01T12:34:39+09:00',
    amountKrw: 100000,
    depositor: ' 홍길동27 ',
    bankMemo: '타행이체',
    rowKey: KEY,
    ...over,
  }
}

function body(over: Record<string, unknown> = {}): Record<string, unknown> {
  return {
    account: 'HOJEONG',
    status: 'OK',
    fetchedAt: '2027-02-01T21:00:41+09:00',
    rows: [row()],
    ...over,
  }
}

const ok = (value: unknown) => ingestBodySchema.safeParse(value).success

describe('ingestBodySchema', () => {
  it('설계서 7.1의 본문을 받아 시각을 Date 로 바꾼다', () => {
    const parsed = ingestBodySchema.parse(body())

    expect(parsed.account).toBe('HOJEONG')
    expect(parsed.fetchedAt.toISOString()).toBe('2027-02-01T12:00:41.000Z')
    expect(parsed.rows[0].txAt.toISOString()).toBe('2027-02-01T03:34:39.000Z')
    expect(parsed.rows[0].depositor).toBe('홍길동27')
    expect(parsed.rows[0].bankMemo).toBe('타행이체')
  })

  it('0건이어도 받는다. rows 가 없으면 빈 목록으로 본다', () => {
    expect(ingestBodySchema.parse(body({ rows: [] })).rows).toEqual([])

    const withoutRows = body()
    delete withoutRows.rows
    expect(ingestBodySchema.parse(withoutRows).rows).toEqual([])
  })

  it('실패 보고는 사유를 담는다', () => {
    const parsed = ingestBodySchema.parse(
      body({ status: 'FAILED', reason: '조회 결과 표를 찾지 못함', rows: [] })
    )
    expect(parsed.status).toBe('FAILED')
    expect(parsed.reason).toBe('조회 결과 표를 찾지 못함')
  })

  it('거래내용이 없으면 null 로 둔다', () => {
    expect(
      ingestBodySchema.parse(body({ rows: [row({ bankMemo: undefined })] })).rows[0]
        .bankMemo
    ).toBeNull()
    expect(
      ingestBodySchema.parse(body({ rows: [row({ bankMemo: '  ' })] })).rows[0].bankMemo
    ).toBeNull()
  })

  it('입금자명이 비어 있어도 받는다 (이자 입금 등)', () => {
    expect(ingestBodySchema.parse(body({ rows: [row({ depositor: '' })] })).rows[0].depositor).toBe('')
  })

  it.each([
    ['모르는 계좌', body({ account: 'OTHER' })],
    ['시간대가 없는 시각', body({ fetchedAt: '2027-02-01T21:00:41' })],
    ['없는 날짜', body({ fetchedAt: '2027-13-41T21:00:41+09:00' })],
    ['지문이 64자 16진수가 아니다', body({ rows: [row({ rowKey: 'xyz' })] })],
    ['금액이 0', body({ rows: [row({ amountKrw: 0 })] })],
    ['금액이 소수', body({ rows: [row({ amountKrw: 1000.5 })] })],
    ['입금자명이 60자를 넘는다', body({ rows: [row({ depositor: '가'.repeat(61) })] })],
    ['행이 500개를 넘는다', body({ rows: Array.from({ length: 501 }, () => row()) })],
    ['사유가 200자를 넘는다', body({ status: 'FAILED', reason: '가'.repeat(201) })],
  ])('받지 않는다: %s', (_name, value) => {
    expect(ok(value)).toBe(false)
  })
})

describe('어드민 본문', () => {
  it('신청 연결은 신청 ID 하나를 받는다', () => {
    expect(linkBodySchema.parse({ applicationId: 'app-1' })).toEqual({
      applicationId: 'app-1',
    })
    expect(linkBodySchema.safeParse({ applicationId: '' }).success).toBe(false)
    expect(linkBodySchema.safeParse({}).success).toBe(false)
  })

  it('일괄 해제는 신청 ID를 1개 이상 200개까지 받는다', () => {
    expect(releaseBodySchema.parse({ applicationIds: ['a', 'b'] })).toEqual({
      applicationIds: ['a', 'b'],
    })
    expect(releaseBodySchema.safeParse({ applicationIds: [] }).success).toBe(false)
    expect(
      releaseBodySchema.safeParse({
        applicationIds: Array.from({ length: 201 }, (_, i) => `a${i}`),
      }).success
    ).toBe(false)
  })
})
```

`scripts/bank-check/row-key-vectors.json` (새 파일):

```json
[
  {
    "corp": "HOJEONG",
    "txAt": "2027-02-01T12:34:39+09:00",
    "amountKrw": 100000,
    "depositor": "홍길동27",
    "balanceKrw": 1234567,
    "rowKey": "915104c4457e04e89147f032aaf715895de209a2fa1ff60c08976b88a9dace78"
  },
  {
    "corp": "KJFARM",
    "txAt": "2027-02-02T00:00:05+09:00",
    "amountKrw": 100000,
    "depositor": "김 영희(88)",
    "balanceKrw": 100000,
    "rowKey": "00678ee60dd28a72784c5887c4b14bd2812bd7de5d7f7d588df98f8d0550ca3f"
  },
  {
    "corp": "HOJEONG",
    "txAt": "2026-12-07T12:34:39+09:00",
    "amountKrw": 1,
    "depositor": "TEST",
    "balanceKrw": 1,
    "rowKey": "0476a034d281f909eac380ff10f4dd2e92fdb8a7531acd021f08061551463f1e"
  }
]
```

`tests/unit/bank-row-key.test.ts` (새 파일):

```ts
import { describe, expect, it } from 'vitest'

import { kstIsoSeconds, rowKeyOf } from '@/lib/bank/row-key'
import type { CorpKey } from '@/lib/corps'
import vectors from '@/scripts/bank-check/row-key-vectors.json'

const BASE = {
  corp: 'HOJEONG' as CorpKey,
  txAt: new Date('2027-02-01T12:34:39+09:00'),
  amountKrw: 100_000,
  depositor: '홍길동27',
  balanceKrw: 1_234_567,
}

describe('kstIsoSeconds', () => {
  it('한국 시각의 초 단위 문자열로 쓴다', () => {
    expect(kstIsoSeconds(new Date('2027-02-01T03:34:39.700Z'))).toBe(
      '2027-02-01T12:34:39+09:00'
    )
  })

  it('자정을 넘으면 날짜가 바뀐다', () => {
    expect(kstIsoSeconds(new Date('2027-01-31T15:00:00Z'))).toBe(
      '2027-02-01T00:00:00+09:00'
    )
  })
})

describe('rowKeyOf', () => {
  // 같은 시험값을 운영자 PC의 스크립트(scripts/bank-check/test_nightly.py)도 쓴다
  it.each(vectors)('PC 스크립트와 같은 지문을 낸다: $depositor', (v) => {
    expect(
      rowKeyOf({
        corp: v.corp as CorpKey,
        txAt: new Date(v.txAt),
        amountKrw: v.amountKrw,
        depositor: v.depositor,
        balanceKrw: v.balanceKrw,
      })
    ).toBe(v.rowKey)
  })

  it('입금자명 앞뒤 공백은 지문에 들어가지 않는다', () => {
    expect(rowKeyOf({ ...BASE, depositor: '  홍길동27 ' })).toBe(rowKeyOf(BASE))
  })

  it('계좌·시각·금액·입금자명·잔액 중 하나라도 다르면 지문이 다르다', () => {
    const base = rowKeyOf(BASE)
    expect(rowKeyOf({ ...BASE, corp: 'KJFARM' })).not.toBe(base)
    expect(
      rowKeyOf({ ...BASE, txAt: new Date('2027-02-01T12:34:40+09:00') })
    ).not.toBe(base)
    expect(rowKeyOf({ ...BASE, amountKrw: 100_001 })).not.toBe(base)
    expect(rowKeyOf({ ...BASE, depositor: '홍길동28' })).not.toBe(base)
    // 같은 초에 같은 이름·금액으로 두 번 들어와도 잔액이 달라 구분된다
    expect(rowKeyOf({ ...BASE, balanceKrw: 1_334_567 })).not.toBe(base)
  })
})
```

`tests/unit/errors.test.ts`의 `describe` 안 맨 끝에 더한다:

```ts
  it('입금 대조 오류의 상태 코드', () => {
    expect(ERRORS.BAD_FILE.status).toBe(400)
    expect(ERRORS.TX_ALREADY_HANDLED.status).toBe(409)
    expect(ERRORS.NOT_LINKABLE.status).toBe(409)
    expect(ERRORS.NOT_RELEASED.status).toBe(409)
    expect(ERRORS.PLOT_NOT_AVAILABLE.status).toBe(409)
    expect(ERRORS.APPLICANT_HAS_ACTIVE.status).toBe(409)
    expect(ERRORS.PAYLOAD_TOO_LARGE.status).toBe(413)
  })
```

`tests/db/schema.test.ts`: '테이블이 모두 있다'의 목록에서 `'bank_transactions',` 앞에 `'bank_syncs',`를 넣고, `describe` 안 맨 끝에 더한다 (import에 `bankSyncs`를 더한다):

```ts
  it('반영 기록의 건수는 기본이 0이다', async () => {
    await ctx.db.insert(bankSyncs).values({
      id: 'sync-1',
      corp: 'HOJEONG',
      status: 'FAILED',
      source: 'AUTO_FETCH',
      fetchedAt: new Date('2027-02-01T21:00:00+09:00'),
      reason: '조회 결과 표를 찾지 못함',
    })
    const row = await ctx.db
      .select()
      .from(bankSyncs)
      .where(eq(bankSyncs.id, 'sync-1'))
      .get()
    expect(row?.received).toBe(0)
    expect(row?.newCount).toBe(0)
    expect(row?.matched).toBe(0)
    expect(row?.unmatched).toBe(0)
    expect(row?.fetchedAt.toISOString()).toBe('2027-02-01T12:00:00.000Z')
  })
```

- [x] **Step 2: 테스트가 실패하는지 확인**

Run: `pnpm vitest run tests/unit/bank-schema.test.ts tests/unit/bank-row-key.test.ts tests/unit/errors.test.ts tests/db/schema.test.ts`
Expected: FAIL. `@/lib/schemas/bank`, `@/lib/bank/row-key`를 찾지 못하고, `ERRORS.BAD_FILE`이 없고, `bank_syncs` 테이블이 없다.

- [x] **Step 3: 구현**

`lib/schemas/bank.ts` (새 파일):

```ts
/**
 * 입금 대조에 쓰는 상태 값과 입력 검증.
 *
 * db/schema.ts 가 이 파일을 읽으므로 '@/' 별칭 대신 상대 경로를 쓴다.
 * 참고: docs/02-design/features/site-renewal-2027.design.md 4.1, 7.1
 */
import { z } from 'zod'

import { CORP_KEYS } from '../corps'

export const BANK_MATCH_STATUS = [
  'MATCHED',
  'UNMATCHED',
  'WRONG_ACCOUNT',
  'IGNORED',
] as const
export type BankMatchStatus = (typeof BANK_MATCH_STATUS)[number]

/** 맞추지 못한 까닭 */
export const BANK_MATCH_REASON = [
  'NO_CANDIDATE',
  'AMBIGUOUS',
  'AMOUNT_MISMATCH',
  'ALREADY_RELEASED',
  'ALREADY_CONFIRMED',
] as const
export type BankMatchReason = (typeof BANK_MATCH_REASON)[number]

export const BANK_SOURCE = ['AUTO_FETCH', 'FILE_UPLOAD'] as const
export type BankSource = (typeof BANK_SOURCE)[number]

export const BANK_SYNC_STATUS = ['OK', 'FAILED'] as const
export type BankSyncStatus = (typeof BANK_SYNC_STATUS)[number]

export const BANK_MATCH_REASON_LABEL: Record<BankMatchReason, string> = {
  NO_CANDIDATE: '맞는 신청이 없습니다',
  AMBIGUOUS: '이름이 같은 신청이 여러 건입니다',
  AMOUNT_MISMATCH: '금액이 다릅니다',
  ALREADY_RELEASED: '기한이 지나 해제된 신청입니다',
  ALREADY_CONFIRMED: '이미 확정된 신청입니다. 한 번 더 보낸 입금일 수 있습니다',
}

export const BANK_SOURCE_LABEL: Record<BankSource, string> = {
  AUTO_FETCH: '자동 조회',
  FILE_UPLOAD: '파일 올리기',
}

/** 한 번에 받는 입금 행 수 */
export const MAX_INGEST_ROWS = 500

const INSTANT_RE =
  /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d{1,3})?(?:Z|[+-]\d{2}:\d{2})$/

/** 시간대가 붙은 ISO 시각 → Date */
const instantSchema = z
  .string()
  .regex(INSTANT_RE)
  .transform((value) => new Date(value))
  .refine((date) => !Number.isNaN(date.getTime()))

export const ingestRowSchema = z.object({
  txAt: instantSchema,
  amountKrw: z.number().int().min(1).max(1_000_000_000),
  depositor: z
    .string()
    .max(60)
    .transform((value) => value.trim()),
  bankMemo: z
    .string()
    .max(60)
    .nullish()
    .transform((value) => value?.trim() || null),
  rowKey: z.string().regex(/^[0-9a-f]{64}$/),
})

/** POST /api/bank/ingest 의 본문 */
export const ingestBodySchema = z.object({
  account: z.enum(CORP_KEYS),
  status: z.enum(BANK_SYNC_STATUS),
  fetchedAt: instantSchema,
  reason: z.string().max(200).optional(),
  rows: z.array(ingestRowSchema).max(MAX_INGEST_ROWS).default([]),
})

export type IngestBody = z.infer<typeof ingestBodySchema>

/** POST /api/admin/bank/transactions/[id]/link 의 본문 */
export const linkBodySchema = z.object({
  applicationId: z.string().min(1).max(64),
})

/** POST /api/admin/applications/release-overdue 의 본문 */
export const releaseBodySchema = z.object({
  applicationIds: z.array(z.string().min(1).max(64)).min(1).max(200),
})
```

`lib/bank/row-key.ts` (새 파일):

```ts
/**
 * 입금 지문. 같은 입금이 자동 조회와 파일 올리기로 두 번 들어와도 한 번만 처리하게 한다.
 *
 *   sha256("계좌|거래일시|금액|입금자명|거래 후 잔액")
 *   예: HOJEONG|2027-02-01T12:34:39+09:00|100000|홍길동27|1234567
 *
 * 운영자 PC의 scripts/bank-check/nightly.py 가 같은 식으로 만든다.
 * 잔액은 지문에만 쓰고 저장하지 않는다.
 *
 * 참고: docs/02-design/features/site-renewal-2027.design.md 4.1
 */
import { createHash } from 'node:crypto'

import type { CorpKey } from '@/lib/corps'

const KST_OFFSET_MS = 9 * 60 * 60 * 1000

/** 한국 시각으로 쓴 초 단위 문자열. 예: 2027-02-01T12:34:39+09:00 */
export function kstIsoSeconds(date: Date): string {
  const kst = new Date(date.getTime() + KST_OFFSET_MS)
  return `${kst.toISOString().slice(0, 19)}+09:00`
}

export interface RowKeyInput {
  corp: CorpKey
  txAt: Date
  amountKrw: number
  /** 거래기록사항 원문 */
  depositor: string
  /** 거래 후 잔액 */
  balanceKrw: number
}

export function rowKeyOf(input: RowKeyInput): string {
  const text = [
    input.corp,
    kstIsoSeconds(input.txAt),
    input.amountKrw,
    input.depositor.trim(),
    input.balanceKrw,
  ].join('|')
  return createHash('sha256').update(text, 'utf8').digest('hex')
}
```

`lib/errors.ts`: `VALIDATION_FAILED` 다음에 `BAD_FILE`을, `NOT_PENDING` 다음에 409 다섯 개와 413을 넣는다.

```ts
  BAD_FILE: {
    status: 400,
    message:
      '파일을 읽지 못했습니다. 농협에서 내려받은 거래내역 파일인지 확인해 주세요.',
  },
```

```ts
  TX_ALREADY_HANDLED: { status: 409, message: '이미 처리한 입금입니다.' },
  NOT_LINKABLE: {
    status: 409,
    message: '입금 대기 중이거나 기한이 지나 해제된 신청에만 연결할 수 있습니다.',
  },
  NOT_RELEASED: {
    status: 409,
    message: '기한이 지나 해제된 신청만 되살릴 수 있습니다.',
  },
  PLOT_NOT_AVAILABLE: {
    status: 409,
    message: '그 구획을 이미 다른 분이 신청해서 되살릴 수 없습니다.',
  },
  APPLICANT_HAS_ACTIVE: {
    status: 409,
    message: '이 신청자에게 다른 신청이 있어 되살릴 수 없습니다.',
  },
  PAYLOAD_TOO_LARGE: { status: 413, message: '보낸 내용이 너무 큽니다.' },
```

`lib/corps.ts`: `Corp`에 `label`을 더하고 두 법인에 값을 넣는다.

```ts
  /** 어드민 화면에 쓰는 짧은 이름 */
  label: string
```

```ts
    label: '호정',        // HOJEONG
    label: '케이제이팜',   // KJFARM
```

`db/schema.ts`: 머리 주석의 테이블 목록에 `bankSyncs : 거래내역 반영 기록`을 더한다. import를 더하고, `bankTransactions`의 `matchStatus`·`source` 열이 상수를 쓰게 바꾸고, `bankTransactions` 다음에 `bankSyncs`를 넣는다.

```ts
import {
  BANK_MATCH_STATUS,
  BANK_SOURCE,
  BANK_SYNC_STATUS,
} from '../lib/schemas/bank'
```

```ts
    matchStatus: text('match_status', { enum: BANK_MATCH_STATUS }).notNull(),
    // …
    source: text('source', { enum: BANK_SOURCE }).notNull(),
```

```ts
/* ─────────────────────────────────────────────────────────
 * BankSync — 거래내역을 한 번 반영한 기록.
 * "오늘 반영됨"과 일괄 해제(두 계좌가 기한 뒤에 반영됐는가)의 근거다
 * ─────────────────────────────────────────────────────── */
export const bankSyncs = sqliteTable(
  'bank_syncs',
  {
    id: text('id').primaryKey(),
    corp: text('corp', { enum: CORP_KEYS }).notNull(),
    status: text('status', { enum: BANK_SYNC_STATUS }).notNull(),
    source: text('source', { enum: BANK_SOURCE }).notNull(),
    // 은행에서 조회한 시각. 이 시각까지의 입금을 본 것으로 친다
    fetchedAt: integer('fetched_at', { mode: 'timestamp_ms' }).notNull(),
    // 읽은 입금 행, 그중 처음 본 것, 확정한 것, 못 맞춘 것
    received: integer('received').notNull().default(0),
    newCount: integer('new_count').notNull().default(0),
    matched: integer('matched').notNull().default(0),
    unmatched: integer('unmatched').notNull().default(0),
    // 실패 사유
    reason: text('reason'),
    createdAt: createdAt(),
  },
  (t) => ({
    idxCorpStatus: index('idx_bank_sync_corp_status').on(
      t.corp,
      t.status,
      t.fetchedAt
    ),
  })
)
```

파일 끝의 타입 목록에 더한다:

```ts
export type BankSync = typeof bankSyncs.$inferSelect
export type NewBankSync = typeof bankSyncs.$inferInsert
```

- [x] **Step 4: 마이그레이션 만들고 로컬 DB에 적용**

Run: `pnpm db:generate --name bank_syncs`
Expected: `db/migrations/0003_bank_syncs.sql`이 생기고, 내용은 `CREATE TABLE bank_syncs`와 인덱스 하나뿐이다(다른 테이블을 건드리지 않는다).

Run: `pnpm db:migrate` 그리고 `pnpm tsx scripts/check-db.ts`
Expected: 테이블 목록에 `bank_syncs`가 있다.

- [x] **Step 5: 테스트 통과 확인**

Run: `pnpm vitest run tests/unit/bank-schema.test.ts tests/unit/bank-row-key.test.ts tests/unit/errors.test.ts tests/unit/corps.test.ts tests/db/schema.test.ts`
Expected: PASS

Run: `pnpm typecheck`
Expected: 오류 없음

---

### Task 2: 대조 규칙 (`lib/bank/match.ts`), 해제 판정 (`lib/bank/overdue.ts`)

DB를 모르는 순수 함수다. 설계서 7.2의 규칙 6개를 단위 테스트로 고정한다.

**Files:**
- Create: `lib/bank/match.ts`, `lib/bank/overdue.ts`, `tests/unit/bank-match.test.ts`, `tests/unit/bank-overdue.test.ts`

**Interfaces:**
- Consumes: `CorpKey`(`lib/corps.ts`), `BankMatchReason`(`lib/schemas/bank.ts`)
- Produces:
  - `lib/bank/match.ts`:
    - `interface MatchApplication { id: string; status: 'PENDING_PAYMENT' | 'CONFIRMED' | 'RELEASED'; plotNumber: number; corp: CorpKey; applicantName: string; altDepositorName: string | null; depositorName: string; amountKrw: number }`
    - `interface Deposit { corp: CorpKey; amountKrw: number; depositor: string }`
    - `type MatchResult = { status: 'MATCHED'; applicationId: string } | { status: 'WRONG_ACCOUNT'; applicationId: string } | { status: 'UNMATCHED'; reason: BankMatchReason; applicationId: string | null }`
    - `splitDepositor(raw: string): { full: string; name: string; number: number | null }`
    - `matchDeposit(deposit: Deposit, apps: readonly MatchApplication[]): MatchResult`
    - `candidatesFor(deposit: Deposit, apps: readonly MatchApplication[]): MatchApplication[]` — 어드민 화면의 추정 후보. 입금 대기, 해제, 확정 순
  - `lib/bank/overdue.ts`:
    - `type OverdueState = 'RELEASABLE' | 'WAITING_SYNC' | 'DEPOSIT_UNRESOLVED'`
    - `coveredUntilOf(lastOk: Record<CorpKey, Date | null>): Date | null`
    - `overdueStateOf(input: { paymentDueAt: Date; coveredUntil: Date | null; hasOpenDeposit: boolean }): OverdueState`

- [x] **Step 1: 실패하는 테스트 작성**

`tests/unit/bank-match.test.ts` (새 파일):

```ts
import { describe, expect, it } from 'vitest'

import {
  candidatesFor,
  matchDeposit,
  splitDepositor,
  type Deposit,
  type MatchApplication,
} from '@/lib/bank/match'

/** 입금 대기 신청. id 는 'app-<구획번호>' 다 */
function app(
  plotNumber: number,
  applicantName: string,
  over: Partial<MatchApplication> = {}
): MatchApplication {
  return {
    id: `app-${plotNumber}`,
    status: 'PENDING_PAYMENT',
    plotNumber,
    corp: 'HOJEONG',
    applicantName,
    altDepositorName: null,
    depositorName: `${applicantName.replace(/\s+/g, '')}${plotNumber}`,
    amountKrw: 100_000,
    ...over,
  }
}

/** 호정 계좌에 들어온 10만 원 */
function deposit(depositor: string, over: Partial<Deposit> = {}): Deposit {
  return { corp: 'HOJEONG', amountKrw: 100_000, depositor, ...over }
}

const matched = (applicationId: string) => ({ status: 'MATCHED', applicationId })
const wrongAccount = (applicationId: string) => ({
  status: 'WRONG_ACCOUNT',
  applicationId,
})
const unmatched = (reason: string, applicationId: string | null = null) => ({
  status: 'UNMATCHED',
  reason,
  applicationId,
})

describe('splitDepositor (규칙 1)', () => {
  it.each([
    ['홍길동27', '홍길동27', '홍길동', 27],
    ['홍 길동(27)', '홍길동27', '홍길동', 27],
    ['홍길동', '홍길동', '홍길동', null],
    [' 홍길동-027 ', '홍길동027', '홍길동', 27],
    ['홍길동（２７）', '홍길동27', '홍길동', 27],
    ['john smith 5', 'JOHNSMITH5', 'JOHNSMITH', 5],
    ['27', '27', '', 27],
    ['(주)가나다', '주가나다', '주가나다', null],
    ['***', '', '', null],
  ])('%s', (raw, full, name, number) => {
    expect(splitDepositor(raw)).toEqual({ full, name, number })
  })
})

describe('matchDeposit', () => {
  describe('규칙 2: 숫자가 있으면 그 번호 구획의 입금 대기 신청', () => {
    it('이름과 번호가 맞으면 확정', () => {
      const apps = [app(27, '홍길동'), app(28, '김영희')]
      expect(matchDeposit(deposit('홍길동27'), apps)).toEqual(matched('app-27'))
    })

    it('공백·괄호가 섞여도 같은 것으로 본다', () => {
      const apps = [app(27, '홍길동')]
      expect(matchDeposit(deposit('홍 길동(27)'), apps)).toEqual(matched('app-27'))
    })

    it('이름이 같은 사람이 둘이어도 번호로 가린다', () => {
      const apps = [app(27, '홍길동'), app(50, '홍길동')]
      expect(matchDeposit(deposit('홍길동50'), apps)).toEqual(matched('app-50'))
    })

    it('구획이 다른 법인 것이면 자동으로 확정하지 않는다', () => {
      const apps = [app(88, '홍길동', { corp: 'KJFARM' })]
      expect(matchDeposit(deposit('홍길동88'), apps)).toEqual(wrongAccount('app-88'))
    })

    it('영문 이름은 대소문자를 가리지 않는다', () => {
      const apps = [app(5, 'John Smith')]
      expect(matchDeposit(deposit('JOHN SMITH5'), apps)).toEqual(matched('app-5'))
    })
  })

  describe('규칙 3: 숫자가 없거나 번호로 못 찾으면 이름으로', () => {
    it('이름이 같은 입금 대기 신청이 1건이면 확정', () => {
      const apps = [app(27, '홍길동'), app(28, '김영희')]
      expect(matchDeposit(deposit('홍길동'), apps)).toEqual(matched('app-27'))
    })

    it('2건 이상이면 AMBIGUOUS', () => {
      const apps = [app(27, '홍길동'), app(50, '홍길동')]
      expect(matchDeposit(deposit('홍길동'), apps)).toEqual(unmatched('AMBIGUOUS'))
    })

    it('번호를 틀리게 적어도 이름이 1건이면 확정', () => {
      const apps = [app(27, '홍길동'), app(72, '김영희')]
      expect(matchDeposit(deposit('홍길동72'), apps)).toEqual(matched('app-27'))
    })

    it('이름 뒤에 다른 숫자를 붙여도 이름이 1건이면 확정', () => {
      const apps = [app(27, '홍길동')]
      expect(matchDeposit(deposit('홍길동1234'), apps)).toEqual(matched('app-27'))
    })

    it('이 계좌의 법인 것을 먼저 본다', () => {
      const apps = [app(27, '홍길동'), app(88, '홍길동', { corp: 'KJFARM' })]
      expect(matchDeposit(deposit('홍길동'), apps)).toEqual(matched('app-27'))
      expect(matchDeposit(deposit('홍길동', { corp: 'KJFARM' }), apps)).toEqual(
        matched('app-88')
      )
    })

    it('이 법인에는 없고 다른 법인에 1건이면 다른 계좌 입금', () => {
      const apps = [app(88, '홍길동', { corp: 'KJFARM' })]
      expect(matchDeposit(deposit('홍길동'), apps)).toEqual(wrongAccount('app-88'))
    })

    it('기한이 지났어도 해제 전이면 후보다 (상태만 본다)', () => {
      const apps = [app(27, '홍길동')]
      expect(matchDeposit(deposit('홍길동'), apps)).toEqual(matched('app-27'))
    })
  })

  describe('다른 이름으로 입금했어요', () => {
    it('실제 입금자명으로 찾는다', () => {
      const apps = [app(27, '홍길동', { altDepositorName: '김영희' })]
      expect(matchDeposit(deposit('김영희'), apps)).toEqual(matched('app-27'))
      expect(matchDeposit(deposit('김영희27'), apps)).toEqual(matched('app-27'))
    })

    it('신청자 이름으로도 여전히 찾는다', () => {
      const apps = [app(27, '홍길동', { altDepositorName: '김영희' })]
      expect(matchDeposit(deposit('홍길동27'), apps)).toEqual(matched('app-27'))
    })

    it('실제 입금자명에 숫자를 붙여 적어도 찾는다', () => {
      const apps = [app(27, '홍길동', { altDepositorName: '김영희 27' })]
      expect(matchDeposit(deposit('김영희'), apps)).toEqual(matched('app-27'))
      expect(matchDeposit(deposit('김영희(27)'), apps)).toEqual(matched('app-27'))
    })

    it('숫자로 끝나는 상호도 찾는다', () => {
      const apps = [app(27, '홍길동', { altDepositorName: '가나다상회1004' })]
      expect(matchDeposit(deposit('가나다상회1004'), apps)).toEqual(matched('app-27'))
    })
  })

  describe('규칙 4: 금액', () => {
    it('금액이 다르면 확정하지 않고 후보를 남긴다', () => {
      const apps = [app(27, '홍길동')]
      expect(matchDeposit(deposit('홍길동27', { amountKrw: 10_000 }), apps)).toEqual(
        unmatched('AMOUNT_MISMATCH', 'app-27')
      )
      expect(matchDeposit(deposit('홍길동', { amountKrw: 200_000 }), apps)).toEqual(
        unmatched('AMOUNT_MISMATCH', 'app-27')
      )
    })

    it('다른 계좌로 보낸 입금도 금액이 다르면 AMOUNT_MISMATCH', () => {
      const apps = [app(88, '홍길동', { corp: 'KJFARM' })]
      expect(matchDeposit(deposit('홍길동88', { amountKrw: 1 }), apps)).toEqual(
        unmatched('AMOUNT_MISMATCH', 'app-88')
      )
    })

    it('후보가 없는 입금은 금액과 상관없이 NO_CANDIDATE', () => {
      expect(
        matchDeposit(deposit('퇴비대금', { amountKrw: 35_000 }), [app(27, '홍길동')])
      ).toEqual(unmatched('NO_CANDIDATE'))
    })
  })

  describe('규칙 5: 후보가 없을 때', () => {
    it('맞는 이름이 없으면 NO_CANDIDATE', () => {
      expect(matchDeposit(deposit('박철수'), [app(27, '홍길동')])).toEqual(
        unmatched('NO_CANDIDATE')
      )
      expect(matchDeposit(deposit(''), [app(27, '홍길동')])).toEqual(
        unmatched('NO_CANDIDATE')
      )
      expect(matchDeposit(deposit('27'), [app(27, '홍길동')])).toEqual(
        unmatched('NO_CANDIDATE')
      )
    })

    it('해제된 신청과 이름이 같으면 ALREADY_RELEASED 로 그 신청을 가리킨다', () => {
      const apps = [app(27, '홍길동', { status: 'RELEASED' })]
      expect(matchDeposit(deposit('홍길동27'), apps)).toEqual(
        unmatched('ALREADY_RELEASED', 'app-27')
      )
      expect(matchDeposit(deposit('홍길동'), apps)).toEqual(
        unmatched('ALREADY_RELEASED', 'app-27')
      )
    })

    it('해제된 신청이 여러 건이면 가리키지 않는다', () => {
      const apps = [
        app(27, '홍길동', { status: 'RELEASED' }),
        app(50, '홍길동', { status: 'RELEASED' }),
      ]
      expect(matchDeposit(deposit('홍길동'), apps)).toEqual(
        unmatched('ALREADY_RELEASED', null)
      )
    })

    it('해제된 뒤 다시 신청해 입금 대기면 새 신청을 확정한다', () => {
      const apps = [
        app(27, '홍길동', { id: 'old', status: 'RELEASED' }),
        app(30, '홍길동', { id: 'new' }),
      ]
      expect(matchDeposit(deposit('홍길동30'), apps)).toEqual(matched('new'))
      expect(matchDeposit(deposit('홍길동'), apps)).toEqual(matched('new'))
    })

    it('같은 번호·같은 이름의 신청이 이미 확정이면 ALREADY_CONFIRMED (두 번 보낸 입금)', () => {
      const apps = [app(27, '홍길동', { status: 'CONFIRMED' })]
      expect(matchDeposit(deposit('홍길동27'), apps)).toEqual(
        unmatched('ALREADY_CONFIRMED', 'app-27')
      )
      expect(matchDeposit(deposit('홍길동'), apps)).toEqual(
        unmatched('ALREADY_CONFIRMED', 'app-27')
      )
    })

    it('두 번 보낸 입금이 이름이 같은 다른 사람의 신청을 확정하지 않는다', () => {
      const apps = [app(27, '홍길동', { status: 'CONFIRMED' }), app(50, '홍길동')]
      expect(matchDeposit(deposit('홍길동27'), apps)).toEqual(
        unmatched('ALREADY_CONFIRMED', 'app-27')
      )
      // 이름만 쓴 입금은 입금 대기인 쪽의 것이다
      expect(matchDeposit(deposit('홍길동'), apps)).toEqual(matched('app-50'))
    })
  })

  describe('규칙 6: 은행이 잘라 찍은 입금자명', () => {
    it("'이름+구획번호'의 앞부분과 같고 4자 이상이면 같은 것으로 본다", () => {
      const apps = [app(27, 'Alexander Smith')]
      expect(matchDeposit(deposit('ALEXANDERSM'), apps)).toEqual(matched('app-27'))
      expect(matchDeposit(deposit('ALEX'), apps)).toEqual(matched('app-27'))
    })

    it('3자 이하는 인정하지 않는다', () => {
      const apps = [app(27, 'Alexander Smith')]
      expect(matchDeposit(deposit('ALE'), apps)).toEqual(unmatched('NO_CANDIDATE'))
    })

    it('번호가 잘려도 이름으로 찾는다', () => {
      const apps = [app(102, '남궁민수'), app(10, '김영희')]
      expect(matchDeposit(deposit('남궁민수10'), apps)).toEqual(matched('app-102'))
    })

    it('정확히 같은 이름이 있으면 앞부분만 같은 것은 보지 않는다', () => {
      const apps = [app(27, '김민수진'), app(28, '김민수진솔')]
      expect(matchDeposit(deposit('김민수진'), apps)).toEqual(matched('app-27'))
    })

    it('앞부분이 같은 신청이 여러 건이면 AMBIGUOUS', () => {
      const apps = [app(27, 'Alexander Smith'), app(28, 'Alexander Smythe')]
      expect(matchDeposit(deposit('ALEXANDERSM'), apps)).toEqual(
        unmatched('AMBIGUOUS')
      )
    })
  })
})

describe('candidatesFor (어드민 화면의 추정 후보)', () => {
  const ids = (list: MatchApplication[]) => list.map((a) => a.id)

  it('이름이 같은 입금 대기 신청을 모두 보여 준다', () => {
    const apps = [app(27, '홍길동'), app(50, '홍길동'), app(28, '김영희')]
    expect(ids(candidatesFor(deposit('홍길동'), apps))).toEqual(['app-27', 'app-50'])
  })

  it('번호까지 맞는 신청이 있으면 그것만 보여 준다', () => {
    const apps = [app(27, '홍길동'), app(50, '홍길동')]
    expect(ids(candidatesFor(deposit('홍길동50', { amountKrw: 1 }), apps))).toEqual([
      'app-50',
    ])
  })

  it('입금 대기, 해제, 확정 순으로 보여 준다', () => {
    const apps = [
      app(10, '홍길동', { status: 'CONFIRMED' }),
      app(20, '홍길동', { status: 'RELEASED' }),
      app(30, '홍길동'),
    ]
    expect(ids(candidatesFor(deposit('홍길동'), apps))).toEqual([
      'app-30',
      'app-20',
      'app-10',
    ])
  })

  it('맞는 이름이 없으면 빈 목록', () => {
    expect(candidatesFor(deposit('박철수'), [app(27, '홍길동')])).toEqual([])
  })
})
```

`tests/unit/bank-overdue.test.ts` (새 파일):

```ts
import { describe, expect, it } from 'vitest'

import { coveredUntilOf, overdueStateOf } from '@/lib/bank/overdue'

const DUE = new Date('2027-02-03T23:59:59.999+09:00')
const BEFORE_DUE = new Date('2027-02-03T21:00:00+09:00')
const AFTER_DUE = new Date('2027-02-04T21:00:00+09:00')
const LATER = new Date('2027-02-05T21:00:00+09:00')

describe('coveredUntilOf', () => {
  it('두 계좌가 반영된 시각 중 이른 쪽이다', () => {
    expect(coveredUntilOf({ HOJEONG: LATER, KJFARM: AFTER_DUE })).toEqual(AFTER_DUE)
    expect(coveredUntilOf({ HOJEONG: AFTER_DUE, KJFARM: LATER })).toEqual(AFTER_DUE)
  })

  it('한 계좌라도 반영된 적이 없으면 null', () => {
    expect(coveredUntilOf({ HOJEONG: LATER, KJFARM: null })).toBeNull()
    expect(coveredUntilOf({ HOJEONG: null, KJFARM: null })).toBeNull()
  })
})

describe('overdueStateOf', () => {
  it('두 계좌가 모두 기한 뒤에 반영됐으면 해제할 수 있다', () => {
    expect(
      overdueStateOf({ paymentDueAt: DUE, coveredUntil: AFTER_DUE, hasOpenDeposit: false })
    ).toBe('RELEASABLE')
  })

  it('반영된 적이 없으면 거래내역 반영 대기', () => {
    expect(
      overdueStateOf({ paymentDueAt: DUE, coveredUntil: null, hasOpenDeposit: false })
    ).toBe('WAITING_SYNC')
  })

  it('마지막 반영이 기한 전이면 거래내역 반영 대기', () => {
    expect(
      overdueStateOf({ paymentDueAt: DUE, coveredUntil: BEFORE_DUE, hasOpenDeposit: false })
    ).toBe('WAITING_SYNC')
    expect(
      overdueStateOf({ paymentDueAt: DUE, coveredUntil: DUE, hasOpenDeposit: false })
    ).toBe('WAITING_SYNC')
  })

  it('처리 안 된 입금의 후보면 반영됐어도 해제하지 않는다', () => {
    expect(
      overdueStateOf({ paymentDueAt: DUE, coveredUntil: AFTER_DUE, hasOpenDeposit: true })
    ).toBe('DEPOSIT_UNRESOLVED')
  })
})
```

- [x] **Step 2: 테스트가 실패하는지 확인**

Run: `pnpm vitest run tests/unit/bank-match.test.ts tests/unit/bank-overdue.test.ts`
Expected: FAIL. `@/lib/bank/match`, `@/lib/bank/overdue`를 찾지 못한다.

- [x] **Step 3: 구현**

`lib/bank/match.ts` (새 파일):

```ts
/**
 * 입금 한 줄을 신청과 맞춘다. DB를 모르는 순수 함수다.
 *
 * 후보는 입금 대기 상태인 신청이다 (기한이 지났어도 해제 전이면 후보다).
 *   1. 입금자명에서 공백·괄호·기호를 지우고 이름과 끝자리 숫자로 나눈다
 *   2. 숫자가 있으면 그 번호 구획의 입금 대기 신청을 이름으로 확인한다
 *   3. 숫자가 없거나 2에서 못 찾으면 이름이 같은 입금 대기 신청이 1건일 때만 맞춘다
 *   4. 금액이 다르면 확정하지 않는다
 *   5. 후보가 없으면 해제됐거나 이미 확정된 신청과 이름이 같은지 알려 준다
 *   6. 은행이 잘라 찍은 입금자명은 '이름+구획번호'의 앞부분과 같고 4자 이상이면 인정한다
 * 구획이 다른 법인 것이면 자동으로 확정하지 않는다 (WRONG_ACCOUNT).
 *
 * 참고: docs/02-design/features/site-renewal-2027.design.md 7.2
 */
import type { CorpKey } from '@/lib/corps'
import type { BankMatchReason } from '@/lib/schemas/bank'

/** 대조에 쓰는 신청. 취소된 신청은 넣지 않는다 */
export interface MatchApplication {
  id: string
  status: 'PENDING_PAYMENT' | 'CONFIRMED' | 'RELEASED'
  plotNumber: number
  /** 구획이 속한 법인 */
  corp: CorpKey
  applicantName: string
  /** 신청자가 적은 실제 입금자명 */
  altDepositorName: string | null
  /** 안내한 입금자명 (이름 + 구획번호) */
  depositorName: string
  amountKrw: number
}

export interface Deposit {
  /** 어느 계좌에 들어왔나 */
  corp: CorpKey
  amountKrw: number
  /** 거래기록사항 원문 */
  depositor: string
}

export type MatchResult =
  | { status: 'MATCHED'; applicationId: string }
  | { status: 'WRONG_ACCOUNT'; applicationId: string }
  | { status: 'UNMATCHED'; reason: BankMatchReason; applicationId: string | null }

export interface DepositorParts {
  /** 공백·괄호·기호를 지운 전체 */
  full: string
  /** 끝자리 숫자를 뗀 이름 */
  name: string
  /** 끝자리 숫자. 없으면 null */
  number: number | null
}

/** 잘린 입금자명을 앞부분 일치로 인정하는 최소 글자 수 */
const MIN_PREFIX_LENGTH = 4

/** 한글·영문·숫자만 남기고 영문은 대문자로 맞춘다. 전각 문자는 반각으로 바꾼다 */
function clean(raw: string): string {
  return raw
    .normalize('NFKC')
    .replace(/[^가-힣a-zA-Z0-9]/g, '')
    .toUpperCase()
}

export function splitDepositor(raw: string): DepositorParts {
  const full = clean(raw)
  const match = /^(.*?)(\d+)$/.exec(full)
  if (!match) return { full, name: full, number: null }
  return { full, name: match[1], number: Number(match[2]) }
}

/** 이 신청의 입금으로 볼 이름들: 신청자 이름, 실제 입금자명(전체와 숫자를 뗀 것) */
function namesOf(app: MatchApplication): Set<string> {
  const names = new Set<string>([clean(app.applicantName)])
  if (app.altDepositorName) {
    const alt = splitDepositor(app.altDepositorName)
    names.add(alt.full)
    names.add(alt.name)
  }
  names.delete('')
  return names
}

type Hit = 'EXACT' | 'PREFIX'

function hitOf(app: MatchApplication, dep: DepositorParts): Hit | null {
  const names = namesOf(app)
  if (names.has(dep.full) || names.has(dep.name)) return 'EXACT'

  const guided = clean(app.depositorName)
  const truncated =
    dep.full.length >= MIN_PREFIX_LENGTH &&
    dep.full.length < guided.length &&
    guided.startsWith(dep.full)
  return truncated ? 'PREFIX' : null
}

/** 이름이 맞는 신청들. 정확히 같은 것이 있으면 그것만, 없으면 앞부분이 같은 것 */
function nameHits(
  apps: readonly MatchApplication[],
  dep: DepositorParts
): MatchApplication[] {
  const exact: MatchApplication[] = []
  const prefix: MatchApplication[] = []
  for (const app of apps) {
    const hit = hitOf(app, dep)
    if (hit === 'EXACT') exact.push(app)
    else if (hit === 'PREFIX') prefix.push(app)
  }
  return exact.length > 0 ? exact : prefix
}

/** 번호가 가리키는 구획의 신청 중 이름까지 맞는 것 */
function byNumber(
  apps: readonly MatchApplication[],
  dep: DepositorParts
): MatchApplication | null {
  if (dep.number === null) return null
  return (
    apps.find(
      (app) => app.plotNumber === dep.number && hitOf(app, dep) === 'EXACT'
    ) ?? null
  )
}

/** 번호까지 맞는 신청이 있으면 그것, 없으면 이름이 맞는 신청들 */
function hitsOf(
  apps: readonly MatchApplication[],
  dep: DepositorParts
): MatchApplication[] {
  const numbered = byNumber(apps, dep)
  return numbered ? [numbered] : nameHits(apps, dep)
}

function unmatched(
  reason: BankMatchReason,
  applicationId: string | null
): MatchResult {
  return { status: 'UNMATCHED', reason, applicationId }
}

const only = (list: MatchApplication[]): string | null =>
  list.length === 1 ? list[0].id : null

export function matchDeposit(
  deposit: Deposit,
  apps: readonly MatchApplication[]
): MatchResult {
  const dep = splitDepositor(deposit.depositor)
  const pending = apps.filter((app) => app.status === 'PENDING_PAYMENT')
  const confirmed = apps.filter((app) => app.status === 'CONFIRMED')
  const released = apps.filter((app) => app.status === 'RELEASED')

  // 2. 번호가 있으면 그 구획의 입금 대기 신청
  let candidate = byNumber(pending, dep)

  if (!candidate) {
    // 같은 번호·같은 이름의 신청이 이미 확정돼 있으면 한 번 더 보낸 입금이다.
    // 이름만 같은 다른 사람의 신청으로 넘기지 않는다
    const again = byNumber(confirmed, dep)
    if (again) return unmatched('ALREADY_CONFIRMED', again.id)

    // 3. 이름으로 찾는다. 이 계좌의 법인 것을 먼저 본다
    const hits = nameHits(pending, dep)
    const here = hits.filter((app) => app.corp === deposit.corp)
    const pool = here.length > 0 ? here : hits
    if (pool.length > 1) return unmatched('AMBIGUOUS', null)
    candidate = pool[0] ?? null
  }

  if (candidate) {
    // 4. 금액이 다르면 확정하지 않는다
    if (deposit.amountKrw !== candidate.amountKrw) {
      return unmatched('AMOUNT_MISMATCH', candidate.id)
    }
    if (candidate.corp !== deposit.corp) {
      return { status: 'WRONG_ACCOUNT', applicationId: candidate.id }
    }
    return { status: 'MATCHED', applicationId: candidate.id }
  }

  // 5. 후보가 없다. 해제됐거나 이미 확정된 신청이면 운영자가 알아보게 한다
  const gone = hitsOf(released, dep)
  if (gone.length > 0) return unmatched('ALREADY_RELEASED', only(gone))
  const paid = hitsOf(confirmed, dep)
  if (paid.length > 0) return unmatched('ALREADY_CONFIRMED', only(paid))
  return unmatched('NO_CANDIDATE', null)
}

/**
 * 어드민 화면에 보여 줄 추정 후보. 입금 대기, 해제, 확정 순이다.
 * 금액과 법인은 따지지 않는다 (운영자가 보고 고른다).
 */
export function candidatesFor(
  deposit: Deposit,
  apps: readonly MatchApplication[]
): MatchApplication[] {
  const dep = splitDepositor(deposit.depositor)
  const order = ['PENDING_PAYMENT', 'RELEASED', 'CONFIRMED'] as const
  return order.flatMap((status) =>
    hitsOf(
      apps.filter((app) => app.status === status),
      dep
    )
  )
}
```

`lib/bank/overdue.ts` (새 파일):

```ts
/**
 * 기한이 지난 입금 대기 신청을 해제해도 되는지 판정한다. DB를 모르는 순수 함수다.
 *
 * 두 계좌가 모두 그 신청의 기한 뒤에 성공적으로 반영됐을 때만 해제할 수 있다
 * (다른 계좌로 보낸 입금까지 본 뒤에 푼다). 처리하지 않은 입금의 후보인 신청은
 * 그 입금을 먼저 처리해야 한다.
 *
 * 참고: docs/02-design/features/site-renewal-2027.design.md 7.3
 */
import { CORP_KEYS, type CorpKey } from '@/lib/corps'

export type OverdueState =
  /** 해제할 수 있다 */
  | 'RELEASABLE'
  /** 거래내역 반영 대기 */
  | 'WAITING_SYNC'
  /** 이 신청의 것으로 보이는 입금이 처리되지 않았다 */
  | 'DEPOSIT_UNRESOLVED'

/** 두 계좌가 성공적으로 반영된 시각 중 이른 쪽. 한 계좌라도 반영된 적이 없으면 null */
export function coveredUntilOf(lastOk: Record<CorpKey, Date | null>): Date | null {
  let earliest: Date | null = null
  for (const key of CORP_KEYS) {
    const at = lastOk[key]
    if (!at) return null
    if (!earliest || at.getTime() < earliest.getTime()) earliest = at
  }
  return earliest
}

export function overdueStateOf(input: {
  paymentDueAt: Date
  coveredUntil: Date | null
  hasOpenDeposit: boolean
}): OverdueState {
  if (input.hasOpenDeposit) return 'DEPOSIT_UNRESOLVED'
  const covered =
    input.coveredUntil !== null &&
    input.coveredUntil.getTime() > input.paymentDueAt.getTime()
  return covered ? 'RELEASABLE' : 'WAITING_SYNC'
}
```

- [x] **Step 4: 테스트 통과 확인**

Run: `pnpm vitest run tests/unit/bank-match.test.ts tests/unit/bank-overdue.test.ts`
Expected: PASS

---

### Task 3: 입금 저장과 확정 (`lib/bank/ingest.ts`)

자동 조회와 파일 올리기가 함께 쓰는 길이다. 설계서 13장의 "같은 입금을 두 번 넣어도 한 번만 확정", "다른 계좌 입금은 자동 확정 안 됨"을 여기서 고정한다.

**Files:**
- Create: `lib/bank/settle.ts`, `lib/bank/ingest.ts`, `tests/helpers/bank-scenario.ts`, `tests/db/bank-ingest.test.ts`

**Interfaces:**
- Consumes: `matchDeposit`, `MatchApplication`, `Deposit`, `MatchResult`(작업 2), `writeTx`(`lib/write-tx.ts`), `readSeason`(`lib/season.ts`), `claimConflictOf`(`lib/claims.ts`), `bankSyncs`(작업 1)
- Produces:
  - `lib/bank/settle.ts`:
    - `type Actor = 'system:bank' | 'admin'`
    - `interface SettleOptions { actor: Actor; by: 'AUTO' | 'ADMIN'; bankTransactionId: string | null; now: Date }`
    - `auditRow(action: string, targetType: 'Application' | 'BankTransaction', targetId: string, actor: Actor, payload: Record<string, unknown>, now: Date)` — `audit_logs`에 넣을 한 줄
    - `loadMatchApplications(db: DbReader, seasonYear: number): Promise<MatchApplication[]>`
    - `confirmInTx(tx: AppTx, applicationId: string, options: SettleOptions): Promise<{ plotNumber: number } | null>` — 입금 대기가 아니면 `null`
    - `reviveInTx(tx: AppTx, applicationId: string, options: SettleOptions): Promise<{ plotNumber: number }>` — 오류: `NOT_FOUND`, `NOT_RELEASED`, `PLOT_NOT_AVAILABLE`, `APPLICANT_HAS_ACTIVE`
  - `lib/bank/ingest.ts`:
    - `interface IngestRow { txAt: Date; amountKrw: number; depositor: string; bankMemo: string | null; rowKey: string }`
    - `interface IngestInput { corp: CorpKey; source: BankSource; status: BankSyncStatus; fetchedAt: Date; reason?: string | null; rows: readonly IngestRow[] }`
    - `interface IngestResult { received: number; new: number; matched: number; unmatched: number; rematched: number; done: boolean }`
    - `ingestDeposits(db: AppDb, input: IngestInput, now?: Date, options?: { budgetMs?: number }): Promise<IngestResult>`
  - `tests/helpers/bank-scenario.ts`: `APPLIED_AT`, `DUE_AT`, `NIGHT_1`, `NIGHT_3`, `NIGHT_4`, `seedScenario(db): Promise<{ hojeong: number[]; kjfarm: number[] }>`, `applyAs(db, n, plotNumber, name?, at?)`, `depositRow(depositor, over?)`, `ingestAt(db, corp, rows, at?, over?)`, `syncBoth(db, at)`, `codeOf(promise)`

- [x] **Step 1: 실패하는 테스트 작성**

`tests/helpers/bank-scenario.ts` (새 파일):

```ts
/**
 * 입금 대조 테스트의 공통 준비.
 * 구획 102개와 설정을 넣고 접수를 연다. 회원 8명(user-1 ~ user-8)을 만든다.
 */
import { eq } from 'drizzle-orm'

import { plots, settings, users } from '@/db/schema'
import type { AppDb } from '@/db/types'
import {
  ingestDeposits,
  type IngestInput,
  type IngestRow,
} from '@/lib/bank/ingest'
import { claimPlot } from '@/lib/claims'
import type { CorpKey } from '@/lib/corps'
import { DomainError } from '@/lib/errors'
import { seedPlots, seedSettings } from '@/lib/plot-seed'

/** 접수 시작(2/1 오전 10시) 5분 뒤. 이때 신청하면 기한은 2/3 밤 12시다 */
export const APPLIED_AT = new Date('2027-02-01T10:05:00+09:00')
export const DUE_AT = new Date('2027-02-03T23:59:59.999+09:00')
/** 기한 전의 밤 9시 */
export const NIGHT_1 = new Date('2027-02-02T21:00:00+09:00')
/** 기한이 지난 뒤의 밤 9시 */
export const NIGHT_3 = new Date('2027-02-04T21:00:00+09:00')
export const NIGHT_4 = new Date('2027-02-05T21:00:00+09:00')

export interface Scenario {
  /** 호정 구획 번호들 (오름차순) */
  hojeong: number[]
  /** 케이제이팜 구획 번호들 (오름차순) */
  kjfarm: number[]
}

export async function seedScenario(db: AppDb): Promise<Scenario> {
  await seedPlots(db)
  await seedSettings(db)
  await db
    .update(settings)
    .set({ value: 'true' })
    .where(eq(settings.key, 'RECRUITMENT_OPEN'))
  await db.insert(users).values(
    Array.from({ length: 8 }, (_, i) => ({
      id: `user-${i + 1}`,
      provider: 'kakao' as const,
      providerAccountId: `k-${i + 1}`,
    }))
  )
  const rows = await db
    .select({ n: plots.plotNumber, corp: plots.corp })
    .from(plots)
    .orderBy(plots.plotNumber)
    .all()
  return {
    hojeong: rows.filter((r) => r.corp === 'HOJEONG').map((r) => r.n),
    kjfarm: rows.filter((r) => r.corp === 'KJFARM').map((r) => r.n),
  }
}

/** n번 회원이 구획을 신청한다. 회원마다 휴대폰 번호가 다르다 */
export function applyAs(
  db: AppDb,
  n: number,
  plotNumber: number,
  name = '홍길동',
  at: Date = APPLIED_AT
) {
  return claimPlot(
    db,
    {
      userId: `user-${n}`,
      plotNumber,
      name,
      phone: `0101000${String(n).padStart(4, '0')}`,
    },
    at
  )
}

let keySeq = 0

/** 시험용 입금 한 줄. 지문은 부를 때마다 다르다 */
export function depositRow(
  depositor: string,
  over: Partial<IngestRow> = {}
): IngestRow {
  keySeq += 1
  return {
    txAt: new Date('2027-02-02T12:00:00+09:00'),
    amountKrw: 100_000,
    depositor,
    bankMemo: '타행이체',
    rowKey: keySeq.toString(16).padStart(64, '0'),
    ...over,
  }
}

/** 자동 조회분을 넣는다. 조회한 시각과 처리한 시각이 모두 at 이다 */
export function ingestAt(
  db: AppDb,
  corp: CorpKey,
  rows: IngestRow[],
  at: Date = NIGHT_1,
  over: Partial<IngestInput> = {}
) {
  return ingestDeposits(
    db,
    { corp, source: 'AUTO_FETCH', status: 'OK', fetchedAt: at, rows, ...over },
    at
  )
}

/** 두 계좌를 모두 0건으로 반영한다 (일괄 해제의 조건을 만든다) */
export async function syncBoth(db: AppDb, at: Date): Promise<void> {
  await ingestAt(db, 'HOJEONG', [], at)
  await ingestAt(db, 'KJFARM', [], at)
}

/** 던진 오류의 코드. 성공하면 '성공' */
export async function codeOf(promise: Promise<unknown>): Promise<string> {
  try {
    await promise
  } catch (error) {
    return error instanceof DomainError ? error.code : `다른 오류: ${String(error)}`
  }
  return '성공'
}
```

`tests/db/bank-ingest.test.ts` (새 파일):

```ts
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { eq } from 'drizzle-orm'

import {
  applications,
  auditLogs,
  bankSyncs,
  bankTransactions,
  plots,
} from '@/db/schema'
import { ingestDeposits } from '@/lib/bank/ingest'
import { cancelOwnApplication, setAltDepositorName } from '@/lib/claims'
import {
  NIGHT_1,
  NIGHT_3,
  applyAs,
  depositRow,
  ingestAt,
  seedScenario,
} from '@/tests/helpers/bank-scenario'
import { createTestDb } from '@/tests/helpers/test-db'

type Ctx = Awaited<ReturnType<typeof createTestDb>>

describe('ingestDeposits', () => {
  let ctx: Ctx
  /** 호정 구획 둘, 케이제이팜 구획 하나 */
  let h: number
  let h2: number
  let k: number

  beforeEach(async () => {
    ctx = await createTestDb()
    const scenario = await seedScenario(ctx.db)
    ;[h, h2] = scenario.hojeong
    ;[k] = scenario.kjfarm
  })

  afterEach(() => ctx.close())

  const appOf = async (userId: string) => {
    const row = await ctx.db
      .select()
      .from(applications)
      .where(eq(applications.userId, userId))
      .get()
    if (!row) throw new Error(`${userId} 의 신청 없음`)
    return row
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
  const bankRows = () =>
    ctx.db.select().from(bankTransactions).orderBy(bankTransactions.txAt).all()
  const syncs = () => ctx.db.select().from(bankSyncs).all()
  const confirmLogs = () =>
    ctx.db
      .select()
      .from(auditLogs)
      .where(eq(auditLogs.action, 'CONFIRM_PAYMENT'))
      .all()

  describe('확정', () => {
    it('입금자명과 금액이 맞으면 신청과 구획이 확정된다', async () => {
      await applyAs(ctx.db, 1, h)

      const result = await ingestAt(ctx.db, 'HOJEONG', [depositRow(`홍길동${h}`)])

      expect(result).toEqual({
        received: 1,
        new: 1,
        matched: 1,
        unmatched: 0,
        rematched: 0,
        done: true,
      })
      const app = await appOf('user-1')
      expect(app.status).toBe('CONFIRMED')
      expect(app.confirmedAt).toEqual(NIGHT_1)
      const plot = await plotOf(h)
      expect(plot.status).toBe('CONFIRMED')
      expect(plot.applicationId).toBe(app.id)

      const [row] = await bankRows()
      expect(row).toMatchObject({
        corp: 'HOJEONG',
        amountKrw: 100_000,
        depositorRaw: `홍길동${h}`,
        bankMemo: '타행이체',
        matchStatus: 'MATCHED',
        matchReason: null,
        applicationId: app.id,
        matchedBy: 'AUTO',
        source: 'AUTO_FETCH',
      })
    })

    it('변경 기록에 system:bank 로 남기고 이름은 적지 않는다', async () => {
      await applyAs(ctx.db, 1, h)
      await ingestAt(ctx.db, 'HOJEONG', [depositRow(`홍길동${h}`)])

      const app = await appOf('user-1')
      const [row] = await bankRows()
      const [log] = await confirmLogs()
      expect(log).toMatchObject({
        targetType: 'Application',
        targetId: app.id,
        actor: 'system:bank',
      })
      expect(JSON.parse(log.payload ?? '{}')).toEqual({
        plotNumber: h,
        bankTransactionId: row.id,
        by: 'AUTO',
      })
      expect(log.payload).not.toContain('홍길동')
    })

    it('기한이 지났어도 해제 전이면 확정한다', async () => {
      await applyAs(ctx.db, 1, h)

      await ingestAt(ctx.db, 'HOJEONG', [depositRow('홍길동')], NIGHT_3)

      expect((await appOf('user-1')).status).toBe('CONFIRMED')
    })

    it('다른 이름으로 입금했어요에 적은 이름으로 확정한다', async () => {
      await applyAs(ctx.db, 1, h)
      await setAltDepositorName(ctx.db, 'user-1', '김영희', NIGHT_1)

      const result = await ingestAt(ctx.db, 'HOJEONG', [depositRow('김영희')])

      expect(result.matched).toBe(1)
      expect((await appOf('user-1')).status).toBe('CONFIRMED')
    })
  })

  describe('같은 입금은 한 번만', () => {
    it('같은 입금을 두 번 넣어도 한 번만 확정한다', async () => {
      await applyAs(ctx.db, 1, h)
      const row = depositRow(`홍길동${h}`)

      await ingestAt(ctx.db, 'HOJEONG', [row])
      const again = await ingestAt(ctx.db, 'HOJEONG', [row], NIGHT_3)

      expect(again).toEqual({
        received: 1,
        new: 0,
        matched: 0,
        unmatched: 0,
        rematched: 0,
        done: true,
      })
      expect(await bankRows()).toHaveLength(1)
      expect(await confirmLogs()).toHaveLength(1)
      expect((await appOf('user-1')).confirmedAt).toEqual(NIGHT_1)
    })

    it('한 번에 같은 줄이 두 번 들어 있어도 한 번만 넣는다', async () => {
      const row = depositRow('퇴비대금')

      const result = await ingestAt(ctx.db, 'HOJEONG', [row, { ...row }])

      expect(result.received).toBe(2)
      expect(result.new).toBe(1)
      expect(await bankRows()).toHaveLength(1)
    })

    it('자동 조회로 본 입금이 파일 올리기로 또 들어와도 한 번만 처리한다', async () => {
      await applyAs(ctx.db, 1, h)
      const row = depositRow(`홍길동${h}`)
      await ingestAt(ctx.db, 'HOJEONG', [row])

      const again = await ingestAt(ctx.db, 'HOJEONG', [row], NIGHT_3, {
        source: 'FILE_UPLOAD',
      })

      expect(again.new).toBe(0)
      const rows = await bankRows()
      expect(rows).toHaveLength(1)
      expect(rows[0].source).toBe('AUTO_FETCH')
    })

    it('한 사람이 두 번 보낸 입금은 한 번만 확정하고 나머지는 미매칭으로 남긴다', async () => {
      await applyAs(ctx.db, 1, h)

      const result = await ingestAt(ctx.db, 'HOJEONG', [
        depositRow(`홍길동${h}`, { txAt: new Date('2027-02-02T10:00:00+09:00') }),
        depositRow(`홍길동${h}`, { txAt: new Date('2027-02-02T10:00:30+09:00') }),
      ])

      expect(result).toMatchObject({ new: 2, matched: 1, unmatched: 1 })
      const app = await appOf('user-1')
      const [first, second] = await bankRows()
      expect(first.matchStatus).toBe('MATCHED')
      expect(second).toMatchObject({
        matchStatus: 'UNMATCHED',
        matchReason: 'ALREADY_CONFIRMED',
        applicationId: app.id,
        matchedBy: null,
      })
      expect(await confirmLogs()).toHaveLength(1)
    })

    it('오래된 입금부터 처리한다', async () => {
      await applyAs(ctx.db, 1, h)

      await ingestAt(ctx.db, 'HOJEONG', [
        depositRow('홍길동', { txAt: new Date('2027-02-02T15:00:00+09:00') }),
        depositRow('홍길동', { txAt: new Date('2027-02-02T09:00:00+09:00') }),
      ])

      const [early, late] = await bankRows()
      expect(early.matchStatus).toBe('MATCHED')
      expect(late.matchReason).toBe('ALREADY_CONFIRMED')
    })
  })

  describe('확정하지 않는 입금', () => {
    it('다른 계좌로 들어온 입금은 자동으로 확정하지 않는다', async () => {
      await applyAs(ctx.db, 1, k)

      const result = await ingestAt(ctx.db, 'HOJEONG', [depositRow(`홍길동${k}`)])

      expect(result).toMatchObject({ new: 1, matched: 0, unmatched: 1 })
      const app = await appOf('user-1')
      expect(app.status).toBe('PENDING_PAYMENT')
      expect((await plotOf(k)).status).toBe('HELD')
      const [row] = await bankRows()
      expect(row).toMatchObject({
        matchStatus: 'WRONG_ACCOUNT',
        matchReason: null,
        applicationId: app.id,
        matchedBy: null,
      })
      expect(await confirmLogs()).toHaveLength(0)
    })

    it('금액이 다르면 확정하지 않고 후보를 남긴다', async () => {
      await applyAs(ctx.db, 1, h)

      await ingestAt(ctx.db, 'HOJEONG', [
        depositRow(`홍길동${h}`, { amountKrw: 10_000 }),
      ])

      const app = await appOf('user-1')
      expect(app.status).toBe('PENDING_PAYMENT')
      const [row] = await bankRows()
      expect(row).toMatchObject({
        matchStatus: 'UNMATCHED',
        matchReason: 'AMOUNT_MISMATCH',
        applicationId: app.id,
      })
    })

    it('맞는 신청이 없는 입금은 미매칭으로 저장한다', async () => {
      await applyAs(ctx.db, 1, h)

      await ingestAt(ctx.db, 'HOJEONG', [
        depositRow('퇴비대금', { amountKrw: 35_000, bankMemo: null }),
      ])

      const [row] = await bankRows()
      expect(row).toMatchObject({
        matchStatus: 'UNMATCHED',
        matchReason: 'NO_CANDIDATE',
        applicationId: null,
        bankMemo: null,
      })
      expect((await appOf('user-1')).status).toBe('PENDING_PAYMENT')
    })

    it('이름이 같은 신청이 둘이면 확정하지 않는다', async () => {
      await applyAs(ctx.db, 1, h)
      await applyAs(ctx.db, 2, h2)

      await ingestAt(ctx.db, 'HOJEONG', [depositRow('홍길동')])

      const [row] = await bankRows()
      expect(row).toMatchObject({ matchStatus: 'UNMATCHED', matchReason: 'AMBIGUOUS' })
      expect((await appOf('user-1')).status).toBe('PENDING_PAYMENT')
      expect((await appOf('user-2')).status).toBe('PENDING_PAYMENT')
    })
  })

  describe('다시 대조', () => {
    it('입금이 먼저 들어오고 실제 입금자명을 나중에 적으면 다음 반영 때 확정된다', async () => {
      await applyAs(ctx.db, 1, h)
      await ingestAt(ctx.db, 'HOJEONG', [depositRow('김영희')])
      expect((await bankRows())[0].matchReason).toBe('NO_CANDIDATE')

      await setAltDepositorName(ctx.db, 'user-1', '김영희', NIGHT_1)
      const result = await ingestAt(ctx.db, 'HOJEONG', [], NIGHT_3)

      expect(result).toEqual({
        received: 0,
        new: 0,
        matched: 0,
        unmatched: 0,
        rematched: 1,
        done: true,
      })
      const app = await appOf('user-1')
      expect(app.status).toBe('CONFIRMED')
      expect(app.confirmedAt).toEqual(NIGHT_3)
      expect((await bankRows())[0]).toMatchObject({
        matchStatus: 'MATCHED',
        matchReason: null,
        applicationId: app.id,
        matchedBy: 'AUTO',
      })
    })

    it('다른 계좌의 반영 때도 다시 대조한다', async () => {
      await applyAs(ctx.db, 1, h)
      await ingestAt(ctx.db, 'HOJEONG', [depositRow('김영희')])
      await setAltDepositorName(ctx.db, 'user-1', '김영희', NIGHT_1)

      const result = await ingestAt(ctx.db, 'KJFARM', [], NIGHT_3)

      expect(result.rematched).toBe(1)
      expect((await appOf('user-1')).status).toBe('CONFIRMED')
    })

    it('이름이 같던 신청 하나가 취소되면 남은 신청으로 확정된다', async () => {
      await applyAs(ctx.db, 1, h)
      await applyAs(ctx.db, 2, h2)
      await ingestAt(ctx.db, 'HOJEONG', [depositRow('홍길동')])

      await cancelOwnApplication(ctx.db, 'user-2', NIGHT_1)
      const result = await ingestAt(ctx.db, 'HOJEONG', [], NIGHT_3)

      expect(result.rematched).toBe(1)
      expect((await appOf('user-1')).status).toBe('CONFIRMED')
    })

    it('여전히 못 맞추면 그대로 둔다', async () => {
      await ingestAt(ctx.db, 'HOJEONG', [depositRow('박철수')])

      const result = await ingestAt(ctx.db, 'HOJEONG', [], NIGHT_3)

      expect(result.rematched).toBe(0)
      expect((await bankRows())[0]).toMatchObject({
        matchStatus: 'UNMATCHED',
        matchReason: 'NO_CANDIDATE',
      })
    })
  })

  describe('반영 기록', () => {
    it('0건이어도 성공 기록을 남긴다', async () => {
      await ingestAt(ctx.db, 'KJFARM', [])

      const [sync] = await syncs()
      expect(sync).toMatchObject({
        corp: 'KJFARM',
        status: 'OK',
        source: 'AUTO_FETCH',
        received: 0,
        newCount: 0,
        matched: 0,
        unmatched: 0,
        reason: null,
      })
      expect(sync.fetchedAt).toEqual(NIGHT_1)
    })

    it('건수를 함께 남긴다', async () => {
      await applyAs(ctx.db, 1, h)

      await ingestAt(ctx.db, 'HOJEONG', [
        depositRow(`홍길동${h}`),
        depositRow('퇴비대금'),
      ])

      expect((await syncs())[0]).toMatchObject({
        received: 2,
        newCount: 2,
        matched: 1,
        unmatched: 1,
      })
    })

    it('실패 보고는 사유와 함께 남기고 입금은 넣지 않는다', async () => {
      const result = await ingestAt(
        ctx.db,
        'HOJEONG',
        [depositRow('홍길동')],
        NIGHT_1,
        { status: 'FAILED', reason: '조회 결과 표를 찾지 못함' }
      )

      expect(result).toEqual({
        received: 0,
        new: 0,
        matched: 0,
        unmatched: 0,
        rematched: 0,
        done: true,
      })
      expect(await bankRows()).toHaveLength(0)
      expect((await syncs())[0]).toMatchObject({
        corp: 'HOJEONG',
        status: 'FAILED',
        reason: '조회 결과 표를 찾지 못함',
      })
    })

    it('조회 시각이 서버 시각보다 앞서 있으면 서버 시각으로 적는다', async () => {
      await ingestDeposits(
        ctx.db,
        {
          corp: 'HOJEONG',
          source: 'AUTO_FETCH',
          status: 'OK',
          fetchedAt: NIGHT_3,
          rows: [],
        },
        NIGHT_1
      )

      expect((await syncs())[0].fetchedAt).toEqual(NIGHT_1)
    })
  })

  describe('시간이 모자랄 때', () => {
    it('처리한 데까지만 하고 done: false 를 준다. 다시 보내면 이어서 한다', async () => {
      await applyAs(ctx.db, 1, h, '홍길동')
      await applyAs(ctx.db, 2, h2, '김영희')
      await applyAs(ctx.db, 3, k, '박철수')
      const rows = [
        depositRow(`홍길동${h}`),
        depositRow(`김영희${h2}`),
        depositRow('퇴비대금'),
      ]
      const send = () =>
        ingestDeposits(
          ctx.db,
          {
            corp: 'HOJEONG',
            source: 'AUTO_FETCH',
            status: 'OK',
            fetchedAt: NIGHT_1,
            rows,
          },
          NIGHT_1,
          { budgetMs: 0 }
        )

      // 시간이 없어도 한 건은 처리한다
      expect(await send()).toMatchObject({ new: 1, done: false })
      expect(await syncs()).toHaveLength(0)

      expect(await send()).toMatchObject({ new: 1, done: false })
      expect(await send()).toMatchObject({ received: 3, new: 1, done: true })

      expect(await bankRows()).toHaveLength(3)
      expect((await appOf('user-1')).status).toBe('CONFIRMED')
      expect((await appOf('user-2')).status).toBe('CONFIRMED')
      // 반영 기록은 다 끝났을 때 한 번만 남는다
      expect(await syncs()).toHaveLength(1)
    })
  })
})
```

- [x] **Step 2: 테스트가 실패하는지 확인**

Run: `pnpm vitest run tests/db/bank-ingest.test.ts`
Expected: FAIL. `@/lib/bank/ingest`를 찾지 못한다.

- [x] **Step 3: 구현**

`lib/bank/settle.ts` (새 파일):

```ts
/**
 * 입금 대조가 트랜잭션 안에서 쓰는 조각들. 구획과 신청은 항상 함께 바뀐다.
 *
 *   입금대조 구획 HELD → CONFIRMED        신청 PENDING_PAYMENT → CONFIRMED
 *   되살리기 구획 AVAILABLE → CONFIRMED   신청 RELEASED → CONFIRMED
 *
 * 참고: docs/02-design/features/site-renewal-2027.design.md 4.2
 */
import { createId } from '@paralleldrive/cuid2'
import { and, eq, ne } from 'drizzle-orm'

import { applications, auditLogs, plots } from '@/db/schema'
import type { AppTx, DbReader } from '@/db/types'
import type { MatchApplication } from '@/lib/bank/match'
import { claimConflictOf } from '@/lib/claims'
import { DomainError } from '@/lib/errors'

/** 누가 했는지. audit_logs.actor 에 적는다 */
export type Actor = 'system:bank' | 'admin'

export interface SettleOptions {
  actor: Actor
  /** 대조가 맞췄는지(AUTO) 운영자가 했는지(ADMIN) */
  by: 'AUTO' | 'ADMIN'
  /** 근거가 된 입금 행. 입금 없이 되살릴 때는 null */
  bankTransactionId: string | null
  now: Date
}

/** audit_logs 에 넣을 한 줄. payload 에 이름·입금자명을 넣지 않는다 */
export function auditRow(
  action: string,
  targetType: 'Application' | 'BankTransaction',
  targetId: string,
  actor: Actor,
  payload: Record<string, unknown>,
  now: Date
) {
  return {
    id: createId(),
    action,
    targetType,
    targetId,
    payload: JSON.stringify(payload),
    actor,
    createdAt: now,
  }
}

/** 대조에 쓰는 신청 목록: 이번 시즌의 입금 대기·확정·해제. 구획 번호 순이다 */
export async function loadMatchApplications(
  db: DbReader,
  seasonYear: number
): Promise<MatchApplication[]> {
  const rows = await db
    .select({
      id: applications.id,
      status: applications.status,
      plotNumber: applications.plotNumber,
      corp: plots.corp,
      applicantName: applications.applicantName,
      altDepositorName: applications.altDepositorName,
      depositorName: applications.depositorName,
      amountKrw: applications.amountKrw,
    })
    .from(applications)
    .innerJoin(plots, eq(plots.id, applications.plotId))
    .where(
      and(
        eq(applications.seasonYear, seasonYear),
        ne(applications.status, 'CANCELLED')
      )
    )
    .orderBy(applications.plotNumber, applications.createdAt)
    .all()
  return rows.flatMap((row) =>
    row.status === 'CANCELLED' ? [] : [{ ...row, status: row.status }]
  )
}

/**
 * 입금 대기 → 확정. 구획도 HELD → CONFIRMED 로 바뀐다.
 * 입금 대기가 아니면 아무것도 바꾸지 않고 null 을 돌려준다.
 */
export async function confirmInTx(
  tx: AppTx,
  applicationId: string,
  options: SettleOptions
): Promise<{ plotNumber: number } | null> {
  const confirmed = await tx
    .update(applications)
    .set({ status: 'CONFIRMED', confirmedAt: options.now })
    .where(
      and(
        eq(applications.id, applicationId),
        eq(applications.status, 'PENDING_PAYMENT')
      )
    )
    .returning({
      plotId: applications.plotId,
      plotNumber: applications.plotNumber,
    })
  if (confirmed.length === 0) return null
  const [{ plotId, plotNumber }] = confirmed

  const plot = await tx
    .update(plots)
    .set({ status: 'CONFIRMED', updatedAt: options.now })
    .where(
      and(
        eq(plots.id, plotId),
        eq(plots.status, 'HELD'),
        eq(plots.applicationId, applicationId)
      )
    )
    .returning({ id: plots.id })
  // 입금 대기 신청은 반드시 구획을 잡고 있다. 아니면 되돌리고 멈춘다
  if (plot.length === 0) {
    throw new Error(`구획 ${plotNumber} 이 신청 ${applicationId} 의 것이 아니다`)
  }

  await tx.insert(auditLogs).values(
    auditRow(
      'CONFIRM_PAYMENT',
      'Application',
      applicationId,
      options.actor,
      {
        plotNumber,
        bankTransactionId: options.bankTransactionId,
        by: options.by,
      },
      options.now
    )
  )
  return { plotNumber }
}

/**
 * 해제 → 확정 (되살리기). 해제 뒤 늦게 입금했고 자리가 아직 비어 있을 때 쓴다.
 * 되살리면 놓친 횟수에서 빠진다 (횟수는 상태로 센다).
 *
 * 오류: NOT_FOUND, NOT_RELEASED, PLOT_NOT_AVAILABLE, APPLICANT_HAS_ACTIVE
 */
export async function reviveInTx(
  tx: AppTx,
  applicationId: string,
  options: SettleOptions
): Promise<{ plotNumber: number }> {
  const app = await tx
    .select({
      status: applications.status,
      plotId: applications.plotId,
      plotNumber: applications.plotNumber,
    })
    .from(applications)
    .where(eq(applications.id, applicationId))
    .get()
  if (!app) throw new DomainError('NOT_FOUND', '없는 신청입니다.')
  if (app.status !== 'RELEASED') throw new DomainError('NOT_RELEASED')

  const taken = await tx
    .update(plots)
    .set({ status: 'CONFIRMED', applicationId, updatedAt: options.now })
    .where(and(eq(plots.id, app.plotId), eq(plots.status, 'AVAILABLE')))
    .returning({ id: plots.id })
  if (taken.length === 0) throw new DomainError('PLOT_NOT_AVAILABLE')

  try {
    await tx
      .update(applications)
      .set({ status: 'CONFIRMED', confirmedAt: options.now })
      .where(
        and(eq(applications.id, applicationId), eq(applications.status, 'RELEASED'))
      )
  } catch (error) {
    // 그새 다른 구획을 신청했으면 회원당·번호당 1건 제약에 걸린다.
    // 여기서 던지면 트랜잭션이 되돌려져 위에서 잡은 구획도 풀린다
    throw claimConflictOf(error) ? new DomainError('APPLICANT_HAS_ACTIVE') : error
  }

  await tx.insert(auditLogs).values(
    auditRow(
      'REVIVE_APPLICATION',
      'Application',
      applicationId,
      options.actor,
      {
        plotNumber: app.plotNumber,
        bankTransactionId: options.bankTransactionId,
      },
      options.now
    )
  )
  return { plotNumber: app.plotNumber }
}
```

`lib/bank/ingest.ts` (새 파일):

```ts
/**
 * 입금 내역을 받아 저장하고 신청을 확정한다.
 * 자동 조회(POST /api/bank/ingest)와 파일 올리기가 모두 ingestDeposits() 로 들어온다.
 *
 * - 같은 입금은 지문(row_key)이 같아 한 번만 처리한다
 * - 입금 한 건이 트랜잭션 하나다: 신청 → CONFIRMED, 구획 → CONFIRMED, 입금 행 저장
 * - 새 입금을 다 넣은 뒤, 앞서 못 맞춘 입금을 지금의 신청 목록으로 다시 본다
 *   ("다른 이름으로 입금했어요"를 입금 뒤에 적은 경우)
 * - 다 끝나면 반영 기록(bank_syncs)을 남긴다. 이 기록이 "오늘 반영됨"의 근거다
 * - 시간이 모자라면 처리한 데까지만 하고 done: false 를 돌려준다.
 *   같은 내용을 다시 보내면 이어서 한다
 *
 * 참고: docs/02-design/features/site-renewal-2027.design.md 3.4, 7.1, 7.2
 */
import { createId } from '@paralleldrive/cuid2'
import { eq, inArray } from 'drizzle-orm'

import { bankSyncs, bankTransactions } from '@/db/schema'
import type { AppDb, AppTx, DbReader } from '@/db/types'
import { matchDeposit, type Deposit, type MatchResult } from '@/lib/bank/match'
import { confirmInTx, loadMatchApplications } from '@/lib/bank/settle'
import type { CorpKey } from '@/lib/corps'
import type {
  BankMatchReason,
  BankSource,
  BankSyncStatus,
} from '@/lib/schemas/bank'
import { readSeason } from '@/lib/season'
import { writeTx } from '@/lib/write-tx'

export interface IngestRow {
  txAt: Date
  amountKrw: number
  /** 거래기록사항 원문 */
  depositor: string
  /** 거래내용 (은행명 등) */
  bankMemo: string | null
  /** 지문. lib/bank/row-key.ts */
  rowKey: string
}

export interface IngestInput {
  /** 어느 계좌의 내역인가 */
  corp: CorpKey
  source: BankSource
  /** 조회가 실패했으면 FAILED 와 사유만 온다 */
  status: BankSyncStatus
  /** 은행에서 조회한 시각 */
  fetchedAt: Date
  reason?: string | null
  rows: readonly IngestRow[]
}

export interface IngestResult {
  /** 받은 입금 행 */
  received: number
  /** 그중 이번에 처음 넣은 것 */
  new: number
  /** 처음 넣은 것 중 확정한 것 */
  matched: number
  /** 처음 넣은 것 중 못 맞춘 것 (다른 계좌 입금 포함) */
  unmatched: number
  /** 앞서 못 맞춘 입금 중 이번에 확정한 것 */
  rematched: number
  /** 다 처리했는가. false 면 같은 내용을 다시 보낸다 */
  done: boolean
}

export interface IngestOptions {
  /** 새 입금을 처리하는 데 쓰는 시간(ms). 넘으면 멈추고 done: false 를 준다 */
  budgetMs?: number
}

/** 서버 함수의 시간 제한 안에 응답하기 위한 기본값 */
const DEFAULT_BUDGET_MS = 6_000

const OPEN_STATUSES = ['UNMATCHED', 'WRONG_ACCOUNT'] as const

interface MatchColumns {
  matchStatus: MatchResult['status']
  matchReason: BankMatchReason | null
  applicationId: string | null
  matchedBy: 'AUTO' | null
}

/** 대조 결과를 입금 행의 열로 옮긴다 */
function columnsOf(result: MatchResult): MatchColumns {
  if (result.status === 'UNMATCHED') {
    return {
      matchStatus: 'UNMATCHED',
      matchReason: result.reason,
      applicationId: result.applicationId,
      matchedBy: null,
    }
  }
  return {
    matchStatus: result.status,
    matchReason: null,
    applicationId: result.applicationId,
    matchedBy: result.status === 'MATCHED' ? 'AUTO' : null,
  }
}

/** 지금의 신청 목록으로 대조하고, 맞으면 그 자리에서 확정한다 */
async function settle(
  tx: AppTx,
  bankTransactionId: string,
  deposit: Deposit,
  seasonYear: number,
  now: Date
): Promise<MatchResult> {
  const apps = await loadMatchApplications(tx, seasonYear)
  const result = matchDeposit(deposit, apps)
  if (result.status !== 'MATCHED') return result

  const confirmed = await confirmInTx(tx, result.applicationId, {
    actor: 'system:bank',
    by: 'AUTO',
    bankTransactionId,
    now,
  })
  // 같은 트랜잭션에서 방금 읽은 신청이라 바뀌었을 리 없다.
  // 그래도 확정이 안 됐으면 맞춘 것으로 적지 않는다
  return confirmed
    ? result
    : { status: 'UNMATCHED', reason: 'NO_CANDIDATE', applicationId: null }
}

/** 아직 넣지 않은 행만 남긴다. 오래된 입금이 앞에 온다 */
async function unseenRows(
  db: DbReader,
  rows: readonly IngestRow[]
): Promise<IngestRow[]> {
  const byKey = new Map<string, IngestRow>()
  for (const row of rows) {
    if (!byKey.has(row.rowKey)) byKey.set(row.rowKey, row)
  }
  if (byKey.size === 0) return []

  const seen = await db
    .select({ rowKey: bankTransactions.rowKey })
    .from(bankTransactions)
    .where(inArray(bankTransactions.rowKey, [...byKey.keys()]))
    .all()
  for (const { rowKey } of seen) byKey.delete(rowKey)

  return [...byKey.values()].sort((a, b) => a.txAt.getTime() - b.txAt.getTime())
}

/** 입금 한 줄을 넣는다. 그새 다른 요청이 넣었으면 DUPLICATE */
function ingestRow(
  db: AppDb,
  input: IngestInput,
  row: IngestRow,
  seasonYear: number,
  now: Date
): Promise<'DUPLICATE' | MatchResult['status']> {
  return writeTx(db, async (tx) => {
    const seen = await tx
      .select({ id: bankTransactions.id })
      .from(bankTransactions)
      .where(eq(bankTransactions.rowKey, row.rowKey))
      .get()
    if (seen) return 'DUPLICATE'

    const id = createId()
    const result = await settle(
      tx,
      id,
      { corp: input.corp, amountKrw: row.amountKrw, depositor: row.depositor },
      seasonYear,
      now
    )
    await tx.insert(bankTransactions).values({
      id,
      corp: input.corp,
      txAt: row.txAt,
      amountKrw: row.amountKrw,
      depositorRaw: row.depositor,
      bankMemo: row.bankMemo,
      rowKey: row.rowKey,
      ...columnsOf(result),
      source: input.source,
      createdAt: now,
    })
    return result.status
  })
}

/** 못 맞춘 입금을 지금의 신청 목록으로 다시 본다. 새로 확정한 건수를 돌려준다 */
async function rematchOpen(
  db: AppDb,
  seasonYear: number,
  now: Date
): Promise<number> {
  const open = await db
    .select({ id: bankTransactions.id })
    .from(bankTransactions)
    .where(inArray(bankTransactions.matchStatus, OPEN_STATUSES))
    .orderBy(bankTransactions.txAt)
    .all()

  let confirmed = 0
  for (const { id } of open) {
    const status = await writeTx(db, async (tx) => {
      const row = await tx
        .select()
        .from(bankTransactions)
        .where(eq(bankTransactions.id, id))
        .get()
      // 그새 운영자가 처리했으면 건드리지 않는다
      if (!row) return null
      if (row.matchStatus !== 'UNMATCHED' && row.matchStatus !== 'WRONG_ACCOUNT') {
        return null
      }

      const result = await settle(
        tx,
        id,
        { corp: row.corp, amountKrw: row.amountKrw, depositor: row.depositorRaw },
        seasonYear,
        now
      )
      await tx
        .update(bankTransactions)
        .set(columnsOf(result))
        .where(eq(bankTransactions.id, id))
      return result.status
    })
    if (status === 'MATCHED') confirmed += 1
  }
  return confirmed
}

async function recordSync(
  db: AppDb,
  values: typeof bankSyncs.$inferInsert
): Promise<void> {
  await writeTx(db, async (tx) => {
    await tx.insert(bankSyncs).values(values)
  })
}

export async function ingestDeposits(
  db: AppDb,
  input: IngestInput,
  now: Date = new Date(),
  options: IngestOptions = {}
): Promise<IngestResult> {
  const startedAt = Date.now()
  const budgetMs = options.budgetMs ?? DEFAULT_BUDGET_MS
  // 운영자 PC의 시계가 앞서 있어도 "여기까지 봤다"가 지금을 넘지 않게 한다
  const fetchedAt = new Date(Math.min(input.fetchedAt.getTime(), now.getTime()))
  const sync = {
    id: createId(),
    corp: input.corp,
    source: input.source,
    fetchedAt,
    createdAt: now,
  }

  if (input.status === 'FAILED') {
    await recordSync(db, {
      ...sync,
      status: 'FAILED',
      reason: input.reason?.trim().slice(0, 200) || null,
    })
    return {
      received: 0,
      new: 0,
      matched: 0,
      unmatched: 0,
      rematched: 0,
      done: true,
    }
  }

  const { seasonYear } = await readSeason(db, now)
  const fresh = await unseenRows(db, input.rows)

  let created = 0
  let matched = 0
  let done = true
  for (const [index, row] of fresh.entries()) {
    // 적어도 한 건은 처리한다. 다시 보내면 반드시 앞으로 나아간다
    if (index > 0 && Date.now() - startedAt >= budgetMs) {
      done = false
      break
    }
    const outcome = await ingestRow(db, input, row, seasonYear, now)
    if (outcome === 'DUPLICATE') continue
    created += 1
    if (outcome === 'MATCHED') matched += 1
  }

  const result: IngestResult = {
    received: input.rows.length,
    new: created,
    matched,
    unmatched: created - matched,
    rematched: 0,
    done,
  }
  if (!done) return result

  result.rematched = await rematchOpen(db, seasonYear, now)
  await recordSync(db, {
    ...sync,
    status: 'OK',
    received: result.received,
    newCount: result.new,
    matched: result.matched,
    unmatched: result.unmatched,
  })
  return result
}
```

- [x] **Step 4: 테스트 통과 확인**

Run: `pnpm vitest run tests/db/bank-ingest.test.ts`
Expected: PASS

Run: `pnpm typecheck`
Expected: 오류 없음

---

### Task 4: 신청 연결, 무관한 입금, 일괄 해제, 되살리기 (`lib/bank/reconcile.ts`)

운영자가 어드민 화면에서 하는 일이다. 설계서 13장의 "반영 전에는 해제 안 됨", "되살리기"를 여기서 고정한다.

**Files:**
- Create: `lib/bank/reconcile.ts`, `tests/db/bank-reconcile.test.ts`

**Interfaces:**
- Consumes: `confirmInTx`, `reviveInTx`, `loadMatchApplications`, `auditRow`(작업 3), `candidatesFor`(작업 2), `coveredUntilOf`, `overdueStateOf`(작업 2)
- Produces (`lib/bank/reconcile.ts`):
  - `lastOkFetchedAt(db: DbReader): Promise<Record<CorpKey, Date | null>>` — 계좌별 마지막 성공 반영의 조회 시각
  - `listOpenDeposits(db: DbReader): Promise<BankTransaction[]>` — 미매칭과 다른 계좌 입금, 오래된 것부터
  - `heldByOpenDeposits(open: readonly BankTransaction[], apps: readonly MatchApplication[]): Set<string>` — 처리 안 된 입금의 추정 후보인 입금 대기 신청 ID
  - `linkTransaction(db: AppDb, input: { transactionId: string; applicationId: string }, now?: Date): Promise<{ plotNumber: number; revived: boolean }>` — 오류: `NOT_FOUND`, `TX_ALREADY_HANDLED`, `NOT_LINKABLE`, `PLOT_NOT_AVAILABLE`, `APPLICANT_HAS_ACTIVE`
  - `ignoreTransaction(db: AppDb, transactionId: string, now?: Date): Promise<void>` — 오류: `NOT_FOUND`, `TX_ALREADY_HANDLED`
  - `releaseOverdue(db: AppDb, applicationIds: readonly string[], now?: Date): Promise<{ released: number[]; skipped: number }>` — `released`는 풀린 구획 번호
  - `reviveApplication(db: AppDb, applicationId: string, now?: Date): Promise<{ plotNumber: number }>` — 오류: `NOT_FOUND`, `NOT_RELEASED`, `PLOT_NOT_AVAILABLE`, `APPLICANT_HAS_ACTIVE`

- [x] **Step 1: 실패하는 테스트 작성**

`tests/db/bank-reconcile.test.ts` (새 파일):

```ts
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { eq } from 'drizzle-orm'

import { applications, auditLogs, bankTransactions, plots } from '@/db/schema'
import {
  ignoreTransaction,
  linkTransaction,
  releaseOverdue,
  reviveApplication,
} from '@/lib/bank/reconcile'
import { countMissedClaims } from '@/lib/claims'
import {
  NIGHT_1,
  NIGHT_3,
  NIGHT_4,
  applyAs,
  codeOf,
  depositRow,
  ingestAt,
  seedScenario,
  syncBoth,
} from '@/tests/helpers/bank-scenario'
import { createTestDb } from '@/tests/helpers/test-db'

type Ctx = Awaited<ReturnType<typeof createTestDb>>

describe('운영자의 입금 대조 처리', () => {
  let ctx: Ctx
  /** 호정 구획 둘, 케이제이팜 구획 하나 */
  let h: number
  let h2: number
  let k: number

  beforeEach(async () => {
    ctx = await createTestDb()
    const scenario = await seedScenario(ctx.db)
    ;[h, h2] = scenario.hojeong
    ;[k] = scenario.kjfarm
  })

  afterEach(() => ctx.close())

  const appById = async (id: string) => {
    const row = await ctx.db
      .select()
      .from(applications)
      .where(eq(applications.id, id))
      .get()
    if (!row) throw new Error(`신청 ${id} 없음`)
    return row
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
  const bankRows = () =>
    ctx.db.select().from(bankTransactions).orderBy(bankTransactions.createdAt).all()
  const logsOf = (action: string) =>
    ctx.db.select().from(auditLogs).where(eq(auditLogs.action, action)).all()

  /** n번 회원이 신청한 뒤 기한을 넘겨 해제된다 */
  async function applyAndRelease(n: number, plotNumber: number): Promise<string> {
    const { applicationId } = await applyAs(ctx.db, n, plotNumber)
    await syncBoth(ctx.db, NIGHT_3)
    await releaseOverdue(ctx.db, [applicationId], NIGHT_4)
    return applicationId
  }

  describe('releaseOverdue (일괄 해제)', () => {
    it('거래내역이 반영되기 전에는 해제되지 않는다', async () => {
      const { applicationId } = await applyAs(ctx.db, 1, h)

      const result = await releaseOverdue(ctx.db, [applicationId], NIGHT_3)

      expect(result).toEqual({ released: [], skipped: 1 })
      expect((await appById(applicationId)).status).toBe('PENDING_PAYMENT')
      expect((await plotOf(h)).status).toBe('HELD')
    })

    it('한 계좌만 반영됐으면 해제되지 않는다', async () => {
      const { applicationId } = await applyAs(ctx.db, 1, h)
      await ingestAt(ctx.db, 'HOJEONG', [], NIGHT_3)

      const result = await releaseOverdue(ctx.db, [applicationId], NIGHT_4)

      expect(result.released).toEqual([])
      expect((await appById(applicationId)).status).toBe('PENDING_PAYMENT')
    })

    it('두 계좌의 반영이 모두 기한 전의 것이면 해제되지 않는다', async () => {
      const { applicationId } = await applyAs(ctx.db, 1, h)
      await syncBoth(ctx.db, NIGHT_1)

      const result = await releaseOverdue(ctx.db, [applicationId], NIGHT_3)

      expect(result.released).toEqual([])
    })

    it('한 계좌가 실패 보고만 했으면 해제되지 않는다', async () => {
      const { applicationId } = await applyAs(ctx.db, 1, h)
      await ingestAt(ctx.db, 'HOJEONG', [], NIGHT_3)
      await ingestAt(ctx.db, 'KJFARM', [], NIGHT_3, {
        status: 'FAILED',
        reason: '조회 결과 표를 찾지 못함',
      })

      const result = await releaseOverdue(ctx.db, [applicationId], NIGHT_4)

      expect(result.released).toEqual([])
    })

    it('두 계좌가 모두 기한 뒤에 반영되면 해제되고 구획이 풀린다', async () => {
      const { applicationId } = await applyAs(ctx.db, 1, h)
      await syncBoth(ctx.db, NIGHT_3)

      const result = await releaseOverdue(ctx.db, [applicationId], NIGHT_4)

      expect(result).toEqual({ released: [h], skipped: 0 })
      const app = await appById(applicationId)
      expect(app.status).toBe('RELEASED')
      expect(app.releasedAt).toEqual(NIGHT_4)
      const plot = await plotOf(h)
      expect(plot.status).toBe('AVAILABLE')
      expect(plot.applicationId).toBeNull()

      const [log] = await logsOf('RELEASE_OVERDUE')
      expect(log).toMatchObject({ targetId: applicationId, actor: 'admin' })
      expect(JSON.parse(log.payload ?? '{}')).toEqual({ plotNumber: h })
    })

    it('해제되면 놓친 횟수가 하나 올라가고, 자리는 다른 사람이 바로 신청할 수 있다', async () => {
      await applyAndRelease(1, h)

      expect(await countMissedClaims(ctx.db, 'user-1', 2027)).toBe(1)
      const next = await applyAs(ctx.db, 2, h, '김영희', NIGHT_4)
      expect(next.plotNumber).toBe(h)
    })

    it('기한이 지나지 않은 신청은 해제되지 않는다', async () => {
      const { applicationId } = await applyAs(ctx.db, 1, h)
      await syncBoth(ctx.db, NIGHT_1)

      const result = await releaseOverdue(ctx.db, [applicationId], NIGHT_1)

      expect(result).toEqual({ released: [], skipped: 1 })
    })

    it('고르지 않은 신청은 건드리지 않는다', async () => {
      const first = await applyAs(ctx.db, 1, h)
      const second = await applyAs(ctx.db, 2, h2, '김영희')
      await syncBoth(ctx.db, NIGHT_3)

      const result = await releaseOverdue(ctx.db, [first.applicationId], NIGHT_4)

      expect(result.released).toEqual([h])
      expect((await appById(second.applicationId)).status).toBe('PENDING_PAYMENT')
    })

    it('확정된 신청과 없는 신청은 건너뛴다', async () => {
      const { applicationId } = await applyAs(ctx.db, 1, h)
      await ingestAt(ctx.db, 'HOJEONG', [depositRow(`홍길동${h}`)], NIGHT_3)
      await ingestAt(ctx.db, 'KJFARM', [], NIGHT_3)

      const result = await releaseOverdue(ctx.db, [applicationId, 'none'], NIGHT_4)

      expect(result).toEqual({ released: [], skipped: 2 })
      expect((await appById(applicationId)).status).toBe('CONFIRMED')
    })

    it('처리 안 된 입금의 후보인 신청은 그 입금을 처리할 때까지 해제되지 않는다', async () => {
      const { applicationId } = await applyAs(ctx.db, 1, h)
      // 금액이 달라 못 맞춘 입금
      await ingestAt(
        ctx.db,
        'HOJEONG',
        [depositRow(`홍길동${h}`, { amountKrw: 10_000 })],
        NIGHT_3
      )
      await ingestAt(ctx.db, 'KJFARM', [], NIGHT_3)

      const held = await releaseOverdue(ctx.db, [applicationId], NIGHT_4)
      expect(held).toEqual({ released: [], skipped: 1 })

      const [row] = await bankRows()
      await ignoreTransaction(ctx.db, row.id, NIGHT_4)
      const freed = await releaseOverdue(ctx.db, [applicationId], NIGHT_4)
      expect(freed.released).toEqual([h])
    })

    it('다른 계좌로 들어온 입금이 확인되지 않은 신청도 해제되지 않는다', async () => {
      const { applicationId } = await applyAs(ctx.db, 1, k)
      await ingestAt(ctx.db, 'HOJEONG', [depositRow(`홍길동${k}`)], NIGHT_3)
      await ingestAt(ctx.db, 'KJFARM', [], NIGHT_3)

      const result = await releaseOverdue(ctx.db, [applicationId], NIGHT_4)

      expect(result.released).toEqual([])
      expect((await appById(applicationId)).status).toBe('PENDING_PAYMENT')
    })
  })

  describe('reviveApplication (되살리기)', () => {
    it('해제된 신청을 되살리면 신청과 구획이 확정된다', async () => {
      const id = await applyAndRelease(1, h)

      const result = await reviveApplication(ctx.db, id, NIGHT_4)

      expect(result).toEqual({ plotNumber: h })
      const app = await appById(id)
      expect(app.status).toBe('CONFIRMED')
      expect(app.confirmedAt).toEqual(NIGHT_4)
      const plot = await plotOf(h)
      expect(plot.status).toBe('CONFIRMED')
      expect(plot.applicationId).toBe(id)

      const [log] = await logsOf('REVIVE_APPLICATION')
      expect(log).toMatchObject({ targetId: id, actor: 'admin' })
      expect(JSON.parse(log.payload ?? '{}')).toEqual({
        plotNumber: h,
        bankTransactionId: null,
      })
    })

    it('되살리면 놓친 횟수에서 빠진다', async () => {
      const id = await applyAndRelease(1, h)
      expect(await countMissedClaims(ctx.db, 'user-1', 2027)).toBe(1)

      await reviveApplication(ctx.db, id, NIGHT_4)

      expect(await countMissedClaims(ctx.db, 'user-1', 2027)).toBe(0)
    })

    it('그 구획을 다른 사람이 잡았으면 되살릴 수 없다', async () => {
      const id = await applyAndRelease(1, h)
      const other = await applyAs(ctx.db, 2, h, '김영희', NIGHT_4)

      expect(await codeOf(reviveApplication(ctx.db, id, NIGHT_4))).toBe(
        'PLOT_NOT_AVAILABLE'
      )
      expect((await appById(id)).status).toBe('RELEASED')
      expect((await plotOf(h)).applicationId).toBe(other.applicationId)
    })

    it('신청자가 그새 다른 구획을 신청했으면 되살릴 수 없고 구획도 그대로 비어 있다', async () => {
      const id = await applyAndRelease(1, h)
      await applyAs(ctx.db, 1, h2, '홍길동', NIGHT_4)

      expect(await codeOf(reviveApplication(ctx.db, id, NIGHT_4))).toBe(
        'APPLICANT_HAS_ACTIVE'
      )
      expect((await appById(id)).status).toBe('RELEASED')
      const plot = await plotOf(h)
      expect(plot.status).toBe('AVAILABLE')
      expect(plot.applicationId).toBeNull()
    })

    it('해제된 신청이 아니면 되살릴 수 없다', async () => {
      const { applicationId } = await applyAs(ctx.db, 1, h)

      expect(await codeOf(reviveApplication(ctx.db, applicationId, NIGHT_4))).toBe(
        'NOT_RELEASED'
      )
      expect(await codeOf(reviveApplication(ctx.db, 'none', NIGHT_4))).toBe(
        'NOT_FOUND'
      )
    })
  })

  describe('linkTransaction (신청 연결)', () => {
    it('미매칭 입금을 입금 대기 신청에 연결하면 확정된다', async () => {
      const { applicationId } = await applyAs(ctx.db, 1, h)
      await ingestAt(ctx.db, 'HOJEONG', [depositRow('박철수')])
      const [row] = await bankRows()

      const result = await linkTransaction(
        ctx.db,
        { transactionId: row.id, applicationId },
        NIGHT_3
      )

      expect(result).toEqual({ plotNumber: h, revived: false })
      expect((await appById(applicationId)).status).toBe('CONFIRMED')
      expect((await plotOf(h)).status).toBe('CONFIRMED')
      expect((await bankRows())[0]).toMatchObject({
        matchStatus: 'MATCHED',
        matchReason: null,
        applicationId,
        matchedBy: 'ADMIN',
      })

      const [log] = await logsOf('CONFIRM_PAYMENT')
      expect(log.actor).toBe('admin')
      expect(JSON.parse(log.payload ?? '{}')).toEqual({
        plotNumber: h,
        bankTransactionId: row.id,
        by: 'ADMIN',
      })
    })

    it('다른 계좌 입금을 확인하고 확정한다', async () => {
      const { applicationId } = await applyAs(ctx.db, 1, k)
      await ingestAt(ctx.db, 'HOJEONG', [depositRow(`홍길동${k}`)])
      const [row] = await bankRows()
      expect(row.matchStatus).toBe('WRONG_ACCOUNT')

      await linkTransaction(ctx.db, { transactionId: row.id, applicationId }, NIGHT_3)

      expect((await appById(applicationId)).status).toBe('CONFIRMED')
      expect((await bankRows())[0].matchStatus).toBe('MATCHED')
    })

    it('금액이 달라도 운영자가 연결하면 확정된다', async () => {
      const { applicationId } = await applyAs(ctx.db, 1, h)
      await ingestAt(ctx.db, 'HOJEONG', [
        depositRow(`홍길동${h}`, { amountKrw: 99_000 }),
      ])
      const [row] = await bankRows()

      await linkTransaction(ctx.db, { transactionId: row.id, applicationId }, NIGHT_3)

      expect((await appById(applicationId)).status).toBe('CONFIRMED')
    })

    it('해제된 뒤 늦게 들어온 입금을 그 신청에 연결하면 되살린다', async () => {
      const id = await applyAndRelease(1, h)
      await ingestAt(ctx.db, 'HOJEONG', [depositRow(`홍길동${h}`)], NIGHT_4)
      const [row] = await bankRows()
      expect(row).toMatchObject({
        matchStatus: 'UNMATCHED',
        matchReason: 'ALREADY_RELEASED',
        applicationId: id,
      })

      const result = await linkTransaction(
        ctx.db,
        { transactionId: row.id, applicationId: id },
        NIGHT_4
      )

      expect(result).toEqual({ plotNumber: h, revived: true })
      expect((await appById(id)).status).toBe('CONFIRMED')
      expect((await plotOf(h)).status).toBe('CONFIRMED')
      expect((await bankRows())[0]).toMatchObject({
        matchStatus: 'MATCHED',
        matchedBy: 'ADMIN',
      })
      const [log] = await logsOf('REVIVE_APPLICATION')
      expect(JSON.parse(log.payload ?? '{}')).toEqual({
        plotNumber: h,
        bankTransactionId: row.id,
      })
    })

    it('되살릴 수 없으면 입금도 미매칭으로 남는다', async () => {
      const id = await applyAndRelease(1, h)
      await applyAs(ctx.db, 2, h, '김영희', NIGHT_4)
      await ingestAt(ctx.db, 'HOJEONG', [depositRow(`홍길동${h}`)], NIGHT_4)
      const [row] = await bankRows()

      expect(
        await codeOf(
          linkTransaction(ctx.db, { transactionId: row.id, applicationId: id }, NIGHT_4)
        )
      ).toBe('PLOT_NOT_AVAILABLE')
      expect((await bankRows())[0].matchStatus).toBe('UNMATCHED')
    })

    it('이미 처리한 입금은 다시 연결할 수 없다', async () => {
      const { applicationId } = await applyAs(ctx.db, 1, h)
      const other = await applyAs(ctx.db, 2, h2, '김영희')
      await ingestAt(ctx.db, 'HOJEONG', [depositRow(`홍길동${h}`)])
      const [row] = await bankRows()
      expect(row.applicationId).toBe(applicationId)

      expect(
        await codeOf(
          linkTransaction(
            ctx.db,
            { transactionId: row.id, applicationId: other.applicationId },
            NIGHT_3
          )
        )
      ).toBe('TX_ALREADY_HANDLED')
      expect((await appById(other.applicationId)).status).toBe('PENDING_PAYMENT')
    })

    it('확정된 신청에는 연결할 수 없다', async () => {
      const { applicationId } = await applyAs(ctx.db, 1, h)
      await ingestAt(ctx.db, 'HOJEONG', [
        depositRow(`홍길동${h}`, { txAt: new Date('2027-02-02T09:00:00+09:00') }),
        depositRow(`홍길동${h}`, { txAt: new Date('2027-02-02T09:00:10+09:00') }),
      ])
      const second = (await bankRows()).find((r) => r.matchStatus === 'UNMATCHED')
      if (!second) throw new Error('미매칭 입금 없음')

      expect(
        await codeOf(
          linkTransaction(
            ctx.db,
            { transactionId: second.id, applicationId },
            NIGHT_3
          )
        )
      ).toBe('NOT_LINKABLE')
    })

    it('없는 입금, 없는 신청은 NOT_FOUND', async () => {
      const { applicationId } = await applyAs(ctx.db, 1, h)
      await ingestAt(ctx.db, 'HOJEONG', [depositRow('박철수')])
      const [row] = await bankRows()

      expect(
        await codeOf(
          linkTransaction(ctx.db, { transactionId: 'none', applicationId }, NIGHT_3)
        )
      ).toBe('NOT_FOUND')
      expect(
        await codeOf(
          linkTransaction(
            ctx.db,
            { transactionId: row.id, applicationId: 'none' },
            NIGHT_3
          )
        )
      ).toBe('NOT_FOUND')
    })
  })

  describe('ignoreTransaction (무관한 입금)', () => {
    it('무관한 입금으로 표시하면 다시 대조하지 않는다', async () => {
      await ingestAt(ctx.db, 'HOJEONG', [depositRow('홍길동')])
      const [row] = await bankRows()

      await ignoreTransaction(ctx.db, row.id, NIGHT_1)
      const { applicationId } = await applyAs(ctx.db, 1, h)
      const result = await ingestAt(ctx.db, 'HOJEONG', [], NIGHT_3)

      expect(result.rematched).toBe(0)
      expect((await appById(applicationId)).status).toBe('PENDING_PAYMENT')
      expect((await bankRows())[0]).toMatchObject({
        matchStatus: 'IGNORED',
        matchReason: null,
        applicationId: null,
        matchedBy: 'ADMIN',
      })
      const [log] = await logsOf('IGNORE_BANK_TX')
      expect(log).toMatchObject({
        targetType: 'BankTransaction',
        targetId: row.id,
        actor: 'admin',
      })
    })

    it('두 번 표시할 수 없고, 없는 입금은 NOT_FOUND', async () => {
      await ingestAt(ctx.db, 'HOJEONG', [depositRow('퇴비대금')])
      const [row] = await bankRows()
      await ignoreTransaction(ctx.db, row.id, NIGHT_1)

      expect(await codeOf(ignoreTransaction(ctx.db, row.id, NIGHT_1))).toBe(
        'TX_ALREADY_HANDLED'
      )
      expect(await codeOf(ignoreTransaction(ctx.db, 'none', NIGHT_1))).toBe(
        'NOT_FOUND'
      )
    })
  })
})
```

- [x] **Step 2: 테스트가 실패하는지 확인**

Run: `pnpm vitest run tests/db/bank-reconcile.test.ts`
Expected: FAIL. `@/lib/bank/reconcile`을 찾지 못한다.

- [x] **Step 3: 구현**

`lib/bank/reconcile.ts` (새 파일):

```ts
/**
 * 운영자가 하는 입금 대조 처리 (어드민 '입금 대조' 화면).
 *
 *   신청 연결   미매칭·다른 계좌 입금 → 신청 확정 (해제된 신청이면 되살린다)
 *   무관한 입금 미매칭 → IGNORED
 *   일괄 해제   구획 HELD → AVAILABLE        신청 PENDING_PAYMENT → RELEASED
 *   되살리기    구획 AVAILABLE → CONFIRMED   신청 RELEASED → CONFIRMED
 *
 * 미입금 해제는 자동으로 하지 않는다. 운영자가 목록을 보고 고른 신청만,
 * 두 계좌가 모두 그 신청의 기한 뒤에 성공적으로 반영됐을 때만 푼다.
 *
 * 참고: docs/02-design/features/site-renewal-2027.design.md 4.2, 7.3
 */
import { and, eq, inArray, lt, sql } from 'drizzle-orm'

import {
  applications,
  auditLogs,
  bankSyncs,
  bankTransactions,
  plots,
  type BankTransaction,
} from '@/db/schema'
import type { AppDb, DbReader } from '@/db/types'
import { candidatesFor, type MatchApplication } from '@/lib/bank/match'
import { coveredUntilOf, overdueStateOf } from '@/lib/bank/overdue'
import {
  auditRow,
  confirmInTx,
  loadMatchApplications,
  reviveInTx,
  type SettleOptions,
} from '@/lib/bank/settle'
import { CORP_KEYS, type CorpKey } from '@/lib/corps'
import { DomainError } from '@/lib/errors'
import { readSeason } from '@/lib/season'
import { writeTx } from '@/lib/write-tx'

const OPEN_STATUSES = ['UNMATCHED', 'WRONG_ACCOUNT'] as const

/** 계좌별 마지막 성공 반영의 조회 시각. 반영된 적이 없으면 null */
export async function lastOkFetchedAt(
  db: DbReader
): Promise<Record<CorpKey, Date | null>> {
  const rows = await db
    .select({
      corp: bankSyncs.corp,
      at: sql<number>`max(${bankSyncs.fetchedAt})`,
    })
    .from(bankSyncs)
    .where(eq(bankSyncs.status, 'OK'))
    .groupBy(bankSyncs.corp)
    .all()

  const out = Object.fromEntries(CORP_KEYS.map((key) => [key, null])) as Record<
    CorpKey,
    Date | null
  >
  for (const row of rows) out[row.corp] = new Date(Number(row.at))
  return out
}

/** 처리하지 않은 입금 (미매칭, 다른 계좌 입금). 오래된 것부터 */
export function listOpenDeposits(db: DbReader): Promise<BankTransaction[]> {
  return db
    .select()
    .from(bankTransactions)
    .where(inArray(bankTransactions.matchStatus, OPEN_STATUSES))
    .orderBy(bankTransactions.txAt, bankTransactions.createdAt)
    .all()
}

/**
 * 처리하지 않은 입금의 추정 후보인 입금 대기 신청들.
 * 그 입금을 처리하기 전에는 일괄 해제에서 뺀다.
 */
export function heldByOpenDeposits(
  open: readonly BankTransaction[],
  apps: readonly MatchApplication[]
): Set<string> {
  const ids = new Set<string>()
  for (const row of open) {
    const deposit = {
      corp: row.corp,
      amountKrw: row.amountKrw,
      depositor: row.depositorRaw,
    }
    for (const app of candidatesFor(deposit, apps)) {
      if (app.status === 'PENDING_PAYMENT') ids.add(app.id)
    }
  }
  return ids
}

/**
 * 미매칭 입금이나 다른 계좌 입금을 신청에 연결해 확정한다.
 * 기한이 지나 해제된 신청이면 되살린다 (구획이 비어 있을 때만).
 *
 * 오류: NOT_FOUND, TX_ALREADY_HANDLED, NOT_LINKABLE,
 *       PLOT_NOT_AVAILABLE, APPLICANT_HAS_ACTIVE
 */
export async function linkTransaction(
  db: AppDb,
  input: { transactionId: string; applicationId: string },
  now: Date = new Date()
): Promise<{ plotNumber: number; revived: boolean }> {
  return writeTx(db, async (tx) => {
    const row = await tx
      .select({ status: bankTransactions.matchStatus })
      .from(bankTransactions)
      .where(eq(bankTransactions.id, input.transactionId))
      .get()
    if (!row) throw new DomainError('NOT_FOUND', '없는 입금입니다.')
    if (row.status !== 'UNMATCHED' && row.status !== 'WRONG_ACCOUNT') {
      throw new DomainError('TX_ALREADY_HANDLED')
    }

    const app = await tx
      .select({ status: applications.status })
      .from(applications)
      .where(eq(applications.id, input.applicationId))
      .get()
    if (!app) throw new DomainError('NOT_FOUND', '없는 신청입니다.')

    const options: SettleOptions = {
      actor: 'admin',
      by: 'ADMIN',
      bankTransactionId: input.transactionId,
      now,
    }
    let plotNumber: number
    if (app.status === 'PENDING_PAYMENT') {
      const confirmed = await confirmInTx(tx, input.applicationId, options)
      if (!confirmed) throw new DomainError('NOT_LINKABLE')
      plotNumber = confirmed.plotNumber
    } else if (app.status === 'RELEASED') {
      plotNumber = (await reviveInTx(tx, input.applicationId, options)).plotNumber
    } else {
      throw new DomainError('NOT_LINKABLE')
    }

    await tx
      .update(bankTransactions)
      .set({
        matchStatus: 'MATCHED',
        matchReason: null,
        applicationId: input.applicationId,
        matchedBy: 'ADMIN',
      })
      .where(eq(bankTransactions.id, input.transactionId))

    return { plotNumber, revived: app.status === 'RELEASED' }
  })
}

/**
 * 분양과 무관한 입금으로 표시한다 (퇴비 대금 등). 다시 대조하지 않는다.
 *
 * 오류: NOT_FOUND, TX_ALREADY_HANDLED
 */
export async function ignoreTransaction(
  db: AppDb,
  transactionId: string,
  now: Date = new Date()
): Promise<void> {
  await writeTx(db, async (tx) => {
    const ignored = await tx
      .update(bankTransactions)
      .set({
        matchStatus: 'IGNORED',
        matchReason: null,
        applicationId: null,
        matchedBy: 'ADMIN',
      })
      .where(
        and(
          eq(bankTransactions.id, transactionId),
          inArray(bankTransactions.matchStatus, OPEN_STATUSES)
        )
      )
      .returning({ id: bankTransactions.id })
    if (ignored.length === 0) {
      const exists = await tx
        .select({ id: bankTransactions.id })
        .from(bankTransactions)
        .where(eq(bankTransactions.id, transactionId))
        .get()
      throw exists
        ? new DomainError('TX_ALREADY_HANDLED')
        : new DomainError('NOT_FOUND', '없는 입금입니다.')
    }

    await tx
      .insert(auditLogs)
      .values(
        auditRow('IGNORE_BANK_TX', 'BankTransaction', transactionId, 'admin', {}, now)
      )
  })
}

/**
 * 기한이 지난 미입금 신청을 한꺼번에 해제한다. 구획이 바로 풀린다.
 *
 * 고른 신청 가운데 지금도 조건이 맞는 것만 푼다:
 * 입금 대기이고, 기한이 지났고, 두 계좌가 모두 그 기한 뒤에 성공적으로 반영됐고,
 * 처리하지 않은 입금의 후보가 아닐 것.
 */
export async function releaseOverdue(
  db: AppDb,
  applicationIds: readonly string[],
  now: Date = new Date()
): Promise<{ released: number[]; skipped: number }> {
  const wanted = new Set(applicationIds)

  return writeTx(db, async (tx) => {
    const { seasonYear } = await readSeason(tx, now)
    const coveredUntil = coveredUntilOf(await lastOkFetchedAt(tx))
    const held = heldByOpenDeposits(
      await listOpenDeposits(tx),
      await loadMatchApplications(tx, seasonYear)
    )
    const overdue = await tx
      .select({
        id: applications.id,
        plotId: applications.plotId,
        plotNumber: applications.plotNumber,
        paymentDueAt: applications.paymentDueAt,
      })
      .from(applications)
      .where(
        and(
          eq(applications.seasonYear, seasonYear),
          eq(applications.status, 'PENDING_PAYMENT'),
          lt(applications.paymentDueAt, now)
        )
      )
      .all()

    const released: number[] = []
    for (const app of overdue) {
      if (!wanted.has(app.id)) continue
      const state = overdueStateOf({
        paymentDueAt: app.paymentDueAt,
        coveredUntil,
        hasOpenDeposit: held.has(app.id),
      })
      if (state !== 'RELEASABLE') continue

      const done = await tx
        .update(applications)
        .set({ status: 'RELEASED', releasedAt: now })
        .where(
          and(
            eq(applications.id, app.id),
            eq(applications.status, 'PENDING_PAYMENT')
          )
        )
        .returning({ id: applications.id })
      if (done.length === 0) continue

      await tx
        .update(plots)
        .set({ status: 'AVAILABLE', applicationId: null, updatedAt: now })
        .where(
          and(
            eq(plots.id, app.plotId),
            eq(plots.status, 'HELD'),
            eq(plots.applicationId, app.id)
          )
        )
      await tx
        .insert(auditLogs)
        .values(
          auditRow(
            'RELEASE_OVERDUE',
            'Application',
            app.id,
            'admin',
            { plotNumber: app.plotNumber },
            now
          )
        )
      released.push(app.plotNumber)
    }

    released.sort((a, b) => a - b)
    return { released, skipped: wanted.size - released.length }
  })
}

/**
 * 해제된 신청을 되살려 확정한다 (입금을 따로 확인했을 때).
 * 입금 행이 미매칭 목록에 있으면 linkTransaction() 을 쓴다.
 *
 * 오류: NOT_FOUND, NOT_RELEASED, PLOT_NOT_AVAILABLE, APPLICANT_HAS_ACTIVE
 */
export function reviveApplication(
  db: AppDb,
  applicationId: string,
  now: Date = new Date()
): Promise<{ plotNumber: number }> {
  return writeTx(db, (tx) =>
    reviveInTx(tx, applicationId, {
      actor: 'admin',
      by: 'ADMIN',
      bankTransactionId: null,
      now,
    })
  )
}
```

- [x] **Step 4: 테스트 통과 확인**

Run: `pnpm vitest run tests/db/bank-reconcile.test.ts tests/db/bank-ingest.test.ts`
Expected: PASS

Run: `pnpm typecheck`
Expected: 오류 없음

---

### Task 5: 받는 곳 `POST /api/bank/ingest`

운영자 PC의 스크립트만 부른다. 전용 열쇠를 고정 시간 비교로 확인한다. 설계서 13장의 "열쇠 없이 입금 수신 주소 호출 → 401"을 여기서 고정한다.

**Files:**
- Create: `lib/bank/ingest-auth.ts`, `app/api/bank/ingest/route.ts`, `tests/auth/bank-ingest-api.test.ts`

**Interfaces:**
- Consumes: `ingestDeposits`(작업 3), `ingestBodySchema`(작업 1), `errorJson`, `errorResponse`(`lib/api.ts`), `rateLimit`, `getClientIp`(`lib/rate-limit.ts`)
- Produces:
  - `lib/bank/ingest-auth.ts`: `MIN_TOKEN_LENGTH = 32`, `isIngestAuthorized(header: string | null, expected: string | undefined): boolean`
  - `POST /api/bank/ingest`: `Authorization: Bearer <BANK_INGEST_TOKEN>`. 200 `{ received, new, matched, unmatched, rematched, done }`, 401 `UNAUTHORIZED`, 400 `VALIDATION_FAILED`, 413 `PAYLOAD_TOO_LARGE`, 429 `RATE_LIMITED`

- [x] **Step 1: 실패하는 테스트 작성**

`tests/auth/bank-ingest-api.test.ts` (새 파일):

```ts
import { randomBytes } from 'node:crypto'

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { eq } from 'drizzle-orm'

const h = vi.hoisted(() => ({ db: undefined as unknown }))

// 앱의 DB 대신 테스트마다 새로 만든 임시 DB를 쓴다
vi.mock('@/lib/db', () => ({
  get db() {
    return h.db
  },
}))

import { POST } from '@/app/api/bank/ingest/route'
import { applications, bankSyncs, bankTransactions } from '@/db/schema'
import { isIngestAuthorized } from '@/lib/bank/ingest-auth'
import { applyAs, seedScenario } from '@/tests/helpers/bank-scenario'
import {
  ADMIN_SESSION_COOKIE,
  MEMBER_SESSION_COOKIE,
  sessionCookie,
} from '@/tests/helpers/session-cookie'
import { createTestDb } from '@/tests/helpers/test-db'

type Ctx = Awaited<ReturnType<typeof createTestDb>>

// 실행할 때마다 새로 만든다 (저장소에 값이 남지 않는다)
const TOKEN = randomBytes(24).toString('hex')
const KEY = 'b'.repeat(64)

function payload(over: Record<string, unknown> = {}) {
  return {
    account: 'HOJEONG',
    status: 'OK',
    fetchedAt: '2027-02-01T21:00:41+09:00',
    rows: [],
    ...over,
  }
}

function post(body: unknown, headers: Record<string, string> = {}): Request {
  return new Request('http://localhost:3000/api/bank/ingest', {
    method: 'POST',
    headers: { 'content-type': 'application/json', ...headers },
    body: typeof body === 'string' ? body : JSON.stringify(body),
  })
}

const withToken = (body: unknown) => post(body, { authorization: `Bearer ${TOKEN}` })

describe('isIngestAuthorized', () => {
  it('Bearer 뒤의 값이 열쇠와 같을 때만 통과한다', () => {
    expect(isIngestAuthorized(`Bearer ${TOKEN}`, TOKEN)).toBe(true)
    expect(isIngestAuthorized(`Bearer ${TOKEN}x`, TOKEN)).toBe(false)
    expect(isIngestAuthorized(`Bearer ${TOKEN.slice(0, -1)}`, TOKEN)).toBe(false)
    expect(isIngestAuthorized(`bearer ${TOKEN}`, TOKEN)).toBe(false)
    expect(isIngestAuthorized(`Basic ${TOKEN}`, TOKEN)).toBe(false)
    expect(isIngestAuthorized(TOKEN, TOKEN)).toBe(false)
    expect(isIngestAuthorized(null, TOKEN)).toBe(false)
  })

  it('서버에 열쇠가 없거나 짧으면 무엇을 보내도 통과하지 못한다', () => {
    expect(isIngestAuthorized('Bearer ', undefined)).toBe(false)
    expect(isIngestAuthorized('Bearer undefined', undefined)).toBe(false)
    expect(isIngestAuthorized('Bearer ', '')).toBe(false)
    expect(isIngestAuthorized('Bearer short', 'short')).toBe(false)
  })
})

describe('POST /api/bank/ingest', () => {
  let ctx: Ctx
  let plot: number

  beforeEach(async () => {
    ctx = await createTestDb()
    h.db = ctx.db
    process.env.BANK_INGEST_TOKEN = TOKEN
    plot = (await seedScenario(ctx.db)).hojeong[0]
    vi.spyOn(console, 'error').mockImplementation(() => {})
  })

  afterEach(() => {
    delete process.env.BANK_INGEST_TOKEN
    vi.restoreAllMocks()
    ctx.close()
  })

  const bankRows = () => ctx.db.select().from(bankTransactions).all()
  const syncs = () => ctx.db.select().from(bankSyncs).all()

  describe('열쇠가 없으면 401', () => {
    it.each([
      ['열쇠 없음', {}],
      ['틀린 열쇠', { authorization: `Bearer ${'0'.repeat(48)}` }],
      ['Bearer 가 아님', { authorization: `Basic ${TOKEN}` }],
    ])('%s', async (_name, headers) => {
      const res = await POST(post(payload(), headers as Record<string, string>))

      expect(res.status).toBe(401)
      expect((await res.json()).error.code).toBe('UNAUTHORIZED')
      expect(await syncs()).toHaveLength(0)
    })

    it('어드민 쿠키나 회원 쿠키로는 들어오지 못한다', async () => {
      const admin = await sessionCookie(ADMIN_SESSION_COOKIE, { role: 'admin' })
      const member = await sessionCookie(MEMBER_SESSION_COOKIE, {
        role: 'member',
        userId: 'user-1',
      })

      expect((await POST(post(payload(), { cookie: admin }))).status).toBe(401)
      expect((await POST(post(payload(), { cookie: member }))).status).toBe(401)
    })

    it('서버에 열쇠가 설정되지 않았으면 모두 401', async () => {
      delete process.env.BANK_INGEST_TOKEN

      expect((await POST(withToken(payload()))).status).toBe(401)
      expect(
        (await POST(post(payload(), { authorization: 'Bearer ' }))).status
      ).toBe(401)
      expect(
        (await POST(post(payload(), { authorization: 'Bearer undefined' }))).status
      ).toBe(401)
    })
  })

  it('맞는 열쇠로 보내면 입금을 넣고 신청을 확정한다', async () => {
    const { applicationId } = await applyAs(ctx.db, 1, plot)

    const res = await POST(
      withToken(
        payload({
          rows: [
            {
              txAt: '2027-02-01T12:34:39+09:00',
              amountKrw: 100000,
              depositor: `홍길동${plot}`,
              bankMemo: '타행이체',
              rowKey: KEY,
            },
          ],
        })
      )
    )

    expect(res.status).toBe(200)
    expect(await res.json()).toEqual({
      received: 1,
      new: 1,
      matched: 1,
      unmatched: 0,
      rematched: 0,
      done: true,
    })
    const app = await ctx.db
      .select()
      .from(applications)
      .where(eq(applications.id, applicationId))
      .get()
    expect(app?.status).toBe('CONFIRMED')
    const [row] = await bankRows()
    expect(row.source).toBe('AUTO_FETCH')
    expect(row.txAt.toISOString()).toBe('2027-02-01T03:34:39.000Z')
  })

  it('같은 내용을 두 번 보내도 한 번만 넣는다', async () => {
    const body = payload({
      rows: [
        {
          txAt: '2027-02-01T12:34:39+09:00',
          amountKrw: 35000,
          depositor: '퇴비대금',
          rowKey: KEY,
        },
      ],
    })

    await POST(withToken(body))
    const again = await POST(withToken(body))

    expect((await again.json()).new).toBe(0)
    expect(await bankRows()).toHaveLength(1)
  })

  it('0건이어도 반영 기록을 남긴다', async () => {
    const res = await POST(withToken(payload({ account: 'KJFARM' })))

    expect(res.status).toBe(200)
    expect((await syncs())[0]).toMatchObject({ corp: 'KJFARM', status: 'OK' })
  })

  it('실패 보고를 받아 사유와 함께 남긴다', async () => {
    const res = await POST(
      withToken(payload({ status: 'FAILED', reason: '조회 결과 표를 찾지 못함' }))
    )

    expect(res.status).toBe(200)
    expect((await syncs())[0]).toMatchObject({
      status: 'FAILED',
      reason: '조회 결과 표를 찾지 못함',
    })
  })

  it('본문이 JSON이 아니거나 모양이 틀리면 400', async () => {
    const notJson = await POST(withToken('account=HOJEONG'))
    expect(notJson.status).toBe(400)

    const badKey = await POST(
      withToken(
        payload({
          rows: [
            {
              txAt: '2027-02-01T12:34:39+09:00',
              amountKrw: 100000,
              depositor: '홍길동',
              rowKey: 'xyz',
            },
          ],
        })
      )
    )
    expect(badKey.status).toBe(400)
    expect((await badKey.json()).error.code).toBe('VALIDATION_FAILED')
    expect(await bankRows()).toHaveLength(0)
    expect(await syncs()).toHaveLength(0)
  })

  it('본문이 너무 크면 413', async () => {
    const res = await POST(withToken(payload({ reason: '가'.repeat(100_000) })))

    expect(res.status).toBe(413)
    expect((await res.json()).error.code).toBe('PAYLOAD_TOO_LARGE')
  })
})
```

- [x] **Step 2: 테스트가 실패하는지 확인**

Run: `pnpm vitest run tests/auth/bank-ingest-api.test.ts`
Expected: FAIL. `@/app/api/bank/ingest/route`를 찾지 못한다.

- [x] **Step 3: 구현**

`lib/bank/ingest-auth.ts` (새 파일):

```ts
/**
 * 입금 수신 주소의 전용 열쇠 확인. 운영자 PC의 스크립트만 이 열쇠를 안다.
 * 열쇠는 Netlify 환경변수(BANK_INGEST_TOKEN)와 운영자 PC의 bank.env 에만 둔다.
 *
 * 참고: docs/02-design/features/site-renewal-2027.design.md 7.1, 12장
 */
import { createHash, timingSafeEqual } from 'node:crypto'

/** 이보다 짧은 열쇠는 설정하지 않은 것으로 본다 */
export const MIN_TOKEN_LENGTH = 32

const PREFIX = 'Bearer '

function digest(value: string): Buffer {
  return createHash('sha256').update(value, 'utf8').digest()
}

/**
 * `Authorization: Bearer <열쇠>` 가 맞는지 본다.
 * 글자 수가 달라도 같은 시간이 걸리도록 해시끼리 고정 시간으로 비교한다.
 */
export function isIngestAuthorized(
  header: string | null,
  expected: string | undefined
): boolean {
  if (!expected || expected.length < MIN_TOKEN_LENGTH) return false
  if (!header || !header.startsWith(PREFIX)) return false
  return timingSafeEqual(digest(header.slice(PREFIX.length)), digest(expected))
}
```

`app/api/bank/ingest/route.ts` (새 파일):

```ts
/**
 * POST /api/bank/ingest — 자동 조회분 받기 (운영자 PC의 nightly.py 만 부른다)
 * Authorization: Bearer <BANK_INGEST_TOKEN>
 * Body: { account, status, fetchedAt, reason?, rows: [{ txAt, amountKrw, depositor, bankMemo, rowKey }] }
 *
 * 200 { received, new, matched, unmatched, rematched, done }
 * done 이 false 면 같은 내용을 다시 보낸다 (이미 넣은 입금은 건너뛴다).
 * 조회가 실패했으면 status: 'FAILED' 와 reason 을 보낸다. 0건이어도 'OK' 로 보낸다.
 */
import { errorJson, errorResponse } from '@/lib/api'
import { ingestDeposits } from '@/lib/bank/ingest'
import { isIngestAuthorized } from '@/lib/bank/ingest-auth'
import { db } from '@/lib/db'
import { getClientIp, rateLimit } from '@/lib/rate-limit'
import { fieldErrors } from '@/lib/schemas/application'
import { ingestBodySchema } from '@/lib/schemas/bank'

export const dynamic = 'force-dynamic'

/** 500행이 100KB쯤이다 */
const MAX_BODY_BYTES = 256 * 1024

export async function POST(req: Request) {
  const ip = getClientIp(req)
  if (!(await rateLimit(`bank-ingest:${ip}`, { limit: 30, windowSec: 60 }))) {
    return errorJson('RATE_LIMITED')
  }

  const authorized = isIngestAuthorized(
    req.headers.get('authorization'),
    process.env.BANK_INGEST_TOKEN
  )
  if (!authorized) return errorJson('UNAUTHORIZED', '열쇠가 맞지 않습니다.')

  if (Number(req.headers.get('content-length') ?? 0) > MAX_BODY_BYTES) {
    return errorJson('PAYLOAD_TOO_LARGE')
  }
  const text = await req.text()
  if (Buffer.byteLength(text, 'utf8') > MAX_BODY_BYTES) {
    return errorJson('PAYLOAD_TOO_LARGE')
  }

  let raw: unknown
  try {
    raw = JSON.parse(text)
  } catch {
    return errorJson('VALIDATION_FAILED', '잘못된 요청 형식입니다.')
  }
  const parsed = ingestBodySchema.safeParse(raw)
  if (!parsed.success) {
    return errorJson('VALIDATION_FAILED', undefined, {
      fields: fieldErrors(parsed.error.issues),
    })
  }

  try {
    const result = await ingestDeposits(db, {
      corp: parsed.data.account,
      source: 'AUTO_FETCH',
      status: parsed.data.status,
      fetchedAt: parsed.data.fetchedAt,
      reason: parsed.data.reason,
      rows: parsed.data.rows,
    })
    return Response.json(result)
  } catch (error) {
    return errorResponse(error)
  }
}
```

- [x] **Step 4: 테스트 통과 확인**

Run: `pnpm vitest run tests/auth/bank-ingest-api.test.ts`
Expected: PASS

---

### Task 6: 농협 엑셀 읽기 (`lib/bank/excel.ts`)

원본 파일이 아직 없다. 열 위치를 정해 두지 않고 머리글 이름으로 찾는다. 파일 형식도 정해 두지 않는다(xls, xlsx, HTML 표, CSV). 원본을 받으면 확정할 것은 이 문서 끝의 '남은 것'에 적는다.

**Files:**
- Create: `lib/bank/excel.ts`, `tests/unit/bank-excel.test.ts`
- Modify: `package.json`, `pnpm-lock.yaml` (`xlsx` 추가)

**Interfaces:**
- Consumes: `rowKeyOf`(작업 1), `IngestRow`(작업 3), `CORPS`(`lib/corps.ts`)
- Produces (`lib/bank/excel.ts`):
  - `type Cell = string | number | boolean | Date | null | undefined`, `type Grid = Cell[][]`
  - `interface ParsedDeposit { txAt: Date; amountKrw: number; depositor: string; bankMemo: string | null; balanceKrw: number }`
  - `interface ParsedBankFile { corp: CorpKey | null; deposits: ParsedDeposit[]; skipped: number }` — `corp`은 파일에서 찾은 계좌, `skipped`는 읽지 못한 입금 줄 수
  - `readGrid(bytes: Uint8Array): Grid` — 첫 시트를 줄·칸 배열로
  - `parseBankGrid(grid: Grid): ParsedBankFile` — 오류: `BAD_FILE`
  - `parseBankFile(bytes: Uint8Array): ParsedBankFile`
  - `resolveCorp(detected: CorpKey | null, chosen: CorpKey | null): CorpKey` — 오류: `BAD_FILE`
  - `toIngestRows(corp: CorpKey, deposits: readonly ParsedDeposit[]): IngestRow[]` — 지문을 만들고 잔액을 버린다

- [x] **Step 1: 패키지 설치**

Run: `pnpm add https://cdn.sheetjs.com/xlsx-0.20.3/xlsx-0.20.3.tgz`
Expected: `package.json`의 `dependencies`에 `"xlsx": "https://cdn.sheetjs.com/xlsx-0.20.3/xlsx-0.20.3.tgz"`가 생긴다.

- [x] **Step 2: 실패하는 테스트 작성**

`tests/unit/bank-excel.test.ts` (새 파일):

```ts
import { describe, expect, it } from 'vitest'
import * as XLSX from 'xlsx'

import {
  parseBankFile,
  parseBankGrid,
  readGrid,
  resolveCorp,
  toIngestRows,
  type Grid,
} from '@/lib/bank/excel'
import { rowKeyOf } from '@/lib/bank/row-key'
import { DomainError } from '@/lib/errors'

/** 농협 파일을 흉내 낸 표. 머리글 위에 계좌 정보가 몇 줄 있다 */
const HEADING: Grid = [
  ['거래내역조회'],
  ['계좌번호', '351-1404-1415-83', '예금주', '농업회사법인 유한회사 호정'],
  ['조회기간', '2027/01/26 ~ 2027/02/01'],
  [],
]
const HEADER = [
  '순번',
  '거래일시',
  '출금금액',
  '입금금액',
  '거래후잔액',
  '거래내용',
  '거래기록사항',
  '거래점',
]

function grid(...rows: Grid): Grid {
  return [...HEADING, HEADER, ...rows]
}

function codeOf(fn: () => unknown): string {
  try {
    fn()
  } catch (error) {
    return error instanceof DomainError ? error.code : `다른 오류: ${String(error)}`
  }
  return '성공'
}

/** 엑셀 날짜 번호 (1900 기준). 벽시계 시각을 그대로 담는다 */
function serial(y: number, m: number, d: number, hh = 0, mm = 0, ss = 0): number {
  return 25569 + Date.UTC(y, m - 1, d, hh, mm, ss) / 86_400_000
}

function workbookBytes(rows: Grid, bookType: 'xlsx' | 'biff8'): Uint8Array {
  const workbook = XLSX.utils.book_new()
  XLSX.utils.book_append_sheet(workbook, XLSX.utils.aoa_to_sheet(rows), '거래내역')
  return new Uint8Array(XLSX.write(workbook, { bookType, type: 'buffer' }))
}

function hexBytes(hex: string): Uint8Array {
  return new Uint8Array(hex.match(/../g)?.map((pair) => parseInt(pair, 16)) ?? [])
}

describe('parseBankGrid', () => {
  it('머리글 이름으로 열을 찾아 입금 줄을 읽는다', () => {
    const parsed = parseBankGrid(
      grid([1, '2027/02/01 12:34:39', '', '100,000', '1,234,567', '타행이체', '홍길동27', '부천'])
    )

    expect(parsed.corp).toBe('HOJEONG')
    expect(parsed.skipped).toBe(0)
    expect(parsed.deposits).toEqual([
      {
        txAt: new Date('2027-02-01T12:34:39+09:00'),
        amountKrw: 100_000,
        depositor: '홍길동27',
        bankMemo: '타행이체',
        balanceKrw: 1_234_567,
      },
    ])
  })

  it('열 순서가 달라도 읽는다', () => {
    const parsed = parseBankGrid([
      ['거래기록사항', '잔액', '입금액', '거래일시'],
      ['김영희88', 500000, 100000, '2027-02-02 09:00:05'],
    ])

    expect(parsed.corp).toBeNull()
    expect(parsed.deposits).toEqual([
      {
        txAt: new Date('2027-02-02T09:00:05+09:00'),
        amountKrw: 100_000,
        depositor: '김영희88',
        bankMemo: null,
        balanceKrw: 500_000,
      },
    ])
  })

  it('머리글의 (원)과 공백은 무시한다', () => {
    const parsed = parseBankGrid([
      ['거래 일시', '출금금액(원)', '입금금액(원)', '거래 후 잔액(원)', '거래내용', '거래기록사항'],
      ['2027.02.01 12:34:39', '', '100,000원', '1,234,567원', '', '홍길동27'],
    ])

    expect(parsed.deposits).toHaveLength(1)
    expect(parsed.deposits[0].amountKrw).toBe(100_000)
    expect(parsed.deposits[0].balanceKrw).toBe(1_234_567)
    expect(parsed.deposits[0].bankMemo).toBeNull()
  })

  it('거래일자와 거래시간이 따로 있어도 읽는다', () => {
    const parsed = parseBankGrid([
      ['거래일자', '입금금액', '거래후잔액', '거래기록사항', '거래시간'],
      ['2027/02/01', 100000, 200000, '홍길동27', '12:34:39'],
      ['20270202', 100000, 300000, '김영희28', '08:05'],
    ])

    expect(parsed.deposits.map((d) => d.txAt.toISOString())).toEqual([
      '2027-02-01T03:34:39.000Z',
      '2027-02-01T23:05:00.000Z',
    ])
  })

  it("'거래일자' 칸에 날짜와 시각이 함께 있어도 읽는다 (빠른조회 화면의 표가 이렇다)", () => {
    const parsed = parseBankGrid([
      ['구분', '거래일자', '출금금액(원)', '입금금액(원)', '거래후잔액(원)', '거래내용', '거래기록사항', '거래점'],
      [1, '2027/02/01 12:34:39', '', '100,000', '1,234,567', '타행이체', '홍길동27', '부천'],
      [2, serial(2027, 2, 2, 8, 5, 0), '', 100000, 1334567, '타행이체', '김영희28', '부천'],
    ])

    expect(parsed.skipped).toBe(0)
    expect(parsed.deposits.map((d) => d.txAt.toISOString())).toEqual([
      '2027-02-01T03:34:39.000Z',
      '2027-02-01T23:05:00.000Z',
    ])
  })

  it('날짜만 있고 시각이 어디에도 없는 줄은 읽지 못한 것으로 센다', () => {
    const parsed = parseBankGrid([
      ['거래일자', '입금금액', '거래후잔액', '거래기록사항'],
      ['2027/02/01 12:34:39', 100000, 200000, '홍길동27'],
      [serial(2027, 2, 2), 100000, 300000, '김영희28'],
      ['2027/02/03', 100000, 400000, '박철수29'],
    ])

    expect(parsed.deposits.map((d) => d.depositor)).toEqual(['홍길동27'])
    expect(parsed.skipped).toBe(2)
  })

  it('엑셀 날짜 번호로 된 칸을 읽는다', () => {
    const parsed = parseBankGrid([
      ['거래일시', '입금금액', '거래후잔액', '거래기록사항'],
      [serial(2027, 2, 1, 12, 34, 39), 100000, 200000, '홍길동27'],
    ])
    expect(parsed.deposits[0].txAt).toEqual(new Date('2027-02-01T12:34:39+09:00'))

    const split = parseBankGrid([
      ['거래일자', '거래시간', '입금금액', '거래후잔액', '거래기록사항'],
      [serial(2027, 2, 1), 45279 / 86400, 100000, 200000, '홍길동27'],
    ])
    expect(split.deposits[0].txAt).toEqual(new Date('2027-02-01T12:34:39+09:00'))
  })

  it('출금 줄, 합계 줄, 빈 줄은 건너뛴다', () => {
    const parsed = parseBankGrid(
      grid(
        [1, '2027/02/01 09:00:00', '50,000', '', '900,000', '인터넷뱅킹', '비료구입', '부천'],
        [2, '2027/02/01 12:34:39', '', '100,000', '1,000,000', '타행이체', '홍길동27', '부천'],
        [3, '2027/02/01 13:00:00', '', '0', '1,000,000', '', '', ''],
        [],
        ['합계', '', '50,000', '100,000', '', '', '', '']
      )
    )

    expect(parsed.deposits.map((d) => d.depositor)).toEqual(['홍길동27'])
    expect(parsed.skipped).toBe(0)
  })

  it('입금자명이 비어 있는 입금도 읽는다 (이자 등)', () => {
    const parsed = parseBankGrid(
      grid([1, '2027/02/01 03:00:00', '', '12', '1,000,012', '예금이자', '', ''])
    )

    expect(parsed.deposits).toHaveLength(1)
    expect(parsed.deposits[0].depositor).toBe('')
    expect(parsed.deposits[0].amountKrw).toBe(12)
  })

  it('시각이나 잔액을 읽지 못한 입금 줄은 세어 둔다', () => {
    const parsed = parseBankGrid(
      grid(
        [1, '2027/02/01 12:34:39', '', '100,000', '1,000,000', '타행이체', '홍길동27', ''],
        [2, '2027/02/01', '', '100,000', '1,100,000', '타행이체', '김영희28', ''],
        [3, '2027/02/01 15:00:00', '', '100,000', '?', '타행이체', '박철수29', '']
      )
    )

    expect(parsed.deposits.map((d) => d.depositor)).toEqual(['홍길동27'])
    expect(parsed.skipped).toBe(2)
  })

  it('입금이 없는 파일은 0건이다', () => {
    expect(parseBankGrid(grid())).toEqual({ corp: 'HOJEONG', deposits: [], skipped: 0 })
  })

  describe('계좌 찾기', () => {
    const body: Grid = [
      ['거래일시', '입금금액', '거래후잔액', '거래기록사항'],
      ['2027/02/01 12:34:39', 100000, 200000, '홍길동27'],
    ]

    it('머리글 위쪽의 계좌번호로 법인을 안다', () => {
      expect(parseBankGrid([['계좌번호 : 351-1404-1545-73'], ...body]).corp).toBe('KJFARM')
      expect(parseBankGrid([['계좌', '3511404141583'], ...body]).corp).toBe('HOJEONG')
    })

    it('계좌번호가 없거나 가려져 있으면 null', () => {
      expect(parseBankGrid(body).corp).toBeNull()
      expect(parseBankGrid([['계좌번호', '351-****-1415-83'], ...body]).corp).toBeNull()
    })

    it('입금 줄에 적힌 숫자는 계좌번호로 보지 않는다', () => {
      const parsed = parseBankGrid([
        ['거래일시', '입금금액', '거래후잔액', '거래기록사항'],
        ['2027/02/01 12:34:39', 100000, 200000, '3511404154573'],
      ])
      expect(parsed.corp).toBeNull()
    })
  })

  describe('읽지 못하는 파일', () => {
    it('머리글을 찾지 못하면 BAD_FILE', () => {
      expect(codeOf(() => parseBankGrid([]))).toBe('BAD_FILE')
      expect(codeOf(() => parseBankGrid([['이름', '금액'], ['홍길동', 100000]]))).toBe(
        'BAD_FILE'
      )
    })

    it('잔액 열이 없으면 BAD_FILE (지문을 만들 수 없다)', () => {
      expect(
        codeOf(() =>
          parseBankGrid([
            ['거래일시', '입금금액', '거래기록사항'],
            ['2027/02/01 12:34:39', 100000, '홍길동27'],
          ])
        )
      ).toBe('BAD_FILE')
    })

    it('입금 줄을 하나도 읽지 못하면 BAD_FILE', () => {
      expect(
        codeOf(() =>
          parseBankGrid([
            ['거래일자', '입금금액', '거래후잔액', '거래기록사항'],
            ['2027/02/01', 100000, 200000, '홍길동27'],
          ])
        )
      ).toBe('BAD_FILE')
    })
  })
})

describe('readGrid', () => {
  const rows = grid([
    1,
    '2027/02/01 12:34:39',
    '',
    100000,
    1234567,
    '타행이체',
    '홍길동27',
    '부천',
  ])
  const expected = {
    corp: 'HOJEONG',
    skipped: 0,
    deposits: [
      {
        txAt: new Date('2027-02-01T12:34:39+09:00'),
        amountKrw: 100_000,
        depositor: '홍길동27',
        bankMemo: '타행이체',
        balanceKrw: 1_234_567,
      },
    ],
  }

  it('xlsx 파일을 읽는다', () => {
    expect(parseBankFile(workbookBytes(rows, 'xlsx'))).toEqual(expected)
  })

  it('xls 파일을 읽는다', () => {
    expect(parseBankFile(workbookBytes(rows, 'biff8'))).toEqual(expected)
  })

  it('날짜 칸이 날짜 번호로 들어 있는 xls 를 읽는다', () => {
    const dated = grid([
      1,
      serial(2027, 2, 1, 12, 34, 39),
      '',
      100000,
      1234567,
      '타행이체',
      '홍길동27',
      '부천',
    ])
    expect(parseBankFile(workbookBytes(dated, 'biff8'))).toEqual(expected)
  })

  it('EUC-KR 로 된 HTML 표(이름만 xls)를 읽는다', () => {
    // <table> 계좌번호 351-1404-1415-83 / 거래일시·입금금액·거래후잔액·거래내용·거래기록사항 /
    // 2027/02/01 12:34:39 · 100,000 · 1,234,567 · 타행이체 · 홍길동27
    const html = hexBytes(
      '3c68746d6c3e3c686561643e3c6d65746120687474702d65717569763d22436f6e74656e742d547970652220636f6e74656e743d22746578742f68746d6c3b20636861727365743d6575632d6b72223e3c2f686561643e3c626f64793e3c7461626c653e3c74723e3c74643eb0e8c1c2b9f8c8a33c2f74643e3c74643e3335312d313430342d313431352d38333c2f74643e3c2f74723e3c74723e3c74643eb0c5b7a1c0cfbdc33c2f74643e3c74643ec0d4b1ddb1ddbed73c2f74643e3c74643eb0c5b7a1c8c4c0dcbed73c2f74643e3c74643eb0c5b7a1b3bbbfeb3c2f74643e3c74643eb0c5b7a1b1e2b7cfbbe7c7d73c2f74643e3c2f74723e3c74723e3c74643e323032372f30322f30312031323a33343a33393c2f74643e3c74643e3130302c3030303c2f74643e3c74643e312c3233342c3536373c2f74643e3c74643ec5b8c7e0c0ccc3bc3c2f74643e3c74643ec8abb1e6b5bf32373c2f74643e3c2f74723e3c2f7461626c653e3c2f626f64793e3c2f68746d6c3e'
    )
    expect(parseBankFile(html)).toEqual(expected)
  })

  it('UTF-8 CSV 를 읽는다', () => {
    const csv = [
      '계좌번호,351-1404-1415-83',
      '거래일시,입금금액,거래후잔액,거래내용,거래기록사항',
      '2027/02/01 12:34:39,"100,000","1,234,567",타행이체,홍길동27',
    ].join('\n')
    expect(parseBankFile(new TextEncoder().encode(csv))).toEqual(expected)
  })

  it('첫 시트를 줄·칸 배열로 돌려준다', () => {
    const read = readGrid(workbookBytes([['가', 1], ['나', 2]], 'xlsx'))
    expect(read).toEqual([
      ['가', 1],
      ['나', 2],
    ])
  })

  it('거래내역이 아닌 파일은 BAD_FILE', () => {
    expect(codeOf(() => parseBankFile(new Uint8Array([1, 2, 3, 4])))).toBe('BAD_FILE')
    expect(codeOf(() => parseBankFile(new Uint8Array([])))).toBe('BAD_FILE')
    expect(codeOf(() => parseBankFile(new TextEncoder().encode('안녕하세요')))).toBe(
      'BAD_FILE'
    )
  })
})

describe('resolveCorp', () => {
  it('파일에서 찾은 계좌를 쓴다', () => {
    expect(resolveCorp('HOJEONG', null)).toBe('HOJEONG')
    expect(resolveCorp('KJFARM', 'KJFARM')).toBe('KJFARM')
  })

  it('파일에 없으면 고른 계좌를 쓴다', () => {
    expect(resolveCorp(null, 'KJFARM')).toBe('KJFARM')
  })

  it('둘이 다르거나 둘 다 없으면 BAD_FILE', () => {
    expect(codeOf(() => resolveCorp('HOJEONG', 'KJFARM'))).toBe('BAD_FILE')
    expect(codeOf(() => resolveCorp(null, null))).toBe('BAD_FILE')
  })
})

describe('toIngestRows', () => {
  it('지문을 만들고 잔액은 버린다', () => {
    const deposit = {
      txAt: new Date('2027-02-01T12:34:39+09:00'),
      amountKrw: 100_000,
      depositor: '홍길동27',
      bankMemo: '타행이체',
      balanceKrw: 1_234_567,
    }

    const [row] = toIngestRows('HOJEONG', [deposit])

    expect(row).toEqual({
      txAt: deposit.txAt,
      amountKrw: 100_000,
      depositor: '홍길동27',
      bankMemo: '타행이체',
      rowKey: rowKeyOf({ corp: 'HOJEONG', ...deposit }),
    })
    expect(row).not.toHaveProperty('balanceKrw')
    // 자동 조회가 만든 지문과 같다 (scripts/bank-check/row-key-vectors.json 의 첫 줄)
    expect(row.rowKey).toBe(
      '915104c4457e04e89147f032aaf715895de209a2fa1ff60c08976b88a9dace78'
    )
  })
})
```

- [x] **Step 3: 테스트가 실패하는지 확인**

Run: `pnpm vitest run tests/unit/bank-excel.test.ts`
Expected: FAIL. `@/lib/bank/excel`을 찾지 못한다.

- [x] **Step 4: 구현**

`lib/bank/excel.ts` (새 파일):

```ts
/**
 * 농협 거래내역 엑셀 읽기 (파일 올리기용, 예비 수단).
 *
 * 원본 파일(myexcel.xls)을 아직 보지 못했다. 그래서 열 위치를 정해 두지 않고
 * 머리글 이름으로 찾는다. 파일 형식도 정해 두지 않는다: xls, xlsx, 그리고 이름만
 * xls 인 HTML 표나 CSV 를 모두 받는다. 원본을 받으면 열 이름과 형식을 확정한다.
 *
 * 입금 줄만 읽는다. 출금 줄과 합계 줄은 버린다. 잔액은 지문을 만들 때만 쓴다.
 *
 * 참고: docs/02-design/features/site-renewal-2027.design.md 7.3
 */
import * as XLSX from 'xlsx'

import type { IngestRow } from '@/lib/bank/ingest'
import { rowKeyOf } from '@/lib/bank/row-key'
import { CORP_KEYS, CORPS, type CorpKey } from '@/lib/corps'
import { DomainError } from '@/lib/errors'

export type Cell = string | number | boolean | Date | null | undefined
export type Grid = Cell[][]

export interface ParsedDeposit {
  txAt: Date
  amountKrw: number
  /** 거래기록사항 */
  depositor: string
  /** 거래내용 */
  bankMemo: string | null
  /** 거래 후 잔액. 지문에만 쓴다 */
  balanceKrw: number
}

export interface ParsedBankFile {
  /** 파일에서 찾은 계좌의 법인. 못 찾았으면 null */
  corp: CorpKey | null
  deposits: ParsedDeposit[]
  /** 입금 줄인데 일시나 잔액을 읽지 못해 버린 줄 수 */
  skipped: number
}

/** 머리글 이름. 공백과 '(원)'을 지운 뒤 비교한다 */
const HEADER_ALIASES = {
  dateTime: ['거래일시'],
  date: ['거래일자', '거래일'],
  time: ['거래시간', '거래시각'],
  deposit: ['입금금액', '입금액'],
  balance: ['거래후잔액', '잔액'],
  depositor: ['거래기록사항', '기록사항'],
  memo: ['거래내용'],
} as const

type Column = keyof typeof HEADER_ALIASES
type Columns = Partial<Record<Column, number>>

/** 머리글은 파일 앞쪽에 있다 */
const HEADER_SEARCH_ROWS = 40

const NOT_A_STATEMENT =
  '거래내역 표를 찾지 못했습니다. 거래일시, 입금금액, 거래기록사항 머리글이 있는 농협 거래내역 파일인지 확인해 주세요.'
const NO_BALANCE =
  "'거래 후 잔액' 열을 찾지 못했습니다. 잔액이 들어 있는 거래내역 파일을 올려 주세요."
const NO_READABLE_ROW =
  '입금 줄의 거래 일시나 잔액을 읽지 못했습니다. 농협에서 내려받은 파일을 그대로 올려 주세요.'

/* ─────────────────────────────────────────────────────────
 * 파일 → 줄·칸 배열
 * ─────────────────────────────────────────────────────── */

/** 엑셀 파일은 ZIP(PK)이나 OLE(D0 CF)로 시작한다. 아니면 글자로 된 파일이다 */
function isBinaryWorkbook(bytes: Uint8Array): boolean {
  return (
    (bytes[0] === 0x50 && bytes[1] === 0x4b) ||
    (bytes[0] === 0xd0 && bytes[1] === 0xcf)
  )
}

/** HTML 표나 CSV 의 글자를 푼다. UTF-8 이 아니면 EUC-KR 로 본다 */
function decodeText(bytes: Uint8Array): string {
  if (bytes[0] === 0xff && bytes[1] === 0xfe) {
    return new TextDecoder('utf-16le').decode(bytes)
  }
  try {
    return new TextDecoder('utf-8', { fatal: true }).decode(bytes)
  } catch {
    return new TextDecoder('euc-kr').decode(bytes)
  }
}

/** 첫 시트를 줄·칸 배열로 읽는다. 숫자 칸은 숫자로, 글자 칸은 글자로 온다 */
export function readGrid(bytes: Uint8Array): Grid {
  let workbook: XLSX.WorkBook
  try {
    workbook = isBinaryWorkbook(bytes)
      ? XLSX.read(bytes, { type: 'array' })
      : // raw: 글자를 날짜나 숫자로 바꾸지 않고 그대로 둔다
        XLSX.read(decodeText(bytes), { type: 'string', raw: true })
  } catch {
    throw new DomainError('BAD_FILE')
  }
  const sheet = workbook.Sheets[workbook.SheetNames[0]]
  if (!sheet) throw new DomainError('BAD_FILE')
  return XLSX.utils.sheet_to_json<Cell[]>(sheet, {
    header: 1,
    raw: true,
    defval: '',
  })
}

/* ─────────────────────────────────────────────────────────
 * 줄·칸 배열 → 입금 줄
 * ─────────────────────────────────────────────────────── */

function textOf(cell: Cell): string {
  return cell === null || cell === undefined ? '' : String(cell).trim()
}

function headerKey(cell: Cell): string {
  return textOf(cell)
    .normalize('NFKC')
    .replace(/\(.*?\)/g, '')
    .replace(/\s+/g, '')
}

function findHeader(grid: Grid): { rowIndex: number; columns: Columns } | null {
  const limit = Math.min(grid.length, HEADER_SEARCH_ROWS)
  for (let rowIndex = 0; rowIndex < limit; rowIndex++) {
    const keys = (grid[rowIndex] ?? []).map(headerKey)
    const columns: Columns = {}
    for (const name of Object.keys(HEADER_ALIASES) as Column[]) {
      const aliases: readonly string[] = HEADER_ALIASES[name]
      const at = keys.findIndex((key) => aliases.includes(key))
      if (at >= 0) columns[name] = at
    }
    const hasWhen = columns.dateTime !== undefined || columns.date !== undefined
    if (hasWhen && columns.deposit !== undefined && columns.depositor !== undefined) {
      return { rowIndex, columns }
    }
  }
  return null
}

/** 머리글 위쪽(계좌 정보가 적힌 곳)에서 계좌번호를 찾는다. 둘 다 있거나 없으면 null */
function corpOf(heading: Grid): CorpKey | null {
  const found = new Set<CorpKey>()
  for (const row of heading) {
    for (const cell of row) {
      const digits = textOf(cell).replace(/\D/g, '')
      for (const key of CORP_KEYS) {
        if (digits.includes(CORPS[key].account.replace(/\D/g, ''))) found.add(key)
      }
    }
  }
  return found.size === 1 ? [...found][0] : null
}

function amountOf(cell: Cell): number | null {
  if (typeof cell === 'number') return Number.isFinite(cell) ? Math.round(cell) : null
  const text = textOf(cell).replace(/[,\s원]/g, '')
  return /^-?\d+$/.test(text) ? Number(text) : null
}

const pad = (value: string | number) => String(value).padStart(2, '0')

/**
 * 엑셀 날짜 번호(1900 기준)를 벽시계 시각으로 푼다.
 * 정수 부분이 날짜, 소수 부분이 하루 중의 시각이다. 초 단위로 맞춘다.
 */
function serialParts(serial: number): { ymd: string; hms: string } {
  const seconds = Math.round((serial - 25569) * 86_400)
  const iso = new Date(seconds * 1000).toISOString()
  return { ymd: iso.slice(0, 10), hms: iso.slice(11, 19) }
}

/** 'YYYY-MM-DD'. 읽지 못하면 null */
function ymdOf(cell: Cell): string | null {
  if (typeof cell === 'number') return cell >= 1 ? serialParts(cell).ymd : null
  const text = textOf(cell)
  const match =
    /(\d{4})\s*[./-]\s*(\d{1,2})\s*[./-]\s*(\d{1,2})/.exec(text) ??
    /^(\d{4})(\d{2})(\d{2})(?!\d)/.exec(text)
  return match ? `${match[1]}-${pad(match[2])}-${pad(match[3])}` : null
}

/** 'HH:mm:ss'. 읽지 못하면 null */
function hmsOf(cell: Cell): string | null {
  if (typeof cell === 'number') return serialParts(cell).hms
  const match = /(\d{1,2}):(\d{2})(?::(\d{2}))?/.exec(textOf(cell))
  return match ? `${pad(match[1])}:${match[2]}:${match[3] ?? '00'}` : null
}

/** 날짜 칸에 시각이 함께 들어 있으면 그 시각. 날짜만 있는 날짜 번호(정수)는 시각이 없는 것이다 */
function hmsInDateCell(cell: Cell): string | null {
  if (typeof cell === 'number' && Number.isInteger(cell)) return null
  return hmsOf(cell)
}

/**
 * 날짜와 시각. 한 칸에 함께 있거나(거래일시, 또는 빠른조회 화면처럼 '거래일자' 칸에
 * 시각까지) 두 칸(거래일자, 거래시간)에 나뉘어 있다. 시각 열이 있으면 그것을 먼저 쓴다.
 */
function whenOf(row: Cell[], columns: Columns): { ymd: string | null; hms: string | null } {
  const at = columns.dateTime ?? columns.date
  const cell = at === undefined ? undefined : row[at]
  const ymd = ymdOf(cell)
  const timed = columns.time === undefined ? null : hmsOf(row[columns.time])
  return { ymd, hms: timed ?? hmsInDateCell(cell) }
}

export function parseBankGrid(grid: Grid): ParsedBankFile {
  const header = findHeader(grid)
  if (!header) throw new DomainError('BAD_FILE', NOT_A_STATEMENT)
  const { columns } = header
  if (columns.balance === undefined) throw new DomainError('BAD_FILE', NO_BALANCE)
  const depositAt = columns.deposit as number
  const depositorAt = columns.depositor as number

  const deposits: ParsedDeposit[] = []
  let skipped = 0
  for (const row of grid.slice(header.rowIndex + 1)) {
    const amountKrw = amountOf(row[depositAt])
    // 출금 줄, 빈 줄
    if (amountKrw === null || amountKrw <= 0) continue
    const { ymd, hms } = whenOf(row, columns)
    // 날짜가 없으면 거래 줄이 아니다 (합계 줄 등)
    if (!ymd) continue

    const txAt = hms ? new Date(`${ymd}T${hms}+09:00`) : null
    const balanceKrw = amountOf(row[columns.balance])
    if (!txAt || Number.isNaN(txAt.getTime()) || balanceKrw === null) {
      skipped += 1
      continue
    }
    deposits.push({
      txAt,
      amountKrw,
      depositor: textOf(row[depositorAt]),
      bankMemo:
        columns.memo === undefined ? null : textOf(row[columns.memo]) || null,
      balanceKrw,
    })
  }
  if (deposits.length === 0 && skipped > 0) {
    throw new DomainError('BAD_FILE', NO_READABLE_ROW)
  }

  return { corp: corpOf(grid.slice(0, header.rowIndex)), deposits, skipped }
}

export function parseBankFile(bytes: Uint8Array): ParsedBankFile {
  return parseBankGrid(readGrid(bytes))
}

/** 어느 계좌의 파일인지 정한다. 파일에서 찾은 것과 화면에서 고른 것이 다르면 받지 않는다 */
export function resolveCorp(
  detected: CorpKey | null,
  chosen: CorpKey | null
): CorpKey {
  if (detected && chosen && detected !== chosen) {
    throw new DomainError(
      'BAD_FILE',
      '파일에 적힌 계좌와 고른 계좌가 다릅니다. 계좌를 다시 확인해 주세요.'
    )
  }
  const corp = detected ?? chosen
  if (!corp) {
    throw new DomainError(
      'BAD_FILE',
      '파일에서 계좌번호를 찾지 못했습니다. 어느 계좌의 파일인지 골라 주세요.'
    )
  }
  return corp
}

/** 지문을 만들고 잔액을 버린다. 자동 조회(nightly.py)와 같은 지문이 나온다 */
export function toIngestRows(
  corp: CorpKey,
  deposits: readonly ParsedDeposit[]
): IngestRow[] {
  return deposits.map(({ balanceKrw, ...deposit }) => ({
    ...deposit,
    rowKey: rowKeyOf({ corp, ...deposit, balanceKrw }),
  }))
}
```

- [x] **Step 5: 테스트 통과 확인**

Run: `pnpm vitest run tests/unit/bank-excel.test.ts`
Expected: PASS

Run: `pnpm typecheck`
Expected: 오류 없음

---

### Task 7: 어드민 API (파일 올리기, 신청 연결, 무관한 입금, 일괄 해제, 되살리기)

라우트는 인증, 입력 검증, 함수 호출, 오류 변환만 한다. 회원 세션으로 부르면 401인 것을 테스트로 고정한다.

**Files:**
- Create: `app/api/admin/bank/upload/route.ts`, `app/api/admin/bank/transactions/[id]/link/route.ts`, `app/api/admin/bank/transactions/[id]/ignore/route.ts`, `app/api/admin/applications/release-overdue/route.ts`, `app/api/admin/applications/[id]/revive/route.ts`, `tests/auth/admin-bank-api.test.ts`

**Interfaces:**
- Consumes: `requireAdmin`(`lib/admin-guard.ts`), `parseBody`, `errorJson`, `errorResponse`(`lib/api.ts`), `parseBankFile`, `resolveCorp`, `toIngestRows`(작업 6), `ingestDeposits`(작업 3), `linkTransaction`, `ignoreTransaction`, `releaseOverdue`, `reviveApplication`(작업 4), `linkBodySchema`, `releaseBodySchema`(작업 1)
- Produces:
  - `POST /api/admin/bank/upload` — `multipart/form-data`: `file`, `corp`(`''` | `'HOJEONG'` | `'KJFARM'`). 200 `{ corp, skipped, received, new, matched, unmatched, rematched, done }`
  - `POST /api/admin/bank/transactions/[id]/link` — `{ applicationId }` → 200 `{ plotNumber, revived }`
  - `POST /api/admin/bank/transactions/[id]/ignore` — 본문 없음 → 200 `{ ok: true }`
  - `POST /api/admin/applications/release-overdue` — `{ applicationIds }` → 200 `{ released: number[], skipped: number }`
  - `POST /api/admin/applications/[id]/revive` — 본문 없음 → 200 `{ plotNumber }`

- [x] **Step 1: 실패하는 테스트 작성**

`tests/auth/admin-bank-api.test.ts` (새 파일):

```ts
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { eq } from 'drizzle-orm'
import * as XLSX from 'xlsx'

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

import { POST as reviveRoute } from '@/app/api/admin/applications/[id]/revive/route'
import { POST as releaseRoute } from '@/app/api/admin/applications/release-overdue/route'
import { POST as ignoreRoute } from '@/app/api/admin/bank/transactions/[id]/ignore/route'
import { POST as linkRoute } from '@/app/api/admin/bank/transactions/[id]/link/route'
import { POST as uploadRoute } from '@/app/api/admin/bank/upload/route'
import { applications, bankSyncs, bankTransactions, plots, settings } from '@/db/schema'
import {
  applyAs,
  depositRow,
  ingestAt,
  seedScenario,
  syncBoth,
} from '@/tests/helpers/bank-scenario'
import {
  ADMIN_SESSION_COOKIE,
  MEMBER_SESSION_COOKIE,
  sessionCookie,
} from '@/tests/helpers/session-cookie'
import { createTestDb } from '@/tests/helpers/test-db'

type Ctx = Awaited<ReturnType<typeof createTestDb>>

const DAY_MS = 24 * 60 * 60 * 1000
const BASE = 'http://localhost:3000'

function post(path: string, body?: unknown): Request {
  return new Request(`${BASE}${path}`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: body === undefined ? undefined : JSON.stringify(body),
  })
}

const idOf = (id: string) => ({ params: Promise.resolve({ id }) })

/** 농협 파일을 흉내 낸 엑셀. account 가 있으면 머리글 위에 계좌번호를 적는다 */
function statement(
  rows: (string | number)[][],
  account: string | null = '351-1404-1415-83'
): Uint8Array {
  const sheet = XLSX.utils.aoa_to_sheet([
    ['거래내역조회'],
    account ? ['계좌번호', account] : ['계좌번호', '351-****-****-**'],
    ['거래일시', '출금금액', '입금금액', '거래후잔액', '거래내용', '거래기록사항'],
    ...rows,
  ])
  const workbook = XLSX.utils.book_new()
  XLSX.utils.book_append_sheet(workbook, sheet, '거래내역')
  return new Uint8Array(XLSX.write(workbook, { bookType: 'biff8', type: 'buffer' }))
}

function upload(bytes: Uint8Array | null, corp = ''): Request {
  const form = new FormData()
  if (bytes) form.set('file', new File([new Uint8Array(bytes)], 'myexcel.xls'))
  form.set('corp', corp)
  return new Request(`${BASE}/api/admin/bank/upload`, { method: 'POST', body: form })
}

describe('어드민 입금 대조 API', () => {
  let ctx: Ctx
  /** 호정 구획 */
  let plot: number

  async function loginAsAdmin() {
    h.cookie = await sessionCookie(ADMIN_SESSION_COOKIE, { role: 'admin' })
  }

  beforeEach(async () => {
    ctx = await createTestDb()
    h.db = ctx.db
    h.cookie = ''
    plot = (await seedScenario(ctx.db)).hojeong[0]
    // 라우트는 지금 시각으로 판정한다. 접수 시작을 지난 때로 둔다
    await ctx.db
      .update(settings)
      .set({ value: '2020-01-01T00:00:00+09:00' })
      .where(eq(settings.key, 'RECRUITMENT_OPENS_AT'))
    vi.spyOn(console, 'error').mockImplementation(() => {})
  })

  afterEach(() => {
    vi.restoreAllMocks()
    ctx.close()
  })

  const appById = async (id: string) => {
    const row = await ctx.db
      .select()
      .from(applications)
      .where(eq(applications.id, id))
      .get()
    if (!row) throw new Error(`신청 ${id} 없음`)
    return row
  }
  const statusOfPlot = async (plotNumber: number) =>
    (await ctx.db.select().from(plots).where(eq(plots.plotNumber, plotNumber)).get())
      ?.status
  const bankRows = () => ctx.db.select().from(bankTransactions).all()

  /** 닷새 전에 신청해 기한이 지난 신청 */
  const applyOverdue = (n = 1, plotNumber = plot, name = '홍길동') =>
    applyAs(ctx.db, n, plotNumber, name, new Date(Date.now() - 5 * DAY_MS))

  describe('어드민이 아니면 401', () => {
    const calls: [string, () => Promise<Response>][] = [
      ['파일 올리기', () => uploadRoute(upload(statement([])))],
      [
        '신청 연결',
        () =>
          linkRoute(
            post('/api/admin/bank/transactions/tx-1/link', { applicationId: 'a' }),
            idOf('tx-1')
          ),
      ],
      [
        '무관한 입금',
        () => ignoreRoute(post('/api/admin/bank/transactions/tx-1/ignore'), idOf('tx-1')),
      ],
      [
        '일괄 해제',
        () =>
          releaseRoute(
            post('/api/admin/applications/release-overdue', { applicationIds: ['a'] })
          ),
      ],
      [
        '되살리기',
        () => reviveRoute(post('/api/admin/applications/a/revive'), idOf('a')),
      ],
    ]

    it.each(calls)('%s: 쿠키가 없으면 401', async (_name, call) => {
      const res = await call()
      expect(res.status).toBe(401)
      expect((await res.json()).error.code).toBe('UNAUTHORIZED')
    })

    it.each(calls)('%s: 회원 쿠키로는 401', async (_name, call) => {
      h.cookie = await sessionCookie(MEMBER_SESSION_COOKIE, {
        role: 'member',
        userId: 'user-1',
      })
      expect((await call()).status).toBe(401)
    })

    it('회원 쿠키로 일괄 해제를 불러도 신청은 그대로다', async () => {
      const { applicationId } = await applyOverdue()
      await syncBoth(ctx.db, new Date())
      h.cookie = await sessionCookie(MEMBER_SESSION_COOKIE, {
        role: 'member',
        userId: 'user-1',
      })

      const res = await releaseRoute(
        post('/api/admin/applications/release-overdue', {
          applicationIds: [applicationId],
        })
      )

      expect(res.status).toBe(401)
      expect((await appById(applicationId)).status).toBe('PENDING_PAYMENT')
    })
  })

  describe('POST /api/admin/bank/upload', () => {
    it('파일의 입금으로 신청을 확정한다', async () => {
      const { applicationId } = await applyOverdue()
      await loginAsAdmin()

      const res = await uploadRoute(
        upload(
          statement([
            ['2027/02/01 09:00:00', 50000, '', 900000, '인터넷뱅킹', '비료구입'],
            ['2027/02/01 12:34:39', '', 100000, 1000000, '타행이체', `홍길동${plot}`],
          ])
        )
      )

      expect(res.status).toBe(200)
      expect(await res.json()).toEqual({
        corp: 'HOJEONG',
        skipped: 0,
        received: 1,
        new: 1,
        matched: 1,
        unmatched: 0,
        rematched: 0,
        done: true,
      })
      expect((await appById(applicationId)).status).toBe('CONFIRMED')
      const [row] = await bankRows()
      expect(row).toMatchObject({ corp: 'HOJEONG', source: 'FILE_UPLOAD' })
      const [sync] = await ctx.db.select().from(bankSyncs).all()
      expect(sync).toMatchObject({ corp: 'HOJEONG', status: 'OK', source: 'FILE_UPLOAD' })
    })

    it('같은 파일을 다시 올려도 이미 처리한 입금은 건너뛴다', async () => {
      await loginAsAdmin()
      const file = statement([
        ['2027/02/01 12:34:39', '', 35000, 1000000, '타행이체', '퇴비대금'],
      ])

      await uploadRoute(upload(file))
      const again = await uploadRoute(upload(file))

      expect((await again.json()).new).toBe(0)
      expect(await bankRows()).toHaveLength(1)
    })

    it('파일에 계좌번호가 없으면 고른 계좌로 넣는다', async () => {
      await loginAsAdmin()
      const file = statement(
        [['2027/02/01 12:34:39', '', 35000, 1000000, '타행이체', '퇴비대금']],
        null
      )

      const missing = await uploadRoute(upload(file))
      expect(missing.status).toBe(400)
      expect((await missing.json()).error.code).toBe('BAD_FILE')

      const chosen = await uploadRoute(upload(file, 'KJFARM'))
      expect(chosen.status).toBe(200)
      expect((await chosen.json()).corp).toBe('KJFARM')
      expect((await bankRows())[0].corp).toBe('KJFARM')
    })

    it('파일의 계좌와 고른 계좌가 다르면 받지 않는다', async () => {
      await loginAsAdmin()

      const res = await uploadRoute(upload(statement([]), 'KJFARM'))

      expect(res.status).toBe(400)
      expect((await res.json()).error.message).toContain('다릅니다')
    })

    it('파일이 없거나 거래내역이 아니면 400', async () => {
      await loginAsAdmin()

      expect((await uploadRoute(upload(null))).status).toBe(400)
      const garbage = await uploadRoute(upload(new TextEncoder().encode('안녕하세요')))
      expect(garbage.status).toBe(400)
      expect((await garbage.json()).error.code).toBe('BAD_FILE')
      expect(await bankRows()).toHaveLength(0)
    })

    it('5MB를 넘는 파일은 413', async () => {
      await loginAsAdmin()

      const res = await uploadRoute(upload(new Uint8Array(5 * 1024 * 1024 + 1)))

      expect(res.status).toBe(413)
    })
  })

  describe('POST /api/admin/bank/transactions/[id]/link, ignore', () => {
    it('미매칭 입금을 신청에 연결하면 확정된다', async () => {
      const { applicationId } = await applyOverdue()
      await ingestAt(ctx.db, 'HOJEONG', [depositRow('박철수')], new Date())
      const [row] = await bankRows()
      await loginAsAdmin()

      const res = await linkRoute(
        post(`/api/admin/bank/transactions/${row.id}/link`, { applicationId }),
        idOf(row.id)
      )

      expect(res.status).toBe(200)
      expect(await res.json()).toEqual({ plotNumber: plot, revived: false })
      expect((await appById(applicationId)).status).toBe('CONFIRMED')
    })

    it('이미 처리한 입금이면 409, 본문이 틀리면 400, 없는 입금이면 404', async () => {
      const { applicationId } = await applyOverdue()
      await ingestAt(ctx.db, 'HOJEONG', [depositRow(`홍길동${plot}`)], new Date())
      const [row] = await bankRows()
      await loginAsAdmin()

      const handled = await linkRoute(
        post(`/api/admin/bank/transactions/${row.id}/link`, { applicationId }),
        idOf(row.id)
      )
      expect(handled.status).toBe(409)
      expect((await handled.json()).error.code).toBe('TX_ALREADY_HANDLED')

      const bad = await linkRoute(
        post(`/api/admin/bank/transactions/${row.id}/link`, {}),
        idOf(row.id)
      )
      expect(bad.status).toBe(400)

      const missing = await linkRoute(
        post('/api/admin/bank/transactions/none/link', { applicationId }),
        idOf('none')
      )
      expect(missing.status).toBe(404)
    })

    it('무관한 입금으로 표시한다', async () => {
      await ingestAt(ctx.db, 'HOJEONG', [depositRow('퇴비대금')], new Date())
      const [row] = await bankRows()
      await loginAsAdmin()

      const res = await ignoreRoute(
        post(`/api/admin/bank/transactions/${row.id}/ignore`),
        idOf(row.id)
      )

      expect(res.status).toBe(200)
      expect(await res.json()).toEqual({ ok: true })
      expect((await bankRows())[0].matchStatus).toBe('IGNORED')

      const again = await ignoreRoute(
        post(`/api/admin/bank/transactions/${row.id}/ignore`),
        idOf(row.id)
      )
      expect(again.status).toBe(409)
    })
  })

  describe('POST /api/admin/applications/release-overdue, [id]/revive', () => {
    it('반영 전에는 해제되지 않고, 두 계좌가 반영된 뒤에 해제된다', async () => {
      const { applicationId } = await applyOverdue()
      await loginAsAdmin()
      const call = () =>
        releaseRoute(
          post('/api/admin/applications/release-overdue', {
            applicationIds: [applicationId],
          })
        )

      const before = await call()
      expect(before.status).toBe(200)
      expect(await before.json()).toEqual({ released: [], skipped: 1 })
      expect(await statusOfPlot(plot)).toBe('HELD')

      await syncBoth(ctx.db, new Date())
      const after = await call()
      expect(await after.json()).toEqual({ released: [plot], skipped: 0 })
      expect((await appById(applicationId)).status).toBe('RELEASED')
      expect(await statusOfPlot(plot)).toBe('AVAILABLE')
    })

    it('신청 ID가 없으면 400', async () => {
      await loginAsAdmin()

      const res = await releaseRoute(
        post('/api/admin/applications/release-overdue', { applicationIds: [] })
      )

      expect(res.status).toBe(400)
    })

    it('해제된 신청을 되살린다', async () => {
      const { applicationId } = await applyOverdue()
      await syncBoth(ctx.db, new Date())
      await loginAsAdmin()
      await releaseRoute(
        post('/api/admin/applications/release-overdue', {
          applicationIds: [applicationId],
        })
      )

      const res = await reviveRoute(
        post(`/api/admin/applications/${applicationId}/revive`),
        idOf(applicationId)
      )

      expect(res.status).toBe(200)
      expect(await res.json()).toEqual({ plotNumber: plot })
      expect((await appById(applicationId)).status).toBe('CONFIRMED')
      expect(await statusOfPlot(plot)).toBe('CONFIRMED')

      const again = await reviveRoute(
        post(`/api/admin/applications/${applicationId}/revive`),
        idOf(applicationId)
      )
      expect(again.status).toBe(409)
      expect((await again.json()).error.code).toBe('NOT_RELEASED')
    })
  })
})
```

- [x] **Step 2: 테스트가 실패하는지 확인**

Run: `pnpm vitest run tests/auth/admin-bank-api.test.ts`
Expected: FAIL. 라우트 파일을 찾지 못한다.

- [x] **Step 3: 구현**

`app/api/admin/bank/upload/route.ts` (새 파일):

```ts
/**
 * POST /api/admin/bank/upload — 농협 거래내역 엑셀 파일 올리기 (어드민)
 * multipart/form-data: file(파일 1개), corp('' | 'HOJEONG' | 'KJFARM')
 *
 * 자동 조회가 멈춘 날의 예비 수단이다. 자동 조회와 같은 대조를 탄다.
 * 계좌는 파일에서 찾고, 못 찾으면 화면에서 고른 것을 쓴다.
 * 올린 시각까지 반영된 것으로 본다 (방금 내려받은 파일을 올린다).
 *
 * 200 { corp, skipped, received, new, matched, unmatched, rematched, done }
 * done 이 false 면 같은 파일을 다시 올린다 (이미 넣은 입금은 건너뛴다).
 */
import { NextResponse } from 'next/server'

import { requireAdmin } from '@/lib/admin-guard'
import { errorJson, errorResponse } from '@/lib/api'
import { parseBankFile, resolveCorp, toIngestRows } from '@/lib/bank/excel'
import { ingestDeposits } from '@/lib/bank/ingest'
import { CORP_KEYS } from '@/lib/corps'
import { db } from '@/lib/db'

export const dynamic = 'force-dynamic'

const MAX_FILE_BYTES = 5 * 1024 * 1024

export async function POST(req: Request) {
  const guard = await requireAdmin()
  if (guard instanceof NextResponse) return guard

  let form: FormData
  try {
    form = await req.formData()
  } catch {
    return errorJson('VALIDATION_FAILED', '잘못된 요청 형식입니다.')
  }
  const file = form.get('file')
  if (!(file instanceof File) || file.size === 0) {
    return errorJson('BAD_FILE', '파일을 골라 주세요.')
  }
  if (file.size > MAX_FILE_BYTES) {
    return errorJson('PAYLOAD_TOO_LARGE', '파일이 너무 큽니다. 5MB까지 올릴 수 있습니다.')
  }
  const chosen = CORP_KEYS.find((key) => key === form.get('corp')) ?? null

  try {
    const parsed = parseBankFile(new Uint8Array(await file.arrayBuffer()))
    const corp = resolveCorp(parsed.corp, chosen)
    const result = await ingestDeposits(db, {
      corp,
      source: 'FILE_UPLOAD',
      status: 'OK',
      fetchedAt: new Date(),
      rows: toIngestRows(corp, parsed.deposits),
    })
    return NextResponse.json({ corp, skipped: parsed.skipped, ...result })
  } catch (error) {
    return errorResponse(error)
  }
}
```

`app/api/admin/bank/transactions/[id]/link/route.ts` (새 파일):

```ts
/**
 * POST /api/admin/bank/transactions/[id]/link — 미매칭 입금을 신청에 연결 (어드민)
 * Body: { applicationId }
 *
 * 입금 대기 신청이면 확정하고, 기한이 지나 해제된 신청이면 되살린다.
 * 200 { plotNumber, revived }
 */
import { NextResponse } from 'next/server'

import { requireAdmin } from '@/lib/admin-guard'
import { errorResponse, parseBody } from '@/lib/api'
import { linkTransaction } from '@/lib/bank/reconcile'
import { db } from '@/lib/db'
import { linkBodySchema } from '@/lib/schemas/bank'

export const dynamic = 'force-dynamic'

export async function POST(
  req: Request,
  ctx: { params: Promise<{ id: string }> }
) {
  const guard = await requireAdmin()
  if (guard instanceof NextResponse) return guard

  const { id } = await ctx.params
  const input = await parseBody(req, linkBodySchema)
  if (input instanceof NextResponse) return input

  try {
    const result = await linkTransaction(db, {
      transactionId: id,
      applicationId: input.applicationId,
    })
    return NextResponse.json(result)
  } catch (error) {
    return errorResponse(error)
  }
}
```

`app/api/admin/bank/transactions/[id]/ignore/route.ts` (새 파일):

```ts
/**
 * POST /api/admin/bank/transactions/[id]/ignore — 분양과 무관한 입금으로 표시 (어드민)
 *
 * 퇴비 대금처럼 신청과 상관없는 입금이다. 목록에서 빠지고 다시 대조하지 않는다.
 * 200 { ok: true }
 */
import { NextResponse } from 'next/server'

import { requireAdmin } from '@/lib/admin-guard'
import { errorResponse } from '@/lib/api'
import { ignoreTransaction } from '@/lib/bank/reconcile'
import { db } from '@/lib/db'

export const dynamic = 'force-dynamic'

export async function POST(
  _req: Request,
  ctx: { params: Promise<{ id: string }> }
) {
  const guard = await requireAdmin()
  if (guard instanceof NextResponse) return guard

  const { id } = await ctx.params
  try {
    await ignoreTransaction(db, id)
    return NextResponse.json({ ok: true })
  } catch (error) {
    return errorResponse(error)
  }
}
```

`app/api/admin/applications/release-overdue/route.ts` (새 파일):

```ts
/**
 * POST /api/admin/applications/release-overdue — 기한 지난 미입금 일괄 해제 (어드민)
 * Body: { applicationIds }  화면에 보인 신청들
 *
 * 그중 지금도 조건이 맞는 것만 푼다: 입금 대기, 기한 지남, 두 계좌가 모두 그 기한
 * 뒤에 반영됨, 처리 안 된 입금의 후보가 아님.
 * 200 { released: [구획 번호], skipped }
 */
import { NextResponse } from 'next/server'

import { requireAdmin } from '@/lib/admin-guard'
import { errorResponse, parseBody } from '@/lib/api'
import { releaseOverdue } from '@/lib/bank/reconcile'
import { db } from '@/lib/db'
import { releaseBodySchema } from '@/lib/schemas/bank'

export const dynamic = 'force-dynamic'

export async function POST(req: Request) {
  const guard = await requireAdmin()
  if (guard instanceof NextResponse) return guard

  const input = await parseBody(req, releaseBodySchema)
  if (input instanceof NextResponse) return input

  try {
    return NextResponse.json(await releaseOverdue(db, input.applicationIds))
  } catch (error) {
    return errorResponse(error)
  }
}
```

`app/api/admin/applications/[id]/revive/route.ts` (새 파일):

```ts
/**
 * POST /api/admin/applications/[id]/revive — 해제된 신청을 되살려 확정 (어드민)
 *
 * 해제 뒤 늦게 입금했고 자리가 아직 비어 있을 때 쓴다.
 * 입금 행이 미매칭 목록에 있으면 그 입금의 '신청 연결'을 쓴다 (되살리기까지 한다).
 * 200 { plotNumber }
 */
import { NextResponse } from 'next/server'

import { requireAdmin } from '@/lib/admin-guard'
import { errorResponse } from '@/lib/api'
import { reviveApplication } from '@/lib/bank/reconcile'
import { db } from '@/lib/db'

export const dynamic = 'force-dynamic'

export async function POST(
  _req: Request,
  ctx: { params: Promise<{ id: string }> }
) {
  const guard = await requireAdmin()
  if (guard instanceof NextResponse) return guard

  const { id } = await ctx.params
  try {
    return NextResponse.json(await reviveApplication(db, id))
  } catch (error) {
    return errorResponse(error)
  }
}
```

- [x] **Step 4: 테스트 통과 확인**

Run: `pnpm vitest run tests/auth/admin-bank-api.test.ts`
Expected: PASS

Run: `pnpm test`
Expected: 전체 PASS

Run: `pnpm typecheck` 그리고 `pnpm lint`
Expected: 오류 없음

---

### Task 8: 어드민 '입금 대조' 화면 (`/admin/bank`)

설계서 7.3의 다섯 부분을 한 화면에 위에서 아래로 둔다: 반영 상태, 미매칭 입금, 다른 계좌 입금, 기한 지난 미입금, 파일 올리기.

**Files:**
- Create: `lib/bank/overview.ts`, `tests/db/bank-overview.test.ts`, `components/admin/admin-nav.ts`, `components/admin/bank/post.ts`, `components/admin/bank/BankUploadForm.tsx`, `components/admin/bank/OpenDepositList.tsx`, `components/admin/bank/OverdueReleaseList.tsx`, `app/admin/(panel)/bank/page.tsx`
- Modify: `components/admin/AdminSidebar.tsx`, `components/admin/AdminMobileNav.tsx`

**Interfaces:**
- Consumes: `loadMatchApplications`(작업 3), `lastOkFetchedAt`, `listOpenDeposits`, `heldByOpenDeposits`(작업 4), `candidatesFor`, `MatchApplication`(작업 2), `coveredUntilOf`, `overdueStateOf`, `OverdueState`(작업 2), 작업 7의 API 다섯 개
- Produces:
  - `lib/bank/overview.ts`:
    - `STALE_AFTER_MS`(26시간)
    - `interface SyncView { corp: CorpKey; lastOk: { fetchedAt: string; source: BankSource; received: number; newCount: number; matched: number; unmatched: number } | null; lastFailure: { fetchedAt: string; reason: string | null } | null; stale: boolean }`
    - `interface OpenDepositView { id: string; corp: CorpKey; txAt: string; amountKrw: number; depositor: string; bankMemo: string | null; status: 'UNMATCHED' | 'WRONG_ACCOUNT'; reason: BankMatchReason | null; candidates: MatchApplication[] }`
    - `interface OverdueView { id: string; plotNumber: number; corp: CorpKey; applicantName: string; applicantPhone: string; depositorName: string; altDepositorName: string | null; paymentDueAt: string; state: OverdueState }`
    - `interface BankOverview { syncs: SyncView[]; warnStale: boolean; unmatched: OpenDepositView[]; wrongAccount: OpenDepositView[]; overdue: OverdueView[]; linkable: MatchApplication[] }`
    - `getBankOverview(db: DbReader, now?: Date): Promise<BankOverview>` — 시각은 ISO 문자열이다(클라이언트 컴포넌트로 넘긴다)
  - `components/admin/admin-nav.ts`: `ADMIN_NAV: ReadonlyArray<{ href: string; label: string; Icon: LucideIcon }>`

- [x] **Step 1: 실패하는 테스트 작성**

`tests/db/bank-overview.test.ts` (새 파일):

```ts
import { afterEach, beforeEach, describe, expect, it } from 'vitest'

import { getBankOverview } from '@/lib/bank/overview'
import { releaseOverdue } from '@/lib/bank/reconcile'
import {
  APPLIED_AT,
  DUE_AT,
  NIGHT_1,
  NIGHT_3,
  NIGHT_4,
  applyAs,
  depositRow,
  ingestAt,
  seedScenario,
  syncBoth,
} from '@/tests/helpers/bank-scenario'
import { createTestDb } from '@/tests/helpers/test-db'

type Ctx = Awaited<ReturnType<typeof createTestDb>>

/** 접수 시작 전 */
const BEFORE_OPEN = new Date('2027-01-20T09:00:00+09:00')
const HOUR_MS = 60 * 60 * 1000

describe('getBankOverview', () => {
  let ctx: Ctx
  let h: number
  let h2: number
  let k: number

  beforeEach(async () => {
    ctx = await createTestDb()
    const scenario = await seedScenario(ctx.db)
    ;[h, h2] = scenario.hojeong
    ;[k] = scenario.kjfarm
  })

  afterEach(() => ctx.close())

  describe('반영 상태', () => {
    it('반영한 적이 없으면 두 계좌 모두 비어 있다', async () => {
      const overview = await getBankOverview(ctx.db, APPLIED_AT)

      expect(overview.syncs).toEqual([
        { corp: 'HOJEONG', lastOk: null, lastFailure: null, stale: true },
        { corp: 'KJFARM', lastOk: null, lastFailure: null, stale: true },
      ])
    })

    it('마지막 성공 반영의 시각과 건수를 보여 준다', async () => {
      await applyAs(ctx.db, 1, h)
      await ingestAt(ctx.db, 'HOJEONG', [depositRow(`홍길동${h}`), depositRow('퇴비대금')])

      const [hojeong] = (await getBankOverview(ctx.db, NIGHT_1)).syncs

      expect(hojeong).toEqual({
        corp: 'HOJEONG',
        lastOk: {
          fetchedAt: NIGHT_1.toISOString(),
          source: 'AUTO_FETCH',
          received: 2,
          newCount: 2,
          matched: 1,
          unmatched: 1,
        },
        lastFailure: null,
        stale: false,
      })
    })

    it('마지막 성공이 26시간을 넘으면 stale 이다', async () => {
      await syncBoth(ctx.db, NIGHT_1)

      const fresh = await getBankOverview(ctx.db, new Date(NIGHT_1.getTime() + 26 * HOUR_MS))
      const stale = await getBankOverview(
        ctx.db,
        new Date(NIGHT_1.getTime() + 26 * HOUR_MS + 1)
      )

      expect(fresh.syncs.map((s) => s.stale)).toEqual([false, false])
      expect(stale.syncs.map((s) => s.stale)).toEqual([true, true])
    })

    it('성공 뒤에 온 실패 보고를 사유와 함께 보여 주고, 다시 성공하면 지운다', async () => {
      await syncBoth(ctx.db, NIGHT_1)
      await ingestAt(ctx.db, 'KJFARM', [], NIGHT_3, {
        status: 'FAILED',
        reason: '조회 결과 표를 찾지 못함',
      })

      const failed = (await getBankOverview(ctx.db, NIGHT_3)).syncs[1]
      expect(failed.lastOk?.fetchedAt).toBe(NIGHT_1.toISOString())
      expect(failed.lastFailure).toEqual({
        fetchedAt: NIGHT_3.toISOString(),
        reason: '조회 결과 표를 찾지 못함',
      })

      await ingestAt(ctx.db, 'KJFARM', [], NIGHT_4)
      const recovered = (await getBankOverview(ctx.db, NIGHT_4)).syncs[1]
      expect(recovered.lastOk?.fetchedAt).toBe(NIGHT_4.toISOString())
      expect(recovered.lastFailure).toBeNull()
    })

    it('접수 중이거나 입금 대기 신청이 있을 때만 미반영을 경고한다', async () => {
      // 접수 시작 전이고 신청도 없다
      expect((await getBankOverview(ctx.db, BEFORE_OPEN)).warnStale).toBe(false)
      // 접수 중
      expect((await getBankOverview(ctx.db, APPLIED_AT)).warnStale).toBe(true)

      await syncBoth(ctx.db, NIGHT_1)
      expect((await getBankOverview(ctx.db, NIGHT_1)).warnStale).toBe(false)
      // 한 계좌만 끊겨도 경고한다
      await ingestAt(ctx.db, 'HOJEONG', [], NIGHT_3)
      expect((await getBankOverview(ctx.db, NIGHT_3)).warnStale).toBe(true)
    })
  })

  describe('처리할 입금', () => {
    it('미매칭과 다른 계좌 입금을 나누고 추정 후보를 붙인다', async () => {
      const first = await applyAs(ctx.db, 1, h)
      const second = await applyAs(ctx.db, 2, h2)
      const third = await applyAs(ctx.db, 3, k, '김영희')
      await ingestAt(ctx.db, 'HOJEONG', [
        depositRow('홍길동', { txAt: new Date('2027-02-02T09:00:00+09:00') }),
        depositRow('퇴비대금', {
          txAt: new Date('2027-02-02T10:00:00+09:00'),
          amountKrw: 35_000,
        }),
        depositRow(`김영희${k}`, { txAt: new Date('2027-02-02T11:00:00+09:00') }),
      ])

      const overview = await getBankOverview(ctx.db, NIGHT_1)

      expect(overview.unmatched).toHaveLength(2)
      const [ambiguous, unrelated] = overview.unmatched
      expect(ambiguous).toMatchObject({
        corp: 'HOJEONG',
        txAt: '2027-02-02T00:00:00.000Z',
        amountKrw: 100_000,
        depositor: '홍길동',
        bankMemo: '타행이체',
        status: 'UNMATCHED',
        reason: 'AMBIGUOUS',
      })
      expect(ambiguous.candidates.map((c) => c.id)).toEqual([
        first.applicationId,
        second.applicationId,
      ])
      expect(unrelated).toMatchObject({ reason: 'NO_CANDIDATE', candidates: [] })

      expect(overview.wrongAccount).toHaveLength(1)
      expect(overview.wrongAccount[0]).toMatchObject({
        status: 'WRONG_ACCOUNT',
        reason: null,
        depositor: `김영희${k}`,
      })
      expect(overview.wrongAccount[0].candidates.map((c) => c.id)).toEqual([
        third.applicationId,
      ])
    })

    it('확정했거나 무관하다고 표시한 입금은 나오지 않는다', async () => {
      await applyAs(ctx.db, 1, h)
      await ingestAt(ctx.db, 'HOJEONG', [depositRow(`홍길동${h}`)])

      const overview = await getBankOverview(ctx.db, NIGHT_1)

      expect(overview.unmatched).toEqual([])
      expect(overview.wrongAccount).toEqual([])
    })

    it('직접 찾아 연결할 신청에는 입금 대기와 해제된 신청만 있다', async () => {
      const pending = await applyAs(ctx.db, 1, h)
      await applyAs(ctx.db, 2, h2, '김영희')
      await ingestAt(ctx.db, 'HOJEONG', [depositRow(`김영희${h2}`)])

      const overview = await getBankOverview(ctx.db, NIGHT_1)

      expect(overview.linkable.map((a) => a.id)).toEqual([pending.applicationId])
      expect(overview.linkable[0]).toMatchObject({
        status: 'PENDING_PAYMENT',
        plotNumber: h,
        corp: 'HOJEONG',
        applicantName: '홍길동',
        depositorName: `홍길동${h}`,
      })
    })
  })

  describe('기한 지난 미입금', () => {
    it('기한 전에는 목록에 없다', async () => {
      await applyAs(ctx.db, 1, h)

      expect((await getBankOverview(ctx.db, NIGHT_1)).overdue).toEqual([])
    })

    it('두 계좌가 기한 뒤에 반영되기 전에는 반영 대기, 반영되면 해제 가능이다', async () => {
      const { applicationId } = await applyAs(ctx.db, 1, h)
      await syncBoth(ctx.db, NIGHT_1)

      const waiting = await getBankOverview(ctx.db, NIGHT_3)
      expect(waiting.overdue).toEqual([
        {
          id: applicationId,
          plotNumber: h,
          corp: 'HOJEONG',
          applicantName: '홍길동',
          applicantPhone: '01010000001',
          depositorName: `홍길동${h}`,
          altDepositorName: null,
          paymentDueAt: DUE_AT.toISOString(),
          state: 'WAITING_SYNC',
        },
      ])

      await syncBoth(ctx.db, NIGHT_3)
      const ready = await getBankOverview(ctx.db, NIGHT_4)
      expect(ready.overdue[0].state).toBe('RELEASABLE')
    })

    it('처리 안 된 입금의 후보면 입금 확인 필요로 나온다', async () => {
      await applyAs(ctx.db, 1, h)
      await ingestAt(
        ctx.db,
        'HOJEONG',
        [depositRow(`홍길동${h}`, { amountKrw: 10_000 })],
        NIGHT_3
      )
      await ingestAt(ctx.db, 'KJFARM', [], NIGHT_3)

      const overview = await getBankOverview(ctx.db, NIGHT_4)

      expect(overview.overdue[0].state).toBe('DEPOSIT_UNRESOLVED')
    })

    it('화면이 해제 가능이라고 한 신청은 실제로 해제된다', async () => {
      await applyAs(ctx.db, 1, h)
      await applyAs(ctx.db, 2, k, '김영희')
      await syncBoth(ctx.db, NIGHT_3)

      const overview = await getBankOverview(ctx.db, NIGHT_4)
      const ids = overview.overdue
        .filter((item) => item.state === 'RELEASABLE')
        .map((item) => item.id)
      const result = await releaseOverdue(ctx.db, ids, NIGHT_4)

      expect(result).toEqual({ released: [h, k].sort((a, b) => a - b), skipped: 0 })
      expect((await getBankOverview(ctx.db, NIGHT_4)).overdue).toEqual([])
    })
  })
})
```

- [x] **Step 2: 테스트가 실패하는지 확인**

Run: `pnpm vitest run tests/db/bank-overview.test.ts`
Expected: FAIL. `@/lib/bank/overview`를 찾지 못한다.

- [x] **Step 3: 화면이 읽는 것 구현**

`lib/bank/overview.ts` (새 파일):

```ts
/**
 * 어드민 '입금 대조' 화면이 읽는 것. DB를 바꾸지 않는다.
 *
 *   반영 상태        계좌별 마지막 성공 반영, 그 뒤의 실패 보고, 26시간 넘게 끊겼는지
 *   처리할 입금      미매칭, 다른 계좌 입금 (추정 후보와 함께)
 *   기한 지난 미입금 해제할 수 있는지와 함께
 *
 * 시각은 ISO 문자열로 돌려준다 (클라이언트 컴포넌트로 넘긴다).
 * 참고: docs/02-design/features/site-renewal-2027.design.md 7.3
 */
import { and, desc, eq, lt } from 'drizzle-orm'

import { applications, bankSyncs, plots } from '@/db/schema'
import type { DbReader } from '@/db/types'
import { candidatesFor, type MatchApplication } from '@/lib/bank/match'
import {
  coveredUntilOf,
  overdueStateOf,
  type OverdueState,
} from '@/lib/bank/overdue'
import {
  heldByOpenDeposits,
  lastOkFetchedAt,
  listOpenDeposits,
} from '@/lib/bank/reconcile'
import { loadMatchApplications } from '@/lib/bank/settle'
import { CORP_KEYS, type CorpKey } from '@/lib/corps'
import {
  BANK_MATCH_REASON,
  type BankMatchReason,
  type BankSource,
  type BankSyncStatus,
} from '@/lib/schemas/bank'
import { readSeason } from '@/lib/season'

/** 마지막 성공 반영이 이보다 오래됐으면 '거래내역 미반영'이다 (하루 한 번 + 여유 2시간) */
export const STALE_AFTER_MS = 26 * 60 * 60 * 1000

export interface SyncView {
  corp: CorpKey
  /** 마지막 성공 반영 */
  lastOk: {
    fetchedAt: string
    source: BankSource
    received: number
    newCount: number
    matched: number
    unmatched: number
  } | null
  /** 마지막 성공 뒤에 온 실패 보고 */
  lastFailure: { fetchedAt: string; reason: string | null } | null
  /** 성공 반영이 없거나 26시간을 넘었다 */
  stale: boolean
}

export interface OpenDepositView {
  id: string
  corp: CorpKey
  txAt: string
  amountKrw: number
  /** 거래기록사항 원문 */
  depositor: string
  bankMemo: string | null
  status: 'UNMATCHED' | 'WRONG_ACCOUNT'
  reason: BankMatchReason | null
  /** 지금의 신청 목록으로 다시 찾은 추정 후보 */
  candidates: MatchApplication[]
}

export interface OverdueView {
  id: string
  plotNumber: number
  corp: CorpKey
  applicantName: string
  applicantPhone: string
  depositorName: string
  altDepositorName: string | null
  paymentDueAt: string
  state: OverdueState
}

export interface BankOverview {
  /** 계좌별 반영 상태. CORP_KEYS 순서다 */
  syncs: SyncView[]
  /** 접수 중이거나 입금 대기 신청이 있는데 반영이 끊긴 계좌가 있다 */
  warnStale: boolean
  unmatched: OpenDepositView[]
  wrongAccount: OpenDepositView[]
  overdue: OverdueView[]
  /** 직접 찾아 연결할 수 있는 신청 (입금 대기, 해제). 구획 번호 순 */
  linkable: MatchApplication[]
}

function reasonOf(value: string | null): BankMatchReason | null {
  return BANK_MATCH_REASON.find((reason) => reason === value) ?? null
}

async function syncViewOf(db: DbReader, corp: CorpKey, now: Date): Promise<SyncView> {
  const latest = (status: BankSyncStatus) =>
    db
      .select()
      .from(bankSyncs)
      .where(and(eq(bankSyncs.corp, corp), eq(bankSyncs.status, status)))
      .orderBy(desc(bankSyncs.fetchedAt), desc(bankSyncs.createdAt))
      .limit(1)
      .get()
  const ok = await latest('OK')
  const failed = await latest('FAILED')
  const failedLater =
    failed && (!ok || failed.fetchedAt.getTime() > ok.fetchedAt.getTime())

  return {
    corp,
    lastOk: ok
      ? {
          fetchedAt: ok.fetchedAt.toISOString(),
          source: ok.source,
          received: ok.received,
          newCount: ok.newCount,
          matched: ok.matched,
          unmatched: ok.unmatched,
        }
      : null,
    lastFailure:
      failed && failedLater
        ? { fetchedAt: failed.fetchedAt.toISOString(), reason: failed.reason }
        : null,
    stale: !ok || now.getTime() - ok.fetchedAt.getTime() > STALE_AFTER_MS,
  }
}

export async function getBankOverview(
  db: DbReader,
  now: Date = new Date()
): Promise<BankOverview> {
  const season = await readSeason(db, now)
  const apps = await loadMatchApplications(db, season.seasonYear)
  const open = await listOpenDeposits(db)
  const held = heldByOpenDeposits(open, apps)
  const coveredUntil = coveredUntilOf(await lastOkFetchedAt(db))

  const deposits = open.flatMap((row): OpenDepositView[] => {
    if (row.matchStatus !== 'UNMATCHED' && row.matchStatus !== 'WRONG_ACCOUNT') {
      return []
    }
    return [
      {
        id: row.id,
        corp: row.corp,
        txAt: row.txAt.toISOString(),
        amountKrw: row.amountKrw,
        depositor: row.depositorRaw,
        bankMemo: row.bankMemo,
        status: row.matchStatus,
        reason: reasonOf(row.matchReason),
        candidates: candidatesFor(
          { corp: row.corp, amountKrw: row.amountKrw, depositor: row.depositorRaw },
          apps
        ),
      },
    ]
  })

  const overdueRows = await db
    .select({
      id: applications.id,
      plotNumber: applications.plotNumber,
      corp: plots.corp,
      applicantName: applications.applicantName,
      applicantPhone: applications.applicantPhone,
      depositorName: applications.depositorName,
      altDepositorName: applications.altDepositorName,
      paymentDueAt: applications.paymentDueAt,
    })
    .from(applications)
    .innerJoin(plots, eq(plots.id, applications.plotId))
    .where(
      and(
        eq(applications.seasonYear, season.seasonYear),
        eq(applications.status, 'PENDING_PAYMENT'),
        lt(applications.paymentDueAt, now)
      )
    )
    .orderBy(applications.paymentDueAt, applications.plotNumber)
    .all()

  const syncs: SyncView[] = []
  for (const corp of CORP_KEYS) syncs.push(await syncViewOf(db, corp, now))

  const hasPending = apps.some((app) => app.status === 'PENDING_PAYMENT')

  return {
    syncs,
    warnStale:
      (season.recruitment.open || hasPending) && syncs.some((sync) => sync.stale),
    unmatched: deposits.filter((deposit) => deposit.status === 'UNMATCHED'),
    wrongAccount: deposits.filter((deposit) => deposit.status === 'WRONG_ACCOUNT'),
    overdue: overdueRows.map((row) => ({
      ...row,
      paymentDueAt: row.paymentDueAt.toISOString(),
      state: overdueStateOf({
        paymentDueAt: row.paymentDueAt,
        coveredUntil,
        hasOpenDeposit: held.has(row.id),
      }),
    })),
    linkable: apps.filter((app) => app.status !== 'CONFIRMED'),
  }
}
```

Run: `pnpm vitest run tests/db/bank-overview.test.ts`
Expected: PASS

- [x] **Step 4: 메뉴에 '입금 대조' 더하기**

`components/admin/admin-nav.ts` (새 파일):

```ts
/**
 * 어드민 메뉴. 사이드바(PC)와 서랍 메뉴(휴대폰)가 함께 쓴다.
 */
import {
  Banknote,
  ClipboardList,
  LayoutDashboard,
  Map as MapIcon,
  Megaphone,
  Settings,
  type LucideIcon,
} from 'lucide-react'

export const ADMIN_NAV: ReadonlyArray<{
  href: string
  label: string
  Icon: LucideIcon
}> = [
  { href: '/admin', label: '대시보드', Icon: LayoutDashboard },
  { href: '/admin/applications', label: '신청 관리', Icon: ClipboardList },
  { href: '/admin/plots', label: '구획 현황', Icon: MapIcon },
  { href: '/admin/bank', label: '입금 대조', Icon: Banknote },
  { href: '/admin/announcements', label: '공지 관리', Icon: Megaphone },
  { href: '/admin/settings', label: '설정', Icon: Settings },
]
```

`components/admin/AdminSidebar.tsx`, `components/admin/AdminMobileNav.tsx`: 파일 안의 `NAV` 상수와 아이콘 import(`LayoutDashboard`, `ClipboardList`, `Map as MapIcon`, `Megaphone`, `Settings`, `type LucideIcon`)를 지우고 아래를 import 한다. `NAV.map`은 `ADMIN_NAV.map`으로 바꾼다. `AdminMobileNav`는 `Menu` 아이콘 import만 남긴다.

```ts
import { ADMIN_NAV } from '@/components/admin/admin-nav'
```

- [x] **Step 5: 화면의 동작 (클라이언트 컴포넌트)**

`components/admin/bank/post.ts` (새 파일):

```ts
/**
 * 어드민 API에 POST 한다. 실패하면 서버가 준 문장을 돌려준다.
 */
export type PostResult<T> = { ok: true; data: T } | { ok: false; message: string }

const FALLBACK = '처리하지 못했습니다. 잠시 후 다시 시도해 주세요.'

async function send<T>(url: string, init: RequestInit): Promise<PostResult<T>> {
  try {
    const res = await fetch(url, { ...init, method: 'POST' })
    const body = (await res.json().catch(() => null)) as
      | (T & { error?: { message?: string } })
      | null
    if (!res.ok || body === null) {
      return { ok: false, message: body?.error?.message ?? FALLBACK }
    }
    return { ok: true, data: body }
  } catch {
    return { ok: false, message: FALLBACK }
  }
}

/** JSON 본문으로 보낸다. 본문이 없으면 비워 보낸다 */
export function postJson<T>(url: string, body?: unknown): Promise<PostResult<T>> {
  if (body === undefined) return send<T>(url, {})
  return send<T>(url, {
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(body),
  })
}

/** 파일이 든 폼을 보낸다 */
export function postForm<T>(url: string, form: FormData): Promise<PostResult<T>> {
  return send<T>(url, { body: form })
}
```

`components/admin/bank/BankUploadForm.tsx` (새 파일):

```tsx
'use client'

/**
 * 농협 거래내역 엑셀 파일 올리기. 자동 조회가 멈춘 날의 예비 수단이다.
 * 서버가 한 번에 다 처리하지 못하면(done: false) 같은 파일을 이어서 보낸다.
 */
import { useRef, useState, type FormEvent } from 'react'
import { useRouter } from 'next/navigation'

import { Button } from '@/components/ui/button'
import { CORP_KEYS, CORPS, type CorpKey } from '@/lib/corps'

import { postForm } from './post'

interface UploadResponse {
  corp: CorpKey
  skipped: number
  received: number
  new: number
  matched: number
  unmatched: number
  rematched: number
  done: boolean
}

interface Summary {
  corp: CorpKey
  received: number
  skipped: number
  created: number
  matched: number
  unmatched: number
  rematched: number
}

/** 같은 파일을 이어서 보내는 횟수의 한도 */
const MAX_ROUNDS = 20

/** 파일을 올린다. 서버가 다 끝낼 때까지 같은 파일을 이어서 보내고 건수를 더한다 */
async function uploadAll(
  file: File,
  corp: string
): Promise<{ total: Summary | null; done: boolean; failure: string | null }> {
  let last: UploadResponse | null = null
  let created = 0
  let matched = 0
  let unmatched = 0
  let failure: string | null = null

  for (let round = 0; round < MAX_ROUNDS; round++) {
    const form = new FormData()
    form.set('file', file)
    form.set('corp', corp)
    const res = await postForm<UploadResponse>('/api/admin/bank/upload', form)
    if (!res.ok) {
      failure = res.message
      break
    }
    last = res.data
    created += res.data.new
    matched += res.data.matched
    unmatched += res.data.unmatched
    if (res.data.done) break
  }

  if (!last) return { total: null, done: false, failure }
  return {
    total: {
      corp: last.corp,
      received: last.received,
      skipped: last.skipped,
      created,
      matched,
      unmatched,
      rematched: last.rematched,
    },
    done: last.done && failure === null,
    failure,
  }
}

export function BankUploadForm() {
  const router = useRouter()
  const fileRef = useRef<HTMLInputElement>(null)
  const [corp, setCorp] = useState('')
  const [pending, setPending] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [summary, setSummary] = useState<Summary | null>(null)

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (pending) return
    const file = fileRef.current?.files?.[0]
    if (!file) {
      setError('파일을 골라 주세요.')
      return
    }

    setPending(true)
    setError(null)
    setSummary(null)

    const { total, done, failure } = await uploadAll(file, corp)

    setPending(false)
    if (failure) {
      setError(failure)
    } else if (!done) {
      setError('파일이 커서 다 처리하지 못했습니다. 같은 파일을 한 번 더 올려 주세요.')
    } else {
      setSummary(total)
      if (fileRef.current) fileRef.current.value = ''
    }
    // 일부만 처리됐어도 화면의 목록은 새로 받는다
    if (total) router.refresh()
  }

  return (
    <form
      onSubmit={submit}
      className="rounded-md border border-border bg-card p-4 sm:p-5"
    >
      <div className="grid gap-4 sm:grid-cols-2">
        <label className="block text-sm font-medium text-foreground">
          거래내역 파일
          <input
            ref={fileRef}
            type="file"
            name="file"
            accept=".xls,.xlsx,.csv,.htm,.html"
            className="mt-2 block w-full text-base text-foreground file:mr-3 file:h-10 file:rounded-md file:border file:border-border file:bg-background file:px-4 file:text-sm file:font-medium"
          />
        </label>
        <label className="block text-sm font-medium text-foreground">
          어느 계좌의 파일인가요
          <select
            name="corp"
            value={corp}
            onChange={(event) => setCorp(event.target.value)}
            className="mt-2 block h-10 w-full rounded-md border border-border bg-background px-3 text-base text-foreground"
          >
            <option value="">파일에서 알아내기</option>
            {CORP_KEYS.map((key) => (
              <option key={key} value={key}>
                {`${CORPS[key].label} (${CORPS[key].account})`}
              </option>
            ))}
          </select>
        </label>
      </div>

      <Button type="submit" disabled={pending} className="mt-4 h-11 px-5 text-base">
        {pending ? '올리는 중…' : '올리고 대조하기'}
      </Button>

      {error && (
        <p role="alert" className="mt-3 text-base leading-relaxed text-destructive">
          {error}
        </p>
      )}
      {summary && (
        <p role="status" className="mt-3 text-base leading-relaxed text-foreground">
          {`${CORPS[summary.corp].label} 계좌: 입금 ${summary.received}건을 읽었습니다. 새 입금 ${summary.created}건 중 ${summary.matched}건을 확정했고 ${summary.unmatched}건은 맞추지 못했습니다.`}
          {summary.rematched > 0 &&
            ` 앞서 못 맞춘 입금 ${summary.rematched}건도 확정했습니다.`}
          {summary.skipped > 0 && ` 읽지 못한 줄이 ${summary.skipped}개 있습니다.`}
        </p>
      )}
    </form>
  )
}
```

`components/admin/bank/OpenDepositList.tsx` (새 파일):

```tsx
'use client'

/**
 * 처리할 입금 목록 (미매칭, 다른 계좌 입금).
 * 추정 후보에서 고르거나 이름·구획 번호로 찾아 신청에 연결한다. 무관한 입금은 목록에서 뺀다.
 */
import { useState } from 'react'
import { useRouter } from 'next/navigation'

import { Button } from '@/components/ui/button'
import type { MatchApplication } from '@/lib/bank/match'
import type { OpenDepositView } from '@/lib/bank/overview'
import { CORPS } from '@/lib/corps'
import { formatDateTimeKo } from '@/lib/deadline'
import { formatKrw } from '@/lib/pricing'
import { APPLICATION_STATUS_LABEL } from '@/lib/schemas/application'
import { BANK_MATCH_REASON_LABEL } from '@/lib/schemas/bank'

import { postJson } from './post'

interface Props {
  items: OpenDepositView[]
  /** 직접 찾아 연결할 수 있는 신청 (입금 대기, 해제) */
  linkable: MatchApplication[]
  emptyText: string
}

const ACTION = 'h-10 px-4 text-sm'
const SEARCH_LIMIT = 8

const squeeze = (value: string) => value.replace(/\s+/g, '')

/** 이름(실제 입금자명 포함)이나 구획 번호로 찾는다 */
function search(list: MatchApplication[], query: string): MatchApplication[] {
  const q = squeeze(query)
  if (q === '') return []
  const plotNumber = /^\d+$/.test(q) ? Number(q) : null
  return list
    .filter((app) =>
      plotNumber !== null
        ? app.plotNumber === plotNumber
        : squeeze(app.applicantName).includes(q) ||
          squeeze(app.altDepositorName ?? '').includes(q)
    )
    .slice(0, SEARCH_LIMIT)
}

function nameOf(deposit: OpenDepositView): string {
  return deposit.depositor || '(입금자명 없음)'
}

export function OpenDepositList({ items, linkable, emptyText }: Props) {
  const router = useRouter()
  const [busy, setBusy] = useState<string | null>(null)
  const [errors, setErrors] = useState<Record<string, string>>({})
  const [searching, setSearching] = useState<string | null>(null)
  const [query, setQuery] = useState('')

  async function run(depositId: string, url: string, body?: unknown) {
    setBusy(depositId)
    setErrors((prev) => ({ ...prev, [depositId]: '' }))
    const res = await postJson(url, body)
    setBusy(null)
    if (!res.ok) {
      setErrors((prev) => ({ ...prev, [depositId]: res.message }))
      return
    }
    setSearching(null)
    setQuery('')
    router.refresh()
  }

  function link(deposit: OpenDepositView, app: MatchApplication) {
    const what = `${nameOf(deposit)} ${formatKrw(deposit.amountKrw)}`
    const whom = `${app.plotNumber}번 구획 ${app.applicantName} 님`
    const message =
      app.status === 'RELEASED'
        ? `${what} 입금으로 ${whom}의 해제된 신청을 되살려 확정할까요?`
        : `${what} 입금을 ${whom}의 신청으로 확정할까요?`
    if (!window.confirm(message)) return
    void run(deposit.id, `/api/admin/bank/transactions/${deposit.id}/link`, {
      applicationId: app.id,
    })
  }

  function ignore(deposit: OpenDepositView) {
    const what = `${nameOf(deposit)} ${formatKrw(deposit.amountKrw)}`
    if (
      !window.confirm(
        `${what} 입금을 분양과 무관한 입금으로 표시할까요? 목록에서 빠집니다.`
      )
    ) {
      return
    }
    void run(deposit.id, `/api/admin/bank/transactions/${deposit.id}/ignore`)
  }

  function toggleSearch(depositId: string) {
    setQuery('')
    setSearching((current) => (current === depositId ? null : depositId))
  }

  if (items.length === 0) {
    return <p className="text-base text-muted-foreground">{emptyText}</p>
  }

  return (
    <ul className="space-y-4">
      {items.map((deposit) => {
        const disabled = busy !== null
        const found = searching === deposit.id ? search(linkable, query) : []
        const candidate = (app: MatchApplication) => (
          <li
            key={app.id}
            className="flex flex-wrap items-center justify-between gap-3 rounded-md bg-muted/40 px-3 py-2"
          >
            <p className="text-base text-foreground">
              <span className="font-semibold tabular-nums">
                {`${app.plotNumber}번 구획`}
              </span>
              {` · ${app.applicantName} · ${CORPS[app.corp].label} · ${APPLICATION_STATUS_LABEL[app.status]}`}
              {app.altDepositorName && (
                <span className="block text-sm text-muted-foreground">
                  {`실제 입금자명: ${app.altDepositorName}`}
                </span>
              )}
            </p>
            {app.status === 'CONFIRMED' ? (
              <span className="text-sm text-muted-foreground">이미 확정됨</span>
            ) : (
              <Button
                type="button"
                disabled={disabled}
                onClick={() => link(deposit, app)}
                className={ACTION}
              >
                {app.status === 'RELEASED' ? '되살려 확정' : '이 신청으로 확정'}
              </Button>
            )}
          </li>
        )

        return (
          <li
            key={deposit.id}
            className="rounded-md border border-border bg-card p-4 sm:p-5"
          >
            <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
              <p className="text-lg font-semibold text-foreground">
                {nameOf(deposit)}
                <span className="ml-3 tabular-nums">
                  {formatKrw(deposit.amountKrw)}
                </span>
              </p>
              <p className="text-sm text-muted-foreground">
                {`${formatDateTimeKo(new Date(deposit.txAt))} · ${CORPS[deposit.corp].label} 계좌`}
                {deposit.bankMemo ? ` · ${deposit.bankMemo}` : ''}
              </p>
            </div>

            <p className="mt-2 text-base leading-relaxed text-foreground">
              {deposit.status === 'WRONG_ACCOUNT'
                ? '다른 법인 구획의 신청으로 보입니다. 확인한 뒤 확정해 주세요.'
                : deposit.reason
                  ? `${BANK_MATCH_REASON_LABEL[deposit.reason]}.`
                  : '맞추지 못했습니다.'}
            </p>

            {deposit.candidates.length > 0 && (
              <ul className="mt-3 space-y-2" aria-label="추정 후보">
                {deposit.candidates.map(candidate)}
              </ul>
            )}

            <div className="mt-4 flex flex-wrap gap-3">
              <Button
                type="button"
                variant="outline"
                disabled={disabled}
                aria-expanded={searching === deposit.id}
                onClick={() => toggleSearch(deposit.id)}
                className={ACTION}
              >
                다른 신청 찾기
              </Button>
              <Button
                type="button"
                variant="outline"
                disabled={disabled}
                onClick={() => ignore(deposit)}
                className={ACTION}
              >
                무관한 입금
              </Button>
            </div>

            {searching === deposit.id && (
              <div className="mt-4">
                <label className="block text-sm font-medium text-foreground">
                  신청자 이름이나 구획 번호
                  <input
                    type="search"
                    value={query}
                    onChange={(event) => setQuery(event.target.value)}
                    autoFocus
                    className="mt-2 block h-11 w-full max-w-sm rounded-md border border-border bg-background px-3 text-base text-foreground"
                  />
                </label>
                {squeeze(query) !== '' && found.length === 0 && (
                  <p className="mt-2 text-sm text-muted-foreground">
                    입금 대기 중이거나 해제된 신청 중에 맞는 것이 없습니다.
                  </p>
                )}
                {found.length > 0 && (
                  <ul className="mt-3 space-y-2" aria-label="찾은 신청">
                    {found.map(candidate)}
                  </ul>
                )}
              </div>
            )}

            {errors[deposit.id] && (
              <p role="alert" className="mt-3 text-base text-destructive">
                {errors[deposit.id]}
              </p>
            )}
          </li>
        )
      })}
    </ul>
  )
}
```

`components/admin/bank/OverdueReleaseList.tsx` (새 파일):

```tsx
'use client'

/**
 * 기한 지난 미입금 목록과 일괄 해제.
 * 해제는 자동으로 하지 않는다. 운영자가 목록을 보고 누를 때만, 화면에 보인 신청만 푼다.
 */
import { useState } from 'react'
import { useRouter } from 'next/navigation'

import { Button } from '@/components/ui/button'
import type { OverdueState } from '@/lib/bank/overdue'
import type { OverdueView } from '@/lib/bank/overview'
import { CORPS } from '@/lib/corps'
import { formatDueKo } from '@/lib/deadline'
import { formatPhone } from '@/lib/schemas/application'

import { postJson } from './post'

interface Props {
  items: OverdueView[]
  /** 처리하지 않은 입금(미매칭, 다른 계좌 입금) 수 */
  openCount: number
}

const STATE_LABEL: Record<OverdueState, string> = {
  RELEASABLE: '해제할 수 있음',
  WAITING_SYNC: '거래내역 반영 대기',
  DEPOSIT_UNRESOLVED: '입금 확인 필요',
}

const STATE_CLASS: Record<OverdueState, string> = {
  RELEASABLE: 'border-brand-700 text-brand-700',
  WAITING_SYNC: 'border-border text-muted-foreground',
  DEPOSIT_UNRESOLVED: 'border-amber-500 bg-amber-50 text-amber-800',
}

export function OverdueReleaseList({ items, openCount }: Props) {
  const router = useRouter()
  const [pending, setPending] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [done, setDone] = useState<string | null>(null)

  const releasable = items.filter((item) => item.state === 'RELEASABLE')

  async function release() {
    if (pending || releasable.length === 0) return
    const warning =
      openCount > 0
        ? `처리하지 않은 입금이 ${openCount}건 있습니다. 아래 신청의 입금이 아닌지 먼저 확인해 주세요.\n\n`
        : ''
    const question = `${warning}기한이 지난 신청 ${releasable.length}건을 해제할까요? 자리가 바로 풀려 다른 분이 신청할 수 있습니다.`
    if (!window.confirm(question)) return

    setPending(true)
    setError(null)
    setDone(null)
    const res = await postJson<{ released: number[]; skipped: number }>(
      '/api/admin/applications/release-overdue',
      { applicationIds: releasable.map((item) => item.id) }
    )
    setPending(false)
    if (!res.ok) {
      setError(res.message)
      return
    }
    const { released, skipped } = res.data
    setDone(
      `${released.length}건을 해제했습니다.` +
        (skipped > 0 ? ` ${skipped}건은 그새 상태가 바뀌어 그대로 두었습니다.` : '')
    )
    router.refresh()
  }

  return (
    <div>
      {items.length === 0 ? (
        <p className="text-base text-muted-foreground">
          기한이 지난 미입금 신청이 없습니다.
        </p>
      ) : (
        <ul className="divide-y divide-border rounded-md border border-border bg-card">
          {items.map((item) => (
            <li
              key={item.id}
              className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2 p-4"
            >
              <div>
                <p className="text-base text-foreground">
                  <span className="font-semibold tabular-nums">
                    {`${item.plotNumber}번 구획`}
                  </span>
                  {` · ${item.applicantName} · ${CORPS[item.corp].label}`}
                </p>
                <p className="mt-1 text-sm text-muted-foreground">
                  <span className="whitespace-nowrap tabular-nums">
                    {formatPhone(item.applicantPhone)}
                  </span>
                  {` · 입금자명 ${item.depositorName}`}
                  {item.altDepositorName
                    ? ` (실제 입금자명: ${item.altDepositorName})`
                    : ''}
                  {` · 기한 ${formatDueKo(new Date(item.paymentDueAt))}`}
                </p>
              </div>
              <span
                className={`rounded-md border px-2.5 py-1 text-sm font-medium ${STATE_CLASS[item.state]}`}
              >
                {STATE_LABEL[item.state]}
              </span>
            </li>
          ))}
        </ul>
      )}

      {items.length > 0 && openCount > 0 && (
        <p
          role="alert"
          className="mt-4 rounded-md border border-amber-500 bg-amber-50 p-3 text-base leading-relaxed text-amber-900"
        >
          {`처리하지 않은 입금이 ${openCount}건 있습니다. 위의 미매칭 입금과 다른 계좌 입금부터 확인해 주세요.`}
        </p>
      )}

      {items.length > 0 && (
        <Button
          type="button"
          variant="destructive"
          disabled={pending || releasable.length === 0}
          onClick={release}
          className="mt-4 h-11 px-5 text-base"
        >
          {pending
            ? '해제하는 중…'
            : releasable.length === 0
              ? '지금 해제할 수 있는 신청이 없습니다'
              : `해제할 수 있는 ${releasable.length}건 일괄 해제`}
        </Button>
      )}

      {error && (
        <p role="alert" className="mt-3 text-base text-destructive">
          {error}
        </p>
      )}
      {done && (
        <p role="status" className="mt-3 text-base text-foreground">
          {done}
        </p>
      )}
    </div>
  )
}
```

- [x] **Step 6: 화면**

`app/admin/(panel)/bank/page.tsx` (새 파일):

```tsx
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
          매일 밤 9시에 두 계좌의 입금 내역을 받아 신청과 맞춥니다. 맞추지 못한
          입금과 기한이 지난 신청만 여기서 처리합니다.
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
          description="입금자명이나 금액으로 신청을 찾지 못한 입금입니다. 신청에 연결하거나, 분양과 상관없는 입금이면 무관한 입금으로 표시합니다."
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
```

- [x] **Step 7: 확인**

Run: `pnpm test`
Expected: 전체 PASS

Run: `pnpm typecheck` 그리고 `pnpm lint`
Expected: 오류 없음

화면은 작업 9의 화면 테스트와 화면 캡처로 확인한다.

---

### Task 9: 화면 테스트 — 입금 넣기 → 확정 표시, 어드민 화면

설계서 13장의 화면 테스트 "(입금 넣기) → 확정 표시"를 더한다. 개발 서버와 `local.db`를 쓴다. 입금은 실제 수신 주소(`POST /api/bank/ingest`)에 전용 열쇠로 넣는다.

**Files:**
- Modify: `tests/e2e/helpers.ts`, `tests/e2e/apply.spec.ts`, `.env.local`(`BANK_INGEST_TOKEN` 추가. 저장소에 올라가지 않는다), `.env.example`
- Create: `tests/e2e/admin-bank.spec.ts`

**Interfaces:**
- Consumes: `POST /api/bank/ingest`(작업 5), `/admin/bank`(작업 8), `/my`(3단계)
- Produces (`tests/e2e/helpers.ts`): `ADMIN_COOKIE`, `adminCookie()`, `hasIngestToken()`, `sendDeposits(request, corp, rows)`, `clearE2eBank(client)`, `clearE2eUploads(client, sinceMs)`, `corpOfPlot(client, plotNumber)`

- [x] **Step 1: 개발용 열쇠 넣기**

`.env.local`에 `BANK_INGEST_TOKEN`이 없으면 임의 값을 만들어 넣는다. 값은 화면에 찍지 않는다.

```bash
python - <<'EOF'
import re, secrets
path = '.env.local'
text = open(path, encoding='utf-8').read()
if re.search(r'^BANK_INGEST_TOKEN=.+', text, re.M):
    print('이미 있다')
else:
    with open(path, 'a', encoding='utf-8') as f:
        f.write(('' if text.endswith('\n') else '\n') + '\n# 입금 수신 주소의 열쇠 (개발용)\nBANK_INGEST_TOKEN=' + secrets.token_urlsafe(36) + '\n')
    print('넣었다')
EOF
```

개발 서버가 `.env.local`을 다시 읽었는지 확인한다(열쇠 없이 부르면 401, 서버가 열쇠를 모르면 맞는 열쇠로도 401이다):

Run: `curl -s -o /dev/null -w "%{http_code}\n" -X POST http://localhost:3000/api/bank/ingest`
Expected: `401`

`.env.example`의 `# ─── Admin (서버 전용) ───` 앞에 더한다:

```
# ─── 입금 수신 주소의 열쇠 (서버 전용) ───
# 운영자 PC의 nightly.py 만 안다. 같은 값을 운영자 PC의 bank.env 에 SITE_INGEST_TOKEN 으로 둔다
# 생성: python -c "import secrets; print(secrets.token_urlsafe(36))"   (32자 이상)
BANK_INGEST_TOKEN=

```

- [x] **Step 2: 도우미 고치기**

`tests/e2e/helpers.ts`: import에 `type APIRequestContext`(`@playwright/test`)를 더하고, `clearE2eApplications`의 맨 앞에 시험 회원의 신청에 달린 변경 기록 지우기를 넣는다(입금 대조가 남긴 기록은 `actor`가 `system:bank`·`admin`이다).

```ts
  await client.execute({
    sql: 'DELETE FROM audit_logs WHERE target_id IN (SELECT id FROM applications WHERE user_id = ?)',
    args: [E2E_USER_ID],
  })
```

`prepareE2e`의 `await clearE2eApplications(client)` 다음과 `restoreE2e`의 `await clearE2eApplications(client)` 다음에 각각 `await clearE2eBank(client)`를 넣는다. 파일 끝에 더한다:

```ts
/** 어드민 세션 쿠키 이름 (http). lib/auth.ts 의 기본값이다 */
export const ADMIN_COOKIE = 'authjs.session-token'

/** 시험 입금의 지문 앞부분. 실제 지문(sha256)이 이렇게 시작할 일은 없다 */
const E2E_KEY_PREFIX = `e2e${'0'.repeat(45)}`
/** 시험 입금의 조회 시각. 이 값으로 시험이 남긴 반영 기록을 찾아 지운다 */
const E2E_FETCHED_AT = '2020-01-01T00:00:00+09:00'

let keySeq = 0

/** 어드민 세션 쿠키. 앱이 쓰는 것과 같은 방식으로 만든다 */
export async function adminCookie() {
  const secret = process.env.NEXTAUTH_SECRET
  if (!secret) throw new Error('NEXTAUTH_SECRET 이 없다 (.env.local)')
  const value = await encode({
    token: { role: 'admin', name: '운영자' },
    secret,
    salt: ADMIN_COOKIE,
    maxAge: 60 * 60,
  })
  return {
    name: ADMIN_COOKIE,
    value,
    domain: 'localhost',
    path: '/',
    httpOnly: true,
    sameSite: 'Lax' as const,
  }
}

export function hasIngestToken(): boolean {
  return Boolean(process.env.BANK_INGEST_TOKEN)
}

/** 입금 수신 주소에 시험 입금을 넣는다 (운영자 PC의 스크립트가 하는 일) */
export async function sendDeposits(
  request: APIRequestContext,
  corp: string,
  rows: { depositor: string; amountKrw: number }[]
): Promise<{ new: number; matched: number; unmatched: number; done: boolean }> {
  const res = await request.post('/api/bank/ingest', {
    headers: { authorization: `Bearer ${process.env.BANK_INGEST_TOKEN}` },
    data: {
      account: corp,
      status: 'OK',
      fetchedAt: E2E_FETCHED_AT,
      rows: rows.map((row) => {
        keySeq += 1
        const suffix = `${Date.now().toString(16)}${keySeq.toString(16)}`
        return {
          txAt: new Date().toISOString(),
          amountKrw: row.amountKrw,
          depositor: row.depositor,
          bankMemo: '시험',
          rowKey: `${E2E_KEY_PREFIX}${suffix.padStart(16, '0').slice(-16)}`,
        }
      }),
    },
  })
  if (!res.ok()) throw new Error(`입금 넣기 실패: ${res.status()}`)
  return res.json()
}

/** 시험이 넣은 입금과 반영 기록을 지운다 */
export async function clearE2eBank(client: Client): Promise<void> {
  const like = `${E2E_KEY_PREFIX}%`
  await client.execute({
    sql: "DELETE FROM audit_logs WHERE target_type = 'BankTransaction' AND target_id IN (SELECT id FROM bank_transactions WHERE row_key LIKE ?)",
    args: [like],
  })
  await client.execute({
    sql: 'DELETE FROM bank_transactions WHERE row_key LIKE ?',
    args: [like],
  })
  await client.execute({
    sql: 'DELETE FROM bank_syncs WHERE fetched_at = ?',
    args: [Date.parse(E2E_FETCHED_AT)],
  })
}

/** 구획이 속한 법인 */
export async function corpOfPlot(client: Client, plotNumber: number): Promise<string> {
  const result = await client.execute({
    sql: "SELECT corp FROM plots WHERE plot_number = ? AND season_year = (SELECT CAST(value AS INTEGER) FROM settings WHERE key = 'CURRENT_SEASON_YEAR')",
    args: [plotNumber],
  })
  if (result.rows.length === 0) throw new Error(`없는 구획: ${plotNumber}`)
  return String(result.rows[0].corp)
}

/** 파일 올리기 시험이 남긴 입금('시험파일…')과 그때의 반영 기록을 지운다 */
export async function clearE2eUploads(client: Client, sinceMs: number): Promise<void> {
  await client.execute(
    "DELETE FROM bank_transactions WHERE source = 'FILE_UPLOAD' AND depositor_raw LIKE '시험파일%'"
  )
  await client.execute({
    sql: "DELETE FROM bank_syncs WHERE source = 'FILE_UPLOAD' AND created_at >= ?",
    args: [sinceMs],
  })
}
```

- [x] **Step 3: 화면 테스트 쓰기**

`tests/e2e/apply.spec.ts`: import에 `corpOfPlot`, `hasIngestToken`, `sendDeposits`를 더하고 파일 끝에 테스트를 더한다.

```ts
test('입금이 들어오면 내 텃밭이 확정으로 바뀐다', async ({
  page,
  context,
  request,
}) => {
  test.skip(!hasIngestToken(), 'BANK_INGEST_TOKEN 이 없다 (.env.local)')
  await context.addCookies([await memberCookie()])

  // 앞 테스트에서 취소했으므로 다시 신청할 수 있다
  await page.goto(`/apply/${plot}`)
  await page.getByLabel('이름', { exact: true }).fill('시험이')
  await page.getByLabel('휴대폰 번호', { exact: true }).fill('010-0000-0001')
  await page.getByLabel('이용약관에 동의합니다').check()
  await page.getByLabel('개인정보 수집·이용에 동의합니다').check()
  await page.getByRole('button', { name: '신청하기' }).click()
  await expect(page).toHaveURL(/\/my$/)
  await expect(page.getByText('입금 대기', { exact: true })).toBeVisible()

  // 밤 9시 자동 조회가 하는 일: 안내한 입금자명으로 10만 원이 들어왔다고 보낸다
  const client = openDevDb()
  const corp = await corpOfPlot(client, plot)
  client.close()
  const result = await sendDeposits(request, corp, [
    { depositor: `시험이${plot}`, amountKrw: 100_000 },
  ])
  expect(result).toMatchObject({ new: 1, matched: 1, unmatched: 0, done: true })

  await page.reload()
  await expect(page.getByText('확정', { exact: true })).toBeVisible()
  await expect(page.getByText(/입금을 확인했습니다\./)).toBeVisible()
  await expect(page.getByRole('button', { name: '신청 취소' })).toHaveCount(0)
  expect(await statusOf(request, plot)).toBe('C')
})
```

`tests/e2e/admin-bank.spec.ts` (새 파일):

```ts
import { expect, test } from '@playwright/test'
import * as XLSX from 'xlsx'

import {
  adminCookie,
  clearE2eApplications,
  clearE2eBank,
  clearE2eUploads,
  corpOfPlot,
  firstAvailablePlot,
  hasIngestToken,
  memberCookie,
  openDevDb,
  sendDeposits,
} from './helpers'

test.describe.configure({ mode: 'serial' })

const startedAt = Date.now()

async function reset() {
  const client = openDevDb()
  await clearE2eApplications(client)
  await clearE2eBank(client)
  await clearE2eUploads(client, startedAt)
  client.close()
}

test.beforeAll(reset)
test.afterAll(reset)

test('어드민이 아니면 로그인 화면으로 간다', async ({ page, context }) => {
  await page.goto('/admin/bank')
  await expect(page).toHaveURL(/\/admin\/login/)

  // 회원으로 로그인해 있어도 마찬가지다
  await context.addCookies([await memberCookie()])
  await page.goto('/admin/bank')
  await expect(page).toHaveURL(/\/admin\/login/)
})

test('입금 대조 화면에 다섯 부분이 나온다', async ({ page, context }) => {
  await context.addCookies([await adminCookie()])
  await page.goto('/admin/bank')

  await expect(page.getByRole('heading', { level: 1 })).toHaveText('입금 대조')
  for (const title of [
    '반영 상태',
    '미매칭 입금',
    '다른 계좌 입금',
    '기한 지난 미입금',
    '파일 올리기',
  ]) {
    await expect(
      page.getByRole('heading', { level: 2, name: new RegExp(`^${title}`) })
    ).toBeVisible()
  }
  await expect(page.getByText('호정 계좌', { exact: true })).toBeVisible()
  await expect(page.getByText('케이제이팜 계좌', { exact: true })).toBeVisible()
  await expect(page.getByRole('button', { name: '올리고 대조하기' })).toBeVisible()
})

test('맞추지 못한 입금이 목록에 뜨고, 무관한 입금으로 표시하면 사라진다', async ({
  page,
  context,
  request,
}) => {
  test.skip(!hasIngestToken(), 'BANK_INGEST_TOKEN 이 없다 (.env.local)')
  const result = await sendDeposits(request, 'HOJEONG', [
    { depositor: '시험퇴비대금', amountKrw: 35_000 },
  ])
  expect(result).toMatchObject({ new: 1, matched: 0, unmatched: 1 })

  await context.addCookies([await adminCookie()])
  await page.goto('/admin/bank')
  const item = page.getByRole('listitem').filter({ hasText: '시험퇴비대금' })
  await expect(item).toContainText('35,000원')
  await expect(item).toContainText('호정 계좌')
  await expect(item).toContainText('맞는 신청이 없습니다.')

  page.once('dialog', (dialog) => dialog.accept())
  await item.getByRole('button', { name: '무관한 입금' }).click()

  await expect(page.getByText('시험퇴비대금')).toHaveCount(0)
})

test('다른 이름으로 들어온 입금을 찾아 연결하면 신청이 확정된다', async ({
  page,
  context,
  request,
}) => {
  test.skip(!hasIngestToken(), 'BANK_INGEST_TOKEN 이 없다 (.env.local)')
  const client = openDevDb()
  const plot = await firstAvailablePlot(client)
  const corp = await corpOfPlot(client, plot)
  client.close()

  // 회원이 신청하고, 가족 이름으로 입금한다
  await context.addCookies([await memberCookie()])
  const applied = await context.request.post('/api/applications', {
    data: {
      plotNumber: plot,
      name: '시험이',
      phone: '010-0000-0001',
      termsAgreed: true,
      privacyAgreed: true,
    },
  })
  expect(applied.status()).toBe(201)
  await sendDeposits(request, corp, [{ depositor: '시험가족', amountKrw: 100_000 }])

  await context.addCookies([await adminCookie()])
  await page.goto('/admin/bank')
  const item = page.getByRole('listitem').filter({ hasText: '시험가족' })
  await expect(item).toContainText('100,000원')

  await item.getByRole('button', { name: '다른 신청 찾기' }).click()
  await item.getByLabel('신청자 이름이나 구획 번호').fill(String(plot))
  const found = item.getByRole('list', { name: '찾은 신청' })
  await expect(found).toContainText(`${plot}번 구획`)
  await expect(found).toContainText('시험이')

  page.once('dialog', (dialog) => dialog.accept())
  await found.getByRole('button', { name: '이 신청으로 확정' }).click()
  await expect(page.getByText('시험가족')).toHaveCount(0)

  // 신청자의 내 텃밭이 확정으로 바뀌었다
  await page.goto('/my')
  await expect(page.getByText('확정', { exact: true })).toBeVisible()
  await expect(page.getByText(`${plot}번 구획`, { exact: true })).toBeVisible()
})

test('거래내역 파일을 올리면 대조 결과가 나오고 못 맞춘 입금이 목록에 뜬다', async ({
  page,
  context,
}) => {
  // 농협 파일을 흉내 낸 엑셀: 머리글 위에 계좌번호, 출금 한 줄과 입금 한 줄
  const sheet = XLSX.utils.aoa_to_sheet([
    ['거래내역조회'],
    ['계좌번호', '351-1404-1415-83'],
    ['거래일시', '출금금액', '입금금액', '거래후잔액', '거래내용', '거래기록사항'],
    ['2020/01/03 09:00:00', 50000, '', 950000, '인터넷뱅킹', '시험파일출금'],
    ['2020/01/03 10:00:00', '', 35000, 985000, '타행이체', '시험파일입금'],
  ])
  const workbook = XLSX.utils.book_new()
  XLSX.utils.book_append_sheet(workbook, sheet, '거래내역')
  const buffer = XLSX.write(workbook, { bookType: 'biff8', type: 'buffer' }) as Buffer

  await context.addCookies([await adminCookie()])
  await page.goto('/admin/bank')
  await page.getByLabel('거래내역 파일').setInputFiles({
    name: 'myexcel.xls',
    mimeType: 'application/vnd.ms-excel',
    buffer,
  })
  await page.getByRole('button', { name: '올리고 대조하기' }).click()

  await expect(
    page.getByText(
      '호정 계좌: 입금 1건을 읽었습니다. 새 입금 1건 중 0건을 확정했고 1건은 맞추지 못했습니다.'
    )
  ).toBeVisible()
  const item = page.getByRole('listitem').filter({ hasText: '시험파일입금' })
  await expect(item).toContainText('35,000원')
  // 출금 줄은 넣지 않는다
  await expect(page.getByText('시험파일출금')).toHaveCount(0)
  // 방금 올렸으므로 호정 계좌의 마지막 반영이 '파일 올리기'로 찍힌다
  await expect(
    page.getByRole('listitem').filter({ hasText: '호정 계좌' }).first()
  ).toContainText('파일 올리기 · 읽은 입금 1건 · 새 입금 1건 · 확정 0건')

  // 같은 파일을 다시 올리면 새 입금이 없다
  await page.getByLabel('거래내역 파일').setInputFiles({
    name: 'myexcel.xls',
    mimeType: 'application/vnd.ms-excel',
    buffer,
  })
  await page.getByRole('button', { name: '올리고 대조하기' }).click()
  await expect(page.getByText(/새 입금 0건 중 0건을 확정했고/)).toBeVisible()
})
```

- [x] **Step 4: 화면 테스트 실행**

Run: `pnpm test:e2e`
Expected: 10개 PASS (3단계의 4개 + '입금이 들어오면…' 1개 + 어드민 5개). 끝난 뒤 `pnpm tsx scripts/check-db.ts`에서 신청 0건, 구획 102개가 모두 `AVAILABLE`이다.

- [x] **Step 5: 화면을 눈으로 확인**

어드민 쿠키를 넣고 `/admin/bank`를 휴대폰 크기(412px)와 PC 크기(1280px)로 찍어 본다. 미매칭 입금과 기한 지난 미입금이 있는 상태로 본다. 글자가 잘리거나 버튼이 겹치는 곳이 없어야 한다.

---

### Task 10: 운영자 PC — `nightly.py`, `history.js`, `register-task.ps1`

서버 쪽(작업 1~9)이 끝난 뒤에 한다. 시험 스크립트(`run_quick_inquiry.py`, `step2_history.js`)를 운영용으로 다듬는다. 시험 스크립트는 그대로 둔다(잔액 조회와 화면 구조 확인에 쓴다).

**이 작업에서 지키는 순서**

1. 스크립트를 쓰고 단위 테스트를 통과시킨다. 은행에 접속하지 않는다.
2. `nightly.py`의 전송을 개발 서버에 대고 확인한다. 가짜 입금 줄을 쓴다. 은행에 접속하지 않는다.
3. `register-task.ps1`은 문법 검사와 `-WhatIf`만 한다. **등록하지 않는다.**
4. **실제 빠른조회는 운영자에게 묻고 돌린다.** 승인을 받으면 `--dry-run`(조회만, 보내지 않음)으로 한 계좌를 먼저 본다. 표 구조·기간 단추·쪽 넘김이 예상과 다르면 `history.js`를 고친다. 그다음 개발 서버로 보내 본다.

**Files:**
- Create: `scripts/bank-check/history.js`, `scripts/bank-check/nightly.py`, `scripts/bank-check/test_nightly.py`, `scripts/bank-check/register-task.ps1`

**Interfaces:**
- Consumes: `POST /api/bank/ingest`(작업 5)의 본문과 응답, `scripts/bank-check/row-key-vectors.json`(작업 1), `C:\Users\<사용자>\.yeowol\bank.env`(`HOJEONG_ACCOUNT`, `HOJEONG_PASSWORD`, `HOJEONG_BIZNO`, `KJFARM_*`, 새로 `SITE_INGEST_URL`, `SITE_INGEST_TOKEN`)
- Produces:
  - `history.js`가 찍는 줄: `@@STAGE "typed" @@`, `@@PERIOD "1주일" @@`, `@@STAGE "clicked" @@`, `@@DIALOGS [...] @@`, `@@TABLE {"heads":[...],"rows":[[...]]} @@`, `@@MORE false @@`, `@@STAGE "done" @@`. 입력이 어긋나면 `@@STAGE "input-mismatch" @@`, 기간을 못 고르면 `@@PERIOD null @@`과 `@@CONTROLS [...] @@`
  - `nightly.py`: `row_key(corp, tx_at, amount, depositor, balance) -> str`, `parse_rows(table) -> list[dict]`, `parse_output(text) -> dict`, `interpret(marks) -> list[dict]`(실패면 `FetchError(reason, queried, retryable)`), `build_payload(corp, rows, fetched_at) -> dict`, `failure_payload(corp, reason, at) -> dict`, `send(url, token, payload) -> dict`, `blocked_today(state, corp, today) -> bool`, `mask(text, secrets) -> str`, `main(argv) -> int`
  - 기록: `C:\Users\<사용자>\.yeowol\logs\nightly-YYYY-MM.log`(건수만), `nightly-state.json`(그날 조회를 누른 뒤 실패한 계좌)

- [x] **Step 1: 실패하는 테스트 작성**

`scripts/bank-check/test_nightly.py` (새 파일):

```python
# -*- coding: utf-8 -*-
"""nightly.py 의 단위 테스트. 은행에도 홈페이지에도 접속하지 않는다.

실행: python -m unittest discover -s scripts/bank-check -p "test_*.py"
"""
import datetime as dt
import json
import os
import unittest

import nightly

HERE = os.path.dirname(os.path.abspath(__file__))

# 빠른조회 거래내역 화면의 표 머리글 (2026-12-07 실제 조회로 확인).
# 시각 열이 따로 없고 '거래일자' 칸에 날짜와 시각이 함께 있다
HEADS = [
    "구분",
    "거래일자",
    "출금금액(원)",
    "입금금액(원)",
    "거래후잔액(원)",
    "거래내용",
    "거래기록사항",
    "거래점",
]
DEPOSIT = ["1", "2027/02/01 12:34:39", "", "100,000", "1,234,567", "타행이체", "홍길동27", "부천"]


def table(*rows, heads=None):
    return {"heads": heads or HEADS, "rows": [list(r) for r in rows]}


def marks(**over):
    base = {
        "STAGE": ["typed", "clicked", "done"],
        "PERIOD": "1주일",
        "DIALOGS": [],
        "TABLE": table(DEPOSIT),
        "MORE": False,
    }
    base.update(over)
    return base


class RowKeyTest(unittest.TestCase):
    def test_same_as_server(self):
        # 서버의 tests/unit/bank-row-key.test.ts 가 같은 시험값을 쓴다
        with open(os.path.join(HERE, "row-key-vectors.json"), encoding="utf-8") as f:
            vectors = json.load(f)
        self.assertGreater(len(vectors), 0)
        for v in vectors:
            self.assertEqual(
                nightly.row_key(
                    v["corp"], v["txAt"], v["amountKrw"], v["depositor"], v["balanceKrw"]
                ),
                v["rowKey"],
            )

    def test_ignores_spaces_around_depositor(self):
        a = nightly.row_key("HOJEONG", "2027-02-01T12:34:39+09:00", 100000, " 홍길동27 ", 1)
        b = nightly.row_key("HOJEONG", "2027-02-01T12:34:39+09:00", 100000, "홍길동27", 1)
        self.assertEqual(a, b)


class ParseRowsTest(unittest.TestCase):
    def test_reads_deposit_rows_by_header_name(self):
        self.assertEqual(
            nightly.parse_rows(table(DEPOSIT)),
            [
                {
                    "txAt": "2027-02-01T12:34:39+09:00",
                    "amountKrw": 100000,
                    "depositor": "홍길동27",
                    "bankMemo": "타행이체",
                    "balanceKrw": 1234567,
                }
            ],
        )

    def test_column_order_does_not_matter(self):
        rows = nightly.parse_rows(
            table(
                ["김영희88", "500,000", "100,000", "2027-02-02 09:00:05"],
                heads=["거래기록사항", "잔액", "입금액", "거래일시"],
            )
        )
        self.assertEqual(
            rows,
            [
                {
                    "txAt": "2027-02-02T09:00:05+09:00",
                    "amountKrw": 100000,
                    "depositor": "김영희88",
                    "bankMemo": None,
                    "balanceKrw": 500000,
                }
            ],
        )

    def test_date_and_time_in_separate_columns(self):
        rows = nightly.parse_rows(
            table(
                ["2027/02/01", "12:34:39", "100,000", "200,000", "홍길동27"],
                heads=["거래일자", "거래시간", "입금금액", "거래후잔액", "거래기록사항"],
            )
        )
        self.assertEqual(rows[0]["txAt"], "2027-02-01T12:34:39+09:00")

    def test_date_time_in_one_column_named_datetime(self):
        rows = nightly.parse_rows(
            table(
                ["2027.02.01 12:34:39", "100,000", "200,000", "홍길동27"],
                heads=["거래일시", "입금금액", "거래후잔액", "거래기록사항"],
            )
        )
        self.assertEqual(rows[0]["txAt"], "2027-02-01T12:34:39+09:00")

    def test_skips_withdrawals_and_message_rows(self):
        rows = nightly.parse_rows(
            table(
                ["1", "2027/02/01 09:00:00", "50,000", "", "900,000", "인터넷뱅킹", "비료구입", ""],
                DEPOSIT,
                ["조회된 거래내역이 없습니다."],
                ["합계", "", "50,000", "100,000", "", "", "", ""],
            )
        )
        self.assertEqual([r["depositor"] for r in rows], ["홍길동27"])

    def test_empty_depositor_is_kept(self):
        rows = nightly.parse_rows(
            table(["1", "2027/02/01 03:00:00", "", "12", "1,000,012", "예금이자", "", ""])
        )
        self.assertEqual(rows[0]["depositor"], "")
        self.assertEqual(rows[0]["amountKrw"], 12)

    def test_no_rows_is_zero_deposits(self):
        self.assertEqual(nightly.parse_rows(table()), [])

    def test_unreadable_deposit_row_fails_the_whole_table(self):
        # 입금 줄을 빠뜨린 채 '반영됨'으로 보고하면 안 된다
        # 시각이 없다
        with self.assertRaises(ValueError):
            nightly.parse_rows(
                table(["1", "2027/02/01", "", "100,000", "1,234,567", "타행이체", "홍길동27", ""])
            )
        # 잔액을 읽을 수 없다
        with self.assertRaises(ValueError):
            nightly.parse_rows(
                table(["1", "2027/02/01 12:34:39", "", "100,000", "?", "타행이체", "홍길동27", ""])
            )

    def test_missing_column_fails(self):
        with self.assertRaises(ValueError):
            nightly.parse_rows(table(heads=["거래일자", "입금금액", "거래기록사항"]))
        with self.assertRaises(ValueError):
            nightly.parse_rows(table(heads=["입금금액", "거래후잔액", "거래기록사항"]))
        with self.assertRaises(ValueError):
            nightly.parse_rows(table(heads=["이름", "금액"]))


class ParseOutputTest(unittest.TestCase):
    def test_collects_marks(self):
        text = "\n".join(
            [
                "some noise",
                '@@STAGE "typed" @@',
                '@@PERIOD "1주일" @@',
                '[log] @@STAGE "clicked" @@',
                "@@DIALOGS [] @@",
                '@@TABLE {"heads": ["거래일시"], "rows": []} @@',
                "@@MORE false @@",
                '@@STAGE "done" @@',
                "@@BROKEN {not json @@",
            ]
        )
        got = nightly.parse_output(text)
        self.assertEqual(got["STAGE"], ["typed", "clicked", "done"])
        self.assertEqual(got["PERIOD"], "1주일")
        self.assertEqual(got["DIALOGS"], [])
        self.assertEqual(got["TABLE"], {"heads": ["거래일시"], "rows": []})
        self.assertIs(got["MORE"], False)
        self.assertNotIn("BROKEN", got)

    def test_empty_output(self):
        self.assertEqual(nightly.parse_output(""), {"STAGE": []})


class InterpretTest(unittest.TestCase):
    def failure(self, **over):
        with self.assertRaises(nightly.FetchError) as caught:
            nightly.interpret(marks(**over))
        return caught.exception

    def test_ok(self):
        rows = nightly.interpret(marks())
        self.assertEqual(len(rows), 1)
        self.assertEqual(rows[0]["depositor"], "홍길동27")

    def test_zero_rows_is_ok(self):
        self.assertEqual(nightly.interpret(marks(TABLE=table())), [])

    def test_input_mismatch_is_before_query_and_worth_one_retry(self):
        error = self.failure(STAGE=["input-mismatch"])
        self.assertFalse(error.queried)
        self.assertTrue(error.retryable)

    def test_period_not_found_is_before_query(self):
        error = self.failure(STAGE=[], PERIOD=None)
        self.assertFalse(error.queried)
        self.assertFalse(error.retryable)
        self.assertIn("기간", error.reason)

    def test_nothing_ran_is_before_query(self):
        error = self.failure(STAGE=[])
        self.assertFalse(error.queried)

    def test_dialog_after_query_is_a_bank_error(self):
        error = self.failure(DIALOGS=["비밀번호 오류입니다. 계좌 3511404141583"])
        self.assertTrue(error.queried)
        self.assertFalse(error.retryable)
        self.assertIn("은행 알림", error.reason)
        self.assertNotIn("3511404141583", error.reason)

    def test_missing_table_after_query(self):
        self.assertTrue(self.failure(TABLE=None).queried)

    def test_more_pages_after_query(self):
        error = self.failure(MORE=True)
        self.assertTrue(error.queried)

    def test_unreadable_table_after_query(self):
        error = self.failure(TABLE=table(heads=["이름", "금액"]))
        self.assertTrue(error.queried)


class PayloadTest(unittest.TestCase):
    AT = dt.datetime(2027, 2, 1, 21, 0, 41, tzinfo=nightly.KST)

    def test_payload_has_fingerprint_and_no_balance(self):
        rows = nightly.parse_rows(table(DEPOSIT))
        payload = nightly.build_payload("HOJEONG", rows, self.AT)
        self.assertEqual(payload["account"], "HOJEONG")
        self.assertEqual(payload["status"], "OK")
        self.assertEqual(payload["fetchedAt"], "2027-02-01T21:00:41+09:00")
        self.assertEqual(
            payload["rows"],
            [
                {
                    "txAt": "2027-02-01T12:34:39+09:00",
                    "amountKrw": 100000,
                    "depositor": "홍길동27",
                    "bankMemo": "타행이체",
                    # scripts/bank-check/row-key-vectors.json 의 첫 줄
                    "rowKey": "915104c4457e04e89147f032aaf715895de209a2fa1ff60c08976b88a9dace78",
                }
            ],
        )
        self.assertNotIn("1234567", json.dumps(payload))

    def test_zero_rows_is_still_ok(self):
        payload = nightly.build_payload("KJFARM", [], self.AT)
        self.assertEqual(payload["status"], "OK")
        self.assertEqual(payload["rows"], [])

    def test_failure_payload(self):
        payload = nightly.failure_payload("KJFARM", "조회 결과 표를 찾지 못함", self.AT)
        self.assertEqual(
            payload,
            {
                "account": "KJFARM",
                "status": "FAILED",
                "fetchedAt": "2027-02-01T21:00:41+09:00",
                "reason": "조회 결과 표를 찾지 못함",
                "rows": [],
            },
        )

    def test_failure_reason_is_cut_to_200(self):
        payload = nightly.failure_payload("KJFARM", "가" * 300, self.AT)
        self.assertEqual(len(payload["reason"]), 200)


class StateTest(unittest.TestCase):
    def test_blocked_only_on_the_same_day(self):
        state = {"HOJEONG": {"date": "2027-02-01", "reason": "은행 알림"}}
        self.assertTrue(nightly.blocked_today(state, "HOJEONG", "2027-02-01"))
        self.assertFalse(nightly.blocked_today(state, "HOJEONG", "2027-02-02"))
        self.assertFalse(nightly.blocked_today(state, "KJFARM", "2027-02-01"))
        self.assertFalse(nightly.blocked_today({}, "HOJEONG", "2027-02-01"))


class MaskTest(unittest.TestCase):
    def test_hides_secrets_and_long_numbers(self):
        text = nightly.mask("계좌 3511404141583 비밀번호 1234 번호 1234567890", ["1234"])
        self.assertNotIn("3511404141583", text)
        self.assertNotIn("1234567890", text)
        self.assertNotIn("1234", text)

    def test_account_values_checks_format(self):
        env = {"HOJEONG_ACCOUNT": "3511404141583", "HOJEONG_PASSWORD": "12", "HOJEONG_BIZNO": "1"}
        with self.assertRaises(ValueError) as caught:
            nightly.account_values(env, "HOJEONG")
        # 오류 문장에 값이 들어가지 않는다
        self.assertNotIn("3511404141583", str(caught.exception))


if __name__ == "__main__":
    unittest.main()
```

- [x] **Step 2: 테스트가 실패하는지 확인**

Run: `python -m unittest discover -s scripts/bank-check -p "test_*.py"`
Expected: FAIL. `ModuleNotFoundError: No module named 'nightly'`

- [x] **Step 3: 구현**

`scripts/bank-check/history.js` (새 파일):

```js
// 농협 기업뱅킹 '로그인 없이 빠른조회' 거래내역: 입력 → 입금만 → 기간 → 조회 → 표 내보내기
// __ACCOUNT__ / __PASSWORD__ / __BIZNO__ / __PERIOD__ 는 nightly.py 가 채운다. 값은 출력하지 않는다.
// 결과는 '@@이름 JSON @@' 한 줄씩으로 내보낸다. nightly.py 가 읽고, 화면이나 기록에 옮기지 않는다.
// 입력란에 키보드 보안(E2E)이 걸려 있어 fill()은 통하지 않는다. 한 글자씩 키 입력으로 넣는다.
/* eslint-disable @typescript-eslint/no-unused-vars -- Aside REPL 에서 도는 조각이다 */
const mark = (name, value) => console.log('@@' + name + ' ' + JSON.stringify(value) + ' @@');

const bq = await openTab('https://ibz.nonghyup.com/servlet/ICSIP0010I.view');
await sleep(1500);
const dialogs = [];
try {
  bq.on('dialog', async (d) => { dialogs.push(d.message()); try { await d.accept(); } catch (e) {} });
} catch (e) { mark('NOTE', 'dialog handler not available'); }

async function typeInto(selector, text) {
  // click()은 포커스가 안 옮겨질 때가 있어 focus()를 쓴다. 키는 천천히 한 글자씩 누른다.
  await bq.locator(selector).focus();
  await sleep(900);
  for (const ch of text) { await bq.keyboard.press(ch); await sleep(170); }
  await sleep(400);
}
const ACCT = __ACCOUNT__;
await typeInto('#acno', ACCT);
await typeInto('#io_pw_30', __PASSWORD__);
await bq.getByRole('radio', { name: '법인', exact: true }).check();
await sleep(500);
await typeInto('#rlno', __BIZNO__);

// 입금 내역만 본다
await bq.getByRole('radio', { name: '입금', exact: true }).check();

// 조회 기간. 라디오, 링크, 단추 가운데 이름이 같은 것을 고른다
const PERIOD = __PERIOD__;
let periodSet = false;
for (const role of ['radio', 'link', 'button']) {
  const target = bq.getByRole(role, { name: PERIOD, exact: true });
  if ((await target.count()) > 0) {
    if (role === 'radio') await target.first().check();
    else await target.first().click();
    periodSet = true;
    break;
  }
}
mark('PERIOD', periodSet ? PERIOD : null);
if (!periodSet) {
  // 화면이 바뀌었을 때 고칠 수 있게 단추와 라벨의 글자만 내보낸다 (입력값은 들어 있지 않다)
  const controls = await bq.evaluate(() => Array.from(document.querySelectorAll('label, a, button'))
    .map((el) => (el.textContent || '').replace(/\s+/g, ' ').trim())
    .filter((s) => s && s.length <= 12)
    .slice(0, 150));
  mark('CONTROLS', controls);
  throw new Error('조회 기간을 고르지 못해 조회를 누르지 않고 중단함');
}
await sleep(500);

// 조회를 누르기 직전에 확인한다. 값은 내보내지 않고 글자 수만 본다. 암호화 필드는 글자당 32자다.
const chk = await bq.evaluate(() => {
  const len = (id) => (document.getElementById(id).value || '').length;
  const e2e = (n) => Array.from(document.getElementsByName(n)).map((x) => (x.value || '').length).filter((n) => n > 0);
  return { acno: len('acno'), pw: len('io_pw_30'), rlno: len('rlno'), E2E_acno: e2e('E2E_acno'), E2E_pw: e2e('E2E_io_pw_30'), E2E_rlno: e2e('E2E_rlno') };
});
// 하나라도 어긋나면 조회를 누르지 않는다 (틀린 값으로 조회하면 오류 횟수가 쌓인다)
const ok = chk.acno === ACCT.length && chk.pw === 4 && chk.rlno === 10
  && chk.E2E_acno.length === 1 && chk.E2E_acno[0] === 32 * ACCT.length
  && chk.E2E_pw.length === 1 && chk.E2E_pw[0] === 128
  && chk.E2E_rlno.length === 1 && chk.E2E_rlno[0] === 320;
if (!ok) {
  mark('STAGE', 'input-mismatch');
  throw new Error('입력란에 값이 제대로 들어가지 않아 조회를 누르지 않고 중단함');
}
mark('STAGE', 'typed');

await bq.getByRole('link', { name: '조회', exact: true }).click();
mark('STAGE', 'clicked');
await sleep(3500);
mark('DIALOGS', dialogs);

// '거래기록사항' 머리글이 있는 표를 찾아 칸의 글자를 그대로 내보낸다.
// 머리글 이름으로 칸을 고르는 일은 nightly.py 가 한다.
const table = await bq.evaluate(() => {
  const squeeze = (s) => (s || '').replace(/\s+/g, ' ').trim();
  for (const t of Array.from(document.querySelectorAll('table'))) {
    const all = Array.from(t.rows);
    // 표 안의 표(화면 배치용)에 걸리지 않게 그 줄의 칸만 본다
    const head = all.find((tr) => Array.from(tr.cells).some((c) => squeeze(c.textContent).replace(/ /g, '') === '거래기록사항'));
    if (!head) continue;
    return {
      heads: Array.from(head.cells).map((c) => squeeze(c.textContent)),
      rows: all.filter((tr) => tr !== head).map((tr) => Array.from(tr.cells).map((c) => squeeze(c.textContent))),
    };
  }
  return null;
});
mark('TABLE', table);

// 결과가 여러 쪽이면 끝까지 읽지 못한 것이다
const more = await bq.evaluate(() => Array.from(document.querySelectorAll('a, button'))
  .some((el) => /^(다음|더보기|다음페이지)$/.test((el.textContent || '').replace(/\s+/g, '')) && el.offsetParent !== null));
mark('MORE', more);
mark('STAGE', 'done');
```

`scripts/bank-check/nightly.py` (새 파일):

```python
# -*- coding: utf-8 -*-
"""밤 9시 자동 조회.

농협 기업뱅킹 '로그인 없이 빠른조회'로 두 계좌(호정, 케이제이팜)의 최근 입금 내역을 읽어
홈페이지의 입금 수신 주소로 보낸다. 대조와 확정은 홈페이지가 한다.

사용: python scripts/bank-check/nightly.py                 두 계좌를 조회해 보낸다
      python scripts/bank-check/nightly.py --only hojeong  한 계좌만
      python scripts/bank-check/nightly.py --dry-run       조회만 하고 보내지 않는다

지키는 것
- 조회 값과 전송 열쇠는 C:\\Users\\<사용자>\\.yeowol\\bank.env 에서만 읽는다
  (HOJEONG_ACCOUNT / HOJEONG_PASSWORD / HOJEONG_BIZNO, KJFARM_*, SITE_INGEST_URL, SITE_INGEST_TOKEN)
- 값은 임시 스크립트에만 넣고 실행 뒤 지운다. 화면과 기록에 남기지 않는다
- 조회 화면만 다룬다. 입력한 글자 수가 맞을 때만 조회를 누른다 (history.js)
- 조회를 누른 뒤에 실패하면 그 계좌는 그날 다시 조회하지 않는다
  (틀린 값으로 조회가 쌓이면 계좌 비밀번호가 잠길 수 있다)
- 잔액은 지문을 만드는 데만 쓰고 보내지 않는다
- 결과는 C:\\Users\\<사용자>\\.yeowol\\logs\\nightly-YYYY-MM.log 에 건수만 남긴다
"""
import argparse
import datetime as dt
import hashlib
import io
import json
import os
import re
import subprocess
import sys
import tempfile
import unicodedata
import urllib.error
import urllib.request

HOME = os.path.join(os.path.expanduser("~"), ".yeowol")
ENV_PATH = os.path.join(HOME, "bank.env")
LOG_DIR = os.path.join(HOME, "logs")
STATE_PATH = os.path.join(LOG_DIR, "nightly-state.json")
HERE = os.path.dirname(os.path.abspath(__file__))
TEMPLATE_PATH = os.path.join(HERE, "history.js")

CORPS = ("HOJEONG", "KJFARM")
# 조회 기간. 겹쳐 읽어도 홈페이지가 지문으로 걸러 낸다
PERIOD_LABEL = "1주일"
KST = dt.timezone(dt.timedelta(hours=9))
ASIDE_TIMEOUT_SEC = 170
SEND_TIMEOUT_SEC = 60
# 홈페이지가 한 번에 다 처리하지 못하면 같은 내용을 다시 보낸다
MAX_SEND_ROUNDS = 10
# 창 없이 실행될 때(pythonw) 검은 창이 뜨지 않게 한다
NO_WINDOW = getattr(subprocess, "CREATE_NO_WINDOW", 0)


class FetchError(Exception):
    """조회 실패. queried 는 조회 단추를 누른 뒤인지, retryable 은 바로 다시 해 볼 만한지다."""

    def __init__(self, reason, queried, retryable=False):
        super().__init__(reason)
        self.reason = reason
        self.queried = queried
        self.retryable = retryable


def now_kst():
    return dt.datetime.now(KST).replace(microsecond=0)


# ─────────────────────────────────────────────────────────
# 설정과 기록
# ─────────────────────────────────────────────────────────
def load_env(path):
    out = {}
    with open(path, encoding="utf-8") as f:
        for line in f:
            line = line.strip()
            if not line or line.startswith("#") or "=" not in line:
                continue
            key, value = line.split("=", 1)
            out[key.strip()] = value.strip()
    return out


def account_values(env, corp):
    """계좌번호, 계좌 비밀번호, 사업자번호. 형식이 틀리면 ValueError (값은 문장에 넣지 않는다)."""
    acct = env.get(f"{corp}_ACCOUNT", "")
    pw = env.get(f"{corp}_PASSWORD", "")
    biz = env.get(f"{corp}_BIZNO", "")
    ok = acct.isdigit() and pw.isdigit() and len(pw) == 4 and biz.isdigit() and len(biz) == 10
    if not ok:
        raise ValueError(
            f"bank.env 의 {corp}_ACCOUNT(숫자만), {corp}_PASSWORD(숫자 4자리), "
            f"{corp}_BIZNO(숫자 10자리)를 확인하세요"
        )
    return acct, pw, biz


def mask(text, secrets=()):
    """기록에 남기기 전에 조회 값과 긴 숫자를 가린다."""
    for secret in sorted((s for s in secrets if s), key=len, reverse=True):
        text = text.replace(secret, "[가림]")
    return re.sub(r"\d{6,}", "[숫자]", text)


def log(line):
    stamped = f"{now_kst().isoformat()} {line}"
    try:
        os.makedirs(LOG_DIR, exist_ok=True)
        path = os.path.join(LOG_DIR, f"nightly-{now_kst():%Y-%m}.log")
        with open(path, "a", encoding="utf-8") as f:
            f.write(stamped + "\n")
    except OSError:
        pass
    if sys.stdout is not None:
        print(stamped)


def load_state():
    try:
        with open(STATE_PATH, encoding="utf-8") as f:
            state = json.load(f)
        return state if isinstance(state, dict) else {}
    except (OSError, ValueError):
        return {}


def save_state(state):
    os.makedirs(LOG_DIR, exist_ok=True)
    with open(STATE_PATH, "w", encoding="utf-8") as f:
        json.dump(state, f, ensure_ascii=False, indent=2)


def blocked_today(state, corp, today):
    """오늘 이 계좌의 조회가 조회 단추를 누른 뒤에 실패했는가."""
    entry = state.get(corp)
    return isinstance(entry, dict) and entry.get("date") == today


# ─────────────────────────────────────────────────────────
# 지문과 표 읽기
# ─────────────────────────────────────────────────────────
def row_key(corp, tx_at, amount, depositor, balance):
    """입금 지문. 홈페이지의 lib/bank/row-key.ts 와 같은 값을 낸다."""
    text = f"{corp}|{tx_at}|{amount}|{depositor.strip()}|{balance}"
    return hashlib.sha256(text.encode("utf-8")).hexdigest()


# 머리글 이름. 공백과 '(원)'을 지운 뒤 비교한다 (홈페이지의 lib/bank/excel.ts 와 같다)
HEADER_ALIASES = {
    "dateTime": ("거래일시",),
    "date": ("거래일자", "거래일"),
    "time": ("거래시간", "거래시각"),
    "deposit": ("입금금액", "입금액"),
    "balance": ("거래후잔액", "잔액"),
    "depositor": ("거래기록사항", "기록사항"),
    "memo": ("거래내용",),
}
DATE_RE = re.compile(r"(\d{4})\s*[./-]\s*(\d{1,2})\s*[./-]\s*(\d{1,2})")
TIME_RE = re.compile(r"(\d{1,2}):(\d{2})(?::(\d{2}))?")


def header_key(text):
    text = unicodedata.normalize("NFKC", text or "")
    return re.sub(r"\s+", "", re.sub(r"\(.*?\)", "", text))


def find_columns(heads):
    keys = [header_key(h) for h in heads]
    cols = {}
    for name, aliases in HEADER_ALIASES.items():
        for index, key in enumerate(keys):
            if key in aliases:
                cols[name] = index
                break
    missing = [n for n in ("deposit", "balance", "depositor") if n not in cols]
    # 빠른조회 화면의 표는 '거래일자' 칸에 날짜와 시각이 함께 있다 (시각 열이 따로 없다)
    if "dateTime" not in cols and "date" not in cols:
        missing.append("date")
    if missing:
        raise ValueError("표에서 열을 찾지 못함: " + ", ".join(missing))
    return cols


def to_amount(text):
    digits = re.sub(r"[,\s원]", "", text or "")
    return int(digits) if re.fullmatch(r"-?\d+", digits) else None


def to_tx_at(cells, cols):
    """'2027-02-01T12:34:39+09:00'. 날짜나 시각을 읽지 못하면 None.

    시각은 시각 열이 있으면 거기서, 없으면 날짜 칸에서 읽는다.
    """
    date_text = cells[cols["dateTime"]] if "dateTime" in cols else cells[cols["date"]]
    date = DATE_RE.search(date_text)
    time = TIME_RE.search(cells[cols["time"]]) if "time" in cols else None
    time = time or TIME_RE.search(date_text)
    if not date or not time:
        return None
    try:
        stamp = dt.datetime(
            int(date[1]), int(date[2]), int(date[3]),
            int(time[1]), int(time[2]), int(time[3] or 0),
            tzinfo=KST,
        )
    except ValueError:
        return None
    return stamp.isoformat()


def parse_rows(table):
    """표({"heads": [...], "rows": [[...]]}) → 입금 줄.

    출금 줄, 합계 줄, '내역이 없습니다' 줄은 건너뛴다.
    입금 줄인데 일시나 잔액을 읽지 못하면 ValueError 다 (빠뜨린 채 보내지 않는다).
    """
    cols = find_columns(table["heads"])
    width = max(cols.values()) + 1
    out = []
    for cells in table["rows"]:
        if len(cells) < width:
            continue
        amount = to_amount(cells[cols["deposit"]])
        if not amount or amount <= 0:
            continue
        date_text = cells[cols["dateTime"]] if "dateTime" in cols else cells[cols["date"]]
        if not DATE_RE.search(date_text):
            continue
        tx_at = to_tx_at(cells, cols)
        balance = to_amount(cells[cols["balance"]])
        if tx_at is None or balance is None:
            raise ValueError("입금 줄의 일시나 잔액을 읽지 못함")
        memo = cells[cols["memo"]].strip() if "memo" in cols else ""
        out.append(
            {
                "txAt": tx_at,
                "amountKrw": amount,
                "depositor": cells[cols["depositor"]].strip(),
                "bankMemo": memo or None,
                "balanceKrw": balance,
            }
        )
    return out


# ─────────────────────────────────────────────────────────
# 조회 (Aside)
# ─────────────────────────────────────────────────────────
MARK_RE = re.compile(r"@@(\w+) (.*?) @@")


def parse_output(text):
    """history.js 가 찍은 '@@이름 JSON @@' 줄을 모은다. STAGE 는 차례대로 목록에 담는다."""
    marks = {"STAGE": []}
    for name, raw in MARK_RE.findall(text):
        try:
            value = json.loads(raw)
        except ValueError:
            continue
        if name == "STAGE":
            marks["STAGE"].append(value)
        else:
            marks[name] = value
    return marks


def interpret(marks):
    """history.js 의 결과 → 입금 줄. 실패면 FetchError."""
    stages = marks.get("STAGE", [])
    if "clicked" not in stages:
        if "input-mismatch" in stages:
            # 키 입력이 씹힌 것이다. 조회를 누르지 않았으니 한 번 다시 해도 된다
            raise FetchError("입력란에 값이 들어가지 않음", False, retryable=True)
        if "PERIOD" in marks and marks["PERIOD"] is None:
            raise FetchError("조회 기간을 고르지 못함", False)
        raise FetchError("조회 화면을 다루지 못함", False)

    dialogs = marks.get("DIALOGS") or []
    if dialogs:
        shown = " / ".join(str(d)[:60] for d in dialogs[:2])
        raise FetchError("은행 알림: " + mask(shown), True)
    table = marks.get("TABLE")
    if not table:
        raise FetchError("조회 결과 표를 찾지 못함", True)
    if marks.get("MORE"):
        raise FetchError("결과가 여러 쪽이라 끝까지 읽지 못함", True)
    try:
        return parse_rows(table)
    except (ValueError, KeyError, IndexError, TypeError) as error:
        raise FetchError(f"표를 읽지 못함: {error}", True)


def run_history(corp, env):
    """Aside 로 조회 화면을 다루고 history.js 가 찍은 글자를 돌려준다. 값은 임시 파일에만 있다."""
    acct, pw, biz = account_values(env, corp)
    with open(TEMPLATE_PATH, encoding="utf-8") as f:
        template = f.read()
    script = (
        template.replace("__ACCOUNT__", json.dumps(acct))
        .replace("__PASSWORD__", json.dumps(pw))
        .replace("__BIZNO__", json.dumps(biz))
        .replace("__PERIOD__", json.dumps(PERIOD_LABEL, ensure_ascii=False))
    )
    fd, tmp = tempfile.mkstemp(suffix=".js", prefix="yeowol_bank_")
    try:
        with os.fdopen(fd, "w", encoding="utf-8") as f:
            f.write(script)
        done = subprocess.run(
            [
                "aside", "repl", "--agent", "claude-code",
                "--title", "여월농장 입금 자동 조회 (조회만)",
                "--file", tmp,
            ],
            capture_output=True,
            timeout=ASIDE_TIMEOUT_SEC,
            creationflags=NO_WINDOW,
        )
    finally:
        try:
            os.remove(tmp)
        except OSError:
            pass
    return (done.stdout or b"").decode("utf-8", "replace") + (done.stderr or b"").decode(
        "utf-8", "replace"
    )


def fetch_account(corp, env):
    """한 계좌를 조회한다. (입금 줄, 조회한 시각, history.js 의 결과)를 돌려준다. 실패면 FetchError.

    입력란에 값이 안 들어가 조회를 누르지 않은 경우만 한 번 다시 한다.
    """
    last = None
    for _ in range(2):
        try:
            text = run_history(corp, env)
        except subprocess.TimeoutExpired:
            # 어디까지 갔는지 모른다. 조회를 눌렀을 수 있으니 오늘은 다시 하지 않는다
            raise FetchError("시간 초과", True)
        except OSError:
            raise FetchError("Aside 를 실행하지 못함", False)
        marks = parse_output(text)
        try:
            return interpret(marks), now_kst(), marks
        except FetchError as error:
            error.marks = marks
            if not error.retryable:
                raise
            last = error
    raise last


# ─────────────────────────────────────────────────────────
# 전송
# ─────────────────────────────────────────────────────────
def build_payload(corp, rows, fetched_at):
    """홈페이지로 보낼 내용. 잔액은 지문에만 쓰고 넣지 않는다."""
    return {
        "account": corp,
        "status": "OK",
        "fetchedAt": fetched_at.isoformat(),
        "rows": [
            {
                "txAt": row["txAt"],
                "amountKrw": row["amountKrw"],
                "depositor": row["depositor"][:60],
                "bankMemo": row["bankMemo"][:60] if row["bankMemo"] else None,
                "rowKey": row_key(
                    corp, row["txAt"], row["amountKrw"], row["depositor"], row["balanceKrw"]
                ),
            }
            for row in rows
        ],
    }


def failure_payload(corp, reason, at):
    return {
        "account": corp,
        "status": "FAILED",
        "fetchedAt": at.isoformat(),
        "reason": reason[:200],
        "rows": [],
    }


def post_json(url, token, payload):
    data = json.dumps(payload, ensure_ascii=False).encode("utf-8")
    request = urllib.request.Request(
        url,
        data=data,
        method="POST",
        headers={
            "Content-Type": "application/json; charset=utf-8",
            "Authorization": f"Bearer {token}",
        },
    )
    with urllib.request.urlopen(request, timeout=SEND_TIMEOUT_SEC) as response:
        return json.loads(response.read().decode("utf-8"))


def send(url, token, payload):
    """보낸다. 홈페이지가 다 끝내지 못했으면(done: false) 같은 내용을 다시 보낸다.

    이미 넣은 입금은 홈페이지가 건너뛰므로 여러 번 보내도 안전하다.
    """
    total = {"new": 0, "matched": 0, "unmatched": 0, "rematched": 0}
    for _ in range(MAX_SEND_ROUNDS):
        result = post_json(url, token, payload)
        for key in total:
            total[key] += int(result.get(key, 0))
        if result.get("done", True):
            return total
    raise RuntimeError("홈페이지가 끝까지 처리하지 못함")


def describe(error):
    if isinstance(error, urllib.error.HTTPError):
        return f"HTTP {error.code}"
    if isinstance(error, urllib.error.URLError):
        return "홈페이지에 닿지 못함"
    return mask(str(error))


# ─────────────────────────────────────────────────────────
# 실행
# ─────────────────────────────────────────────────────────
def run_account(corp, env, url, token, state, today, dry_run):
    """한 계좌를 조회해 보낸다. 잘 끝났으면 True."""
    if blocked_today(state, corp, today):
        log(f"{corp} SKIP 오늘 조회가 실패해 다시 조회하지 않음 (내일 다시 한다)")
        return False

    try:
        rows, fetched_at, _marks = fetch_account(corp, env)
    except ValueError as error:
        log(f"{corp} FAILED {error}")
        return False
    except FetchError as error:
        if error.queried:
            state[corp] = {"date": today, "reason": error.reason}
            save_state(state)
        log(f"{corp} FAILED {error.reason}")
        controls = getattr(error, "marks", {}).get("CONTROLS")
        if dry_run and controls:
            log(f"{corp} 화면의 단추와 라벨: {mask(' | '.join(map(str, controls)))}")
        if not dry_run:
            try:
                post_json(url, token, failure_payload(corp, error.reason, now_kst()))
            except (urllib.error.URLError, ValueError) as send_error:
                log(f"{corp} SEND_FAILED 실패 보고를 보내지 못함: {describe(send_error)}")
        return False

    if dry_run:
        log(f"{corp} OK rows={len(rows)} (보내지 않음)")
        return True
    try:
        total = send(url, token, build_payload(corp, rows, fetched_at))
    except (urllib.error.URLError, RuntimeError, ValueError) as error:
        log(f"{corp} SEND_FAILED rows={len(rows)} {describe(error)}")
        return False
    log(
        f"{corp} OK rows={len(rows)} new={total['new']} matched={total['matched']} "
        f"unmatched={total['unmatched']} rematched={total['rematched']}"
    )
    return True


def main(argv=None):
    parser = argparse.ArgumentParser(description="여월농장 밤 9시 입금 자동 조회")
    parser.add_argument("--only", choices=[c.lower() for c in CORPS], help="한 계좌만 조회한다")
    parser.add_argument("--dry-run", action="store_true", help="조회만 하고 보내지 않는다")
    args = parser.parse_args(argv)

    try:
        env = load_env(ENV_PATH)
    except OSError:
        log(f"FAILED bank.env 를 읽지 못함: {ENV_PATH}")
        return 1
    # 시험할 때는 환경변수로 바꿔 줄 수 있다
    url = os.environ.get("SITE_INGEST_URL") or env.get("SITE_INGEST_URL", "")
    token = os.environ.get("SITE_INGEST_TOKEN") or env.get("SITE_INGEST_TOKEN", "")
    if not args.dry_run and not (url and token):
        log("FAILED bank.env 에 SITE_INGEST_URL, SITE_INGEST_TOKEN 이 없음")
        return 1

    corps = [args.only.upper()] if args.only else list(CORPS)
    state = load_state()
    today = now_kst().date().isoformat()
    results = [run_account(corp, env, url, token, state, today, args.dry_run) for corp in corps]
    return 0 if all(results) else 1


if __name__ == "__main__":
    # 작업 스케줄러가 pythonw 로 띄우면 표준출력이 없다
    if sys.stdout is not None and hasattr(sys.stdout, "buffer"):
        sys.stdout = io.TextIOWrapper(sys.stdout.buffer, encoding="utf-8", errors="replace")
    sys.exit(main())
```

`scripts/bank-check/register-task.ps1` (새 파일). Windows PowerShell 5.1이 한글을 읽도록 UTF-8 BOM으로 저장한다:

```powershell
<#
.SYNOPSIS
  여월농장 밤 9시 입금 자동 조회를 Windows 작업 스케줄러에 등록한다.

.DESCRIPTION
  매일 21:00에, 지금 로그인한 사용자로 scripts\bank-check\nightly.py 를 실행한다.
  PC가 꺼져 있어 시각을 놓쳤으면 켜진 뒤에 한 번 실행한다.
  조회는 Aside 브라우저로 하므로 사용자가 로그인해 있을 때만 실행된다.

  등록은 배포 때 한다 (설계서 14장 배포 순서 7번). 그 전에는 -WhatIf 로 내용만 본다.

.EXAMPLE
  powershell -ExecutionPolicy Bypass -File scripts\bank-check\register-task.ps1 -WhatIf
  무엇을 등록할지 보여 주고 등록하지 않는다.

.EXAMPLE
  powershell -ExecutionPolicy Bypass -File scripts\bank-check\register-task.ps1
  등록한다. 같은 이름의 작업이 있으면 바꾼다.

.EXAMPLE
  powershell -ExecutionPolicy Bypass -File scripts\bank-check\register-task.ps1 -Remove
  등록을 지운다.
#>
[CmdletBinding(SupportsShouldProcess = $true)]
param(
  [string]$TaskName = 'YeowolFarmBankNightly',
  [string]$At = '21:00',
  [switch]$Remove
)

$ErrorActionPreference = 'Stop'

if ($Remove) {
  if ($PSCmdlet.ShouldProcess($TaskName, '작업 스케줄러에서 지우기')) {
    Unregister-ScheduledTask -TaskName $TaskName -Confirm:$false
    Write-Host "지웠습니다: $TaskName"
  }
  return
}

$script = Join-Path $PSScriptRoot 'nightly.py'
if (-not (Test-Path $script)) { throw "nightly.py 를 찾지 못했습니다: $script" }
$repo = Split-Path (Split-Path $PSScriptRoot -Parent) -Parent

# 검은 창이 뜨지 않는 pythonw 를 먼저 찾는다
$python = Get-Command pythonw.exe -ErrorAction SilentlyContinue
if (-not $python) { $python = Get-Command python.exe -ErrorAction SilentlyContinue }
if (-not $python) { throw 'python 을 찾지 못했습니다. PATH 를 확인하세요.' }

$user = [System.Security.Principal.WindowsIdentity]::GetCurrent().Name

$action = New-ScheduledTaskAction -Execute $python.Source -Argument ('"{0}"' -f $script) -WorkingDirectory $repo
$trigger = New-ScheduledTaskTrigger -Daily -At $At
# StartWhenAvailable: 시각을 놓쳤으면 PC가 켜진 뒤에 실행한다
$settings = New-ScheduledTaskSettingsSet -StartWhenAvailable -AllowStartIfOnBatteries -DontStopIfGoingOnBatteries -MultipleInstances IgnoreNew -ExecutionTimeLimit (New-TimeSpan -Minutes 20)
# Interactive: 사용자가 로그인해 있을 때 그 사용자의 화면에서 실행한다 (비밀번호를 저장하지 않는다)
$principal = New-ScheduledTaskPrincipal -UserId $user -LogonType Interactive -RunLevel Limited

Write-Host "작업 이름 : $TaskName"
Write-Host "실행 시각 : 매일 $At (놓치면 켜진 뒤에 한 번)"
Write-Host "실행 계정 : $user (로그인해 있을 때만)"
Write-Host "실행 명령 : $($python.Source) `"$script`""

if ($PSCmdlet.ShouldProcess($TaskName, '작업 스케줄러에 등록')) {
  Register-ScheduledTask -TaskName $TaskName -Action $action -Trigger $trigger -Settings $settings -Principal $principal -Description '여월농장 입금 자동 조회 (농협 빠른조회, 조회만)' -Force | Out-Null
  Write-Host "등록했습니다. 확인: Get-ScheduledTask -TaskName $TaskName"
}
```

- [x] **Step 4: 단위 테스트 통과 확인**

Run: `python -m unittest discover -s scripts/bank-check -p "test_*.py"`
Expected: `OK`

Run: `pnpm vitest run tests/unit/bank-row-key.test.ts`
Expected: PASS (서버와 PC 스크립트가 같은 시험값으로 같은 지문을 낸다)

- [x] **Step 5: 전송을 개발 서버에 대고 확인 (은행에 접속하지 않는다)**

가짜 입금 줄로 `build_payload` → `send`를 개발 서버에 보낸다. 열쇠는 `.env.local`에서 읽어 환경변수로만 넘긴다. 맞는 신청이 없으므로 미매칭 1건이 생기고, 다시 보내면 0건이다. 끝나면 지운다.

```bash
cd scripts/bank-check && python - <<'EOF'
import datetime as dt, re, sqlite3, urllib.error
import nightly
env = open('../../.env.local', encoding='utf-8').read()
token = re.search(r'^BANK_INGEST_TOKEN=(.+)$', env, re.M).group(1).strip()
url = 'http://localhost:3000/api/bank/ingest'
rows = [{"txAt": "2020-01-02T03:04:05+09:00", "amountKrw": 1, "depositor": "전송시험", "bankMemo": "시험", "balanceKrw": 1}]
at = dt.datetime(2020, 1, 2, 3, 5, 0, tzinfo=nightly.KST)
payload = nightly.build_payload("HOJEONG", rows, at)
print('처음  :', nightly.send(url, token, payload))
print('다시  :', nightly.send(url, token, payload))
try:
    nightly.post_json(url, 'wrong-' + 'x' * 40, payload)
except urllib.error.HTTPError as e:
    print('틀린 열쇠:', e.code)
print('실패 보고:', nightly.post_json(url, token, nightly.failure_payload("KJFARM", "전송 시험", at)))
db = sqlite3.connect('../../local.db')
db.execute("DELETE FROM bank_transactions WHERE depositor_raw = '전송시험'")
db.execute("DELETE FROM bank_syncs WHERE fetched_at = ?", (int(at.timestamp() * 1000),))
db.commit()
print('남은 시험 자료:', db.execute("SELECT (SELECT count(*) FROM bank_transactions) + (SELECT count(*) FROM bank_syncs)").fetchone()[0])
EOF
```

Expected:
```
처음  : {'new': 1, 'matched': 0, 'unmatched': 1, 'rematched': 0}
다시  : {'new': 0, 'matched': 0, 'unmatched': 0, 'rematched': 0}
틀린 열쇠: 401
실패 보고: {'received': 0, 'new': 0, 'matched': 0, 'unmatched': 0, 'rematched': 0, 'done': True}
남은 시험 자료: 0
```

- [x] **Step 6: `register-task.ps1` 문법 검사와 `-WhatIf` (등록하지 않는다)**

```powershell
$errors = $null
[System.Management.Automation.Language.Parser]::ParseFile((Resolve-Path scripts\bank-check\register-task.ps1), [ref]$null, [ref]$errors) | Out-Null
"문법 오류: $($errors.Count)"
powershell -NoProfile -ExecutionPolicy Bypass -File scripts\bank-check\register-task.ps1 -WhatIf
Get-ScheduledTask -TaskName YeowolFarmBankNightly -ErrorAction SilentlyContinue | Measure-Object | ForEach-Object { "등록된 작업: $($_.Count)" }
```

Expected: `문법 오류: 0`, 작업 이름·시각·계정·명령이 한글로 깨지지 않고 나오고 `What if:` 줄이 나온다. `등록된 작업: 0`.

- [x] **Step 7: 실제 빠른조회 (운영자에게 묻고 한다)**

운영자에게 "실제 농협 빠른조회를 돌려도 되는지"를 묻는다. 승인을 받으면:

1. Aside가 실행 중인지 확인한다.
2. `python scripts/bank-check/nightly.py --dry-run --only hojeong` — 조회만 한다. 호정 계좌에는 2026-12-07의 1원 입금(TEST)이 있으므로 `rows=1` 이상이 나와야 한다.
3. `FAILED 조회 기간을 고르지 못함`이면 조회를 누르지 않은 것이다. 함께 찍힌 "화면의 단추와 라벨"을 보고 `PERIOD_LABEL`이나 `history.js`의 기간 고르기를 고친 뒤 다시 한다.
4. 조회를 누른 뒤의 실패(`표를 찾지 못함`, `여러 쪽`, `은행 알림`)면 **그 계좌는 그날 다시 조회하지 않는다.** 원인을 `step2_history.js`가 뜨던 화면 글자와 대조해 고치고, 다른 계좌나 다음 날 확인한다.
5. 조회가 되면 개발 서버로 보낸다: `SITE_INGEST_URL=http://localhost:3000/api/bank/ingest`와 `SITE_INGEST_TOKEN`(`.env.local`의 값)을 환경변수로 주고 `python scripts/bank-check/nightly.py`. 어드민 '입금 대조'에 두 계좌의 "마지막 반영"이 찍히고 1원 입금이 미매칭에 뜨는지 본다. 확인한 뒤 로컬 DB의 시험 자료를 지운다.

승인을 받지 못하면 이 단계는 '남은 것'으로 넘기고 문서에 적는다.

**실행 결과 (2026-12-07~08, 운영자 승인)**

1. 호정 1회 (확인용 스크립트, 보내지 않음): 은행 조회는 성공했다. `1주일` 라디오가 있었고, 알림창과 쪽 넘김이 없었고, 표가 1줄 왔다. 스크립트가 `거래일자` 칸을 읽지 못해 실패로 끝났고, 규칙대로 호정은 그날 막혔다. 날짜 칸 읽기를 고쳤다('실행하면서 달라진 것').
2. 운영자에게 다시 묻고 막힘을 푼 뒤, `nightly.py`로 두 계좌를 한 번씩 조회해 개발 서버로 보냈다: 호정 `rows=1 new=1 unmatched=1`(12/7 12:34 1원, 입금자명 TEST, 거래내용 '폰국민은행'), 케이제이팜 `rows=0`. 어드민 '입금 대조'에 두 계좌의 마지막 반영과 1원 입금이 미매칭으로 나왔다.
3. 저장된 입금을 그대로 다시 보내 `new=0`을 확인했다(은행은 다시 조회하지 않았다). 로컬 DB의 시험 자료를 지웠다. 기록 파일(`logs\nightly-2026-12.log`)에는 계좌와 건수만 남았다.

---

### Task 11: 문서 갱신과 전체 확인

**Files:**
- Modify: `CLAUDE.md`, `docs/01-plan/features/site-renewal-2027.plan.md`(10장), `docs/02-design/features/site-renewal-2027.design.md`(3.4, 4.1, 7장, 13장, 14장, 16장, Version History), `scripts/check-db.ts`, 이 문서(상태, '실행하면서 달라진 것', 체크 표시)

- [x] **Step 1: 전체 확인**

Run: `pnpm test`
Expected: 전체 PASS

Run: `python -m unittest discover -s scripts/bank-check -p "test_*.py"`
Expected: `OK`

Run: `pnpm typecheck` 그리고 `pnpm lint`
Expected: 오류 없음

Run: `pnpm test:e2e`
Expected: 10개 PASS

Run: 개발 서버를 끄고 `pnpm build`, 끝나면 개발 서버를 다시 띄운다
Expected: 빌드 성공. 경로 목록에 `/admin/bank`, `/api/bank/ingest`, `/api/admin/bank/upload`, `/api/admin/bank/transactions/[id]/link`, `/api/admin/bank/transactions/[id]/ignore`, `/api/admin/applications/release-overdue`, `/api/admin/applications/[id]/revive`가 있다.

Run: `pnpm tsx scripts/check-db.ts`
Expected: 로컬 DB에 시험 자료가 남아 있지 않다(신청 0건, 구획 102개 모두 `AVAILABLE`, 입금 0건).

- [x] **Step 2: `scripts/check-db.ts`에 입금 현황 더하기**

회원 출력 다음에 넣는다:

```ts
  const bank = await c.execute(
    'SELECT corp, match_status, COUNT(*) AS cnt FROM bank_transactions GROUP BY corp, match_status ORDER BY corp, match_status'
  )
  console.log('입금 (계좌·대조 상태별):', bank.rows)

  const syncs = await c.execute(
    "SELECT corp, status, COUNT(*) AS cnt, MAX(fetched_at) AS last_ms FROM bank_syncs GROUP BY corp, status ORDER BY corp, status"
  )
  console.log('거래내역 반영 (계좌·결과별):', syncs.rows)
```

- [x] **Step 3: 문서 고치기**

- `CLAUDE.md`: 진행 상태의 4단계를 ✅로, 디렉토리 구조에 `lib/bank/`와 `scripts/bank-check/`의 새 파일, 테이블 수(9개), 환경변수에 `BANK_INGEST_TOKEN`, 명령어에 PC 스크립트 테스트.
- 계획서 10장: "끝난 것"에 4단계를 더하고, "다음은 5단계"로 바꾸고, 5단계를 시작할 때 알아 둘 것을 적는다.
- 설계서: 3.4·7장에 "구현하면서 더한 것(4단계)", 4.1에 `bank_syncs`, 13장에 화면 테스트, 14장 환경변수, 16장에 "4단계에서 확인한 것"과 아직 확인하지 못한 것, Version History.
- 이 문서: 상태 줄, '실행하면서 달라진 것', 체크 표시, 코드 블록을 고친 뒤의 것으로.

---

## 남은 것

### 농협 엑셀 원본(`myexcel.xls`)을 받으면 확정할 것

파일 올리기(`lib/bank/excel.ts`)는 원본 없이 만들었다. 머리글 이름으로 열을 찾으므로 열 순서가 달라도 읽지만, 아래는 원본을 봐야 확정된다.

| 확인할 것 | 지금 한 가정 | 다르면 고칠 곳 |
|---|---|---|
| 파일 형식 | xls(OLE), xlsx(ZIP), 또는 글자로 된 HTML 표·CSV(UTF-8, EUC-KR, UTF-16) | `readGrid()` |
| 머리글 이름 | 거래일시(또는 거래일자+거래시간), 입금금액(입금액), 거래후잔액(잔액), 거래기록사항, 거래내용. 공백과 `(원)`은 무시 | `HEADER_ALIASES` |
| 머리글이 있는 줄 | 파일의 앞 40줄 안 | `HEADER_SEARCH_ROWS` |
| 거래 일시의 모양 | `2027/02/01 12:34:39` 같은 글자이거나 엑셀 날짜 번호. 초까지 있다 | `ymdOf()`, `hmsOf()` |
| 계좌번호가 적힌 곳 | 머리글 위쪽 어딘가에 `351-1404-1415-83` 또는 숫자만. 가려져 있으면 화면에서 고른다 | `corpOf()` |
| **지문이 자동 조회와 같은가** | 엑셀의 일시(초)·입금자명·잔액이 빠른조회 화면의 표와 글자 그대로 같다 | 다르면 같은 입금이 두 길로 들어와 두 번 저장된다(둘째는 미매칭으로 남는다). `rowKeyOf()`에 넣는 값을 양쪽에서 맞춘다 |
| 조회 일시가 파일에 있는가 | 없다고 보고 **올린 시각까지 반영된 것으로** 친다 | 있으면 그 시각을 `fetchedAt`으로 쓴다(`upload/route.ts`). 어제 내려받은 파일을 오늘 올렸을 때 해제 조건이 더 정확해진다 |

원본을 받으면: ① 이름·금액을 지운 사본으로 `tests/unit/bank-excel.test.ts`에 실제 구조의 시험을 더하고, ② 같은 날 자동 조회로 들어온 입금과 지문이 같은지 로컬 DB에서 확인한다(올렸을 때 `new`가 0이어야 한다).

### 실제 빠른조회로 확인할 것 (작업 10의 7번)

| 확인할 것 | 결과 (2026-12-08) |
|---|---|
| 조회 기간을 고르는 단추 | `1주일` 라디오가 있다. **확인함** |
| 결과 표 | 머리글과 본문이 같은 `<table>` 안에 있다. 머리글은 `구분, 거래일자, 출금금액(원), 입금금액(원), 거래후잔액(원), 거래내용, 거래기록사항, 거래점`이고 `거래일자` 칸에 날짜와 시각이 함께 있다. **확인함** |
| 입금이 0건일 때 | 케이제이팜을 0건으로 읽어 보냈다. **확인함** |
| 조회가 잘 됐을 때의 알림창 | 뜨지 않았다. **확인함** |
| `거래내용` 칸 | 보낸 쪽 은행 이름이 온다(예: 폰국민은행) |
| 쪽 넘김 | 1건일 때는 `다음`·`더보기`가 없었다. **입금이 많을 때(접수 첫 주)는 아직 모른다.** 여러 쪽이면 실패로 보고되고(어드민에 사유가 뜬다) 그날은 파일 올리기로 넣는다. 리허설 때 수십 건으로 볼 수는 없으니, 접수 첫날 밤의 결과를 본다 |
| 통장에 찍히는 입금자명 글자 수 한도 | 아직. 리허설 입금으로 확인한다(`홍길동102`처럼 긴 것으로) |

### 배포 때 할 것

1. `BANK_INGEST_TOKEN`을 새로 만들어 Netlify 환경변수에 넣고, 같은 값을 운영자 PC의 `bank.env`에 `SITE_INGEST_TOKEN`으로 넣는다. `SITE_INGEST_URL`은 `https://<사이트>/api/bank/ingest`.
2. `python scripts/bank-check/nightly.py`를 손으로 한 번 돌려 어드민 '입금 대조'에 두 계좌의 "마지막 반영"이 찍히는지 본다.
3. `scripts\bank-check\register-task.ps1`로 밤 9시 작업을 등록한다.
4. 리허설(설계서 13장): 실제 1원 입금 → 밤 9시 자동 조회 → 미매칭 목록에 뜨는지 → 시험 신청을 10만 원으로 바꿔 확정까지.

