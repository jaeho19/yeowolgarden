# 개편 8단계: 통합 시험, 어르신 사용성 점검, 리허설 Implementation Plan

> **상태: 이 PC에서 할 수 있는 것 완료 (2026-12-08). 리허설 G1~G8은 운영자에게 묻고 한다.** 작업 브랜치는 로컬의 `feat/site-renewal-2027`. 커밋하지 않는다.

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** 2월 1일 오전 10시 접수를 열어도 된다는 근거를 만든다. 배포하면 실제 DB가 새 구조로 바뀌고 125구획(3평 46, 5평 79. 2026-12-08에 102구획에서 바꿈)이 들어간다. 접수 첫날처럼 여러 사람이 한꺼번에 들어와도 한 구획에 한 사람만 들어가고 응답이 느려지지 않는다. 어르신이 휴대폰으로 자리를 고르고 신청하고 '내 텃밭'에서 계좌를 찾을 수 있다. 실제 은행·피클과 이어지는 부분은 운영자와 함께 리허설로 확인한다.

**Architecture:** 이 PC에서 할 수 있는 것은 코드와 테스트로 고정한다. 배포 때 DB 준비는 `lib/deploy-db.ts`(검사 → 마이그레이션 → 시드 → 검사)로 두고 Netlify 실제 배포에서만 돌린다. 접수 첫날 시험은 운영 빌드를 띄워 스크립트(`scripts/rehearsal/first-day.ts`)로 가상 회원 수백 명을 보낸다. 사용성은 화면 테스트(`tests/e2e/usability.spec.ts`)가 글자 크기·누르는 곳 크기·가로 넘침·접근성 규칙을 재고, Claude가 화면을 직접 따라가 본 결과와 지인 점검표를 문서로 남긴다. 실제 은행 조회·실제 입금·피클 통화·실제 사이트·실제 DB·Turso 시험 DB는 운영자에게 묻고 한다.

**Tech Stack:** Next.js 16.2 (App Router), Drizzle ORM + libSQL, Vitest 4, Playwright 1.60, `@axe-core/playwright`(새로 더함, 개발용), Netlify.

**설계서:** [site-renewal-2027.design.md](../../02-design/features/site-renewal-2027.design.md) 3.5(DB 변경 적용), 13장 끝(리허설), 14장(배포), 15장의 8번, 16장 '아직 확인하지 못한 것' · **계획서:** 7장 7~8주차, 10장

## Global Constraints

- 커밋·푸시·PR·배포를 하지 않는다. 각 작업의 마지막 단계는 커밋이 아니라 확인 명령이다.
- **실제 사이트·실제 DB·실제 은행 조회·실제 입금·피클 통화·Turso 시험 DB 만들기는 운영자에게 묻고 한다.** 묻기 전에는 개발 서버, 운영 빌드(이 PC), `local.db`, 임시 SQLite 파일만 쓴다.
- 이 저장소는 GitHub 공개 저장소다. 비밀번호·키·토큰 값을 코드, 문서, 테스트, 로그에 적지 않는다. 시험 스크립트의 출력에도 이름·번호를 찍지 않는다.
- 문장의 단일 원본은 가이드라인(v0.5)이다. 화면 문장을 바꿔야 하면 가이드라인 → `lib/faq.ts`·`lib/terms.ts`·`content/pickle-brief.md` 순서로 고치고 `pnpm vitest run tests/unit/guide-copy.test.ts tests/unit/pickle-brief.test.ts`로 본다.
- 한 사람 한 구획. 대리 신청·현장 접수·메시지 발송을 넣지 않는다.
- DB를 바꾸는 함수는 `db: AppDb`를 받고 `writeTx(db, fn)`으로 감싼다. 오류는 `DomainError(code)`.
- 화면은 `.impeccable.md`를 따른다: 이모지·그라데이션 없음, 한국어 라벨, 좌측 정렬, 친근한 존댓말.
- 페이지·라우트 코드를 쓰기 전에 `node_modules/next/dist/docs/`의 해당 문서를 읽는다(AGENTS.md).
- 시험 데이터는 표시로 가려 지운다: 화면 테스트는 `e2e-user-*`, 첫날 시험은 `load-*` 회원과 그 신청. 끝나면 `pnpm tsx scripts/check-db.ts`로 개발용 DB가 처음 상태인지 본다.
- `pnpm build` 전에 개발 서버를 끄고 3000번이 비었는지 본다(`next dev`의 `start-server.js`가 남는다). `pnpm start`도 백그라운드 작업을 멈추면 `next start`가 남는다. 남은 채로 `pnpm dev`를 띄우면 3001번으로 가고, 화면 테스트는 3000번의 옛 서버에 붙는다.

## 계획을 쓰기 전에 확인한 것 (2026-12-08)

| 확인한 것 | 결과 | 계획에 반영 |
|---|---|---|
| 지금 테스트 | `pnpm test` 600개 통과(법인 정보 테스트 3개를 더해 603개), 화면 테스트 33개(7단계 기록) | 각 작업은 이 숫자에서 늘어난다 |
| 법인 정보 | 운영자 노트에서 두 법인의 대표자명·사업자등록번호만 `lib/corps.ts`에 넣었다. 개인정보 보호책임자는 운영자에게 물었다: **두 법인 공통으로 호정 대표, 연락처는 따로 적지 않고 '전화 상담 요청'으로** | 가이드라인 v0.5('먼저 정해 주실 것' 12번을 '정한 것'으로, 1장·13장), 처리방침 10번, `tests/unit/corps.test.ts` |
| 배포 때 마이그레이션 | **설계서 3.5("배포할 때 빌드 단계에서 마이그레이션과 구획 시드를 실행, 실제 배포에서만")가 구현되어 있지 않다.** `netlify.toml`의 빌드 명령은 `pnpm build`(= `next build`)뿐이다. 이대로 배포하면 실제 DB가 옛 구조로 남아 사이트가 멈춘다 | 작업 1 |
| 실제 DB의 처음 상태 | 1차 구축이 `drizzle-kit migrate`로 0000을 적용했다(커밋된 `_journal.json`에 0000 하나). 실제 DB의 `__drizzle_migrations`는 볼 수 없다. 운영자가 12/7에 신청 0건, 접수 꺼짐을 확인했다. 옛 시드는 `CURRENT_SEASON_YEAR=2027`, `RECRUITMENT_OPEN`을 넣었다 | 작업 1의 검사: 기록 없이 테이블만 있으면 멈춘다, 옛 신청이 있으면 지우지 않고 멈춘다, 배포 뒤 시즌 연도가 2027인지 본다 |
| Netlify | 빌드 중 `CONTEXT`가 `production`, `deploy-preview`, `branch-deploy`, `dev` 중 하나다. `netlify.toml`의 `[context.production]`에서 빌드 명령을 따로 줄 수 있다(Netlify 문서) | 실제 배포만 `pnpm db:deploy && pnpm build`. 스크립트도 `CONTEXT`를 한 번 더 본다 |
| 구획 상태 응답 | `/api/plots/status`는 매번 DB를 읽는다(설정 + 구획 102줄), `no-store`. 지도 화면은 화면이 보일 때만 20초마다 부른다. 요청 제한은 없다 | 작업 2에서 응답 시간과 하루 읽기 줄 수를 재고, 필요할 때만 CDN 캐시를 둔다 |
| 동시 신청 | 같은 구획 10명 → 1명은 DB 테스트로 고정(로컬 파일, 연결 셋). Turso 서버 드라이버로는 해 보지 않았다. 이 PC에 `turso`·`sqld`가 없다 | 작업 2의 스크립트를 로컬에서 돌리고, Turso 시험 DB는 운영자에게 묻는다(리허설 G5) |
| 지도에서 누르기 | 확대·축소 버튼이 있고, 구획을 살짝 빗나가게 눌러도 가장 가까운 구획을 잡는다. 두 손가락으로 지도를 움직인다(`cooperativeGestures`). 첫 화면에서 구획 하나가 몇 픽셀인지는 재지 않았다 | 작업 3에서 잰다 |
| 개발 서버 | 3000번에 떠 있다 | 화면 테스트에 그대로 쓰고, 운영 빌드 전에 끈다 |

## 설계와 다르게 한 것, 더한 것

| 설계서 | 이 계획 | 이유 |
|---|---|---|
| 3.5: 빌드 단계에서 마이그레이션·시드 | 그대로 하되 앞뒤로 검사한다. 옛 신청이 남아 있거나 마이그레이션 기록이 없으면 빌드를 멈춘다(배포가 실패하고 지금 사이트가 그대로 남는다) | 실제 DB를 볼 수 없으니, 모르는 상태에서 표를 지우는 일이 없게 |
| 13장: 동시 신청은 DB 테스트 | 운영 빌드에 HTTP로 가상 회원을 보내는 스크립트를 더한다(인증·요청 검증·`writeTx` 전부를 지난다) | 접수 첫날의 실제 길과 같게 |
| 16장: 부하 "느리면 CDN 캐시 검토" | 응답 시간과 Turso 읽기 줄 수 추정을 함께 적고 판단한다 | 느리지 않아도 무료 사용량을 넘길 수 있다 |
| 15장 8번: 어르신 사용성 점검 | 자동 검사(글자 크기, 누르는 곳 크기, 가로 넘침, 글자 키우기, 접근성 규칙) + Claude가 휴대폰 크기로 따라가 보기 + 지인 점검표 | 지인 점검 전에 고칠 수 있는 것을 먼저 고친다 |

## 파일 구조

| 파일 | 역할 | 작업 |
|---|---|---|
| `lib/deploy-db.ts` | 배포 때 DB 준비: 검사 → 마이그레이션 → 시드 → 검사, 보고 | 1 |
| `scripts/deploy-db.ts`, `package.json`(`db:deploy`), `netlify.toml`(`[context.production]`) | 실제 배포에서만 부른다 | 1 |
| `tests/db/deploy-db.test.ts` | 빈 DB, 1차 구축 상태의 DB, 옛 신청이 있는 DB, 기록 없는 DB, 다시 돌리기 | 1 |
| `scripts/rehearsal/first-day.ts` | 접수 첫날 시험(같은 구획 몰림, 여러 구획 동시 신청, 상태 조회 부하), 끝나면 지운다 | 2 |
| `tests/e2e/helpers.ts` | 두 번째 시험 회원, 기한 당기기 | 4 |
| `tests/e2e/usability.spec.ts` | 글자 크기, 누르는 곳, 가로 넘침, 글자 키우기, 접근성 규칙, 지도의 구획 크기 | 3 |
| `tests/e2e/season-flow.spec.ts` | 두 회원이 같은 구획 → 한 명만, 다른 회원 지도에 반영, 기한 지난 미입금 → 일괄 해제 → 다시 선택 가능 | 4 |
| 사용성에서 찾은 화면들 (`components/public/*`, `app/(public)/*`) | 고칠 것 | 3 |
| `docs/03-do/features/site-renewal-2027-step8-usability.md` | Claude가 따라가 본 기록, 지인 점검표 | 3 |
| `app/(public)/privacy/page.tsx` | 피클 '나라' 칸 | 5 |
| 이 문서의 '리허설'·'배포 전 점검표', 설계서 3.5·13·14·16장, 계획서 10장, `CLAUDE.md` | 문서 | 6 |

---

### Task 1: 배포 때 DB 준비 (설계서 3.5)

**Interfaces:**

```ts
// lib/deploy-db.ts
export interface DeployDbReport {
  before: { tables: string[]; appliedMigrations: number; legacyApplications: number | null }
  after: { appliedMigrations: number; plots: { total: number; inserted: number }; seasonYear: number; recruitmentOpen: boolean }
}
/** 배포 직전 DB를 새 구조로 맞춘다. 이상하면 아무것도 바꾸지 않고 DeployDbError 를 던진다 */
export async function prepareDeployDb(client: Client, opts: { migrationsFolder: string }): Promise<DeployDbReport>
export class DeployDbError extends Error {}  // 빌드 로그에 그대로 찍을 한국어 문장
```

규칙:
- **먼저 본다(바꾸지 않는다).** `sqlite_master`의 테이블 목록, `__drizzle_migrations`의 줄 수.
  - 앱 테이블(`applications`, `plots`, `settings` 등)이 있는데 `__drizzle_migrations`가 없으면 멈춘다: "마이그레이션 기록 없이 테이블이 있습니다. 실제 DB 상태를 손으로 확인해야 합니다."
  - 옛 구조를 지우는 0001이 아직이고(기록 2줄 미만) 옛 `applications`에 줄이 있으면 멈춘다: "옛 신청 N건이 있습니다. 어드민에서 내려받아 보관하고 지운 뒤 다시 배포하세요." 숫자만 찍고 이름·번호는 찍지 않는다.
- 마이그레이션(`drizzle-orm/libsql/migrator`의 `migrate`) → `seedPlots`, `seedSettings`(이미 있는 값은 그대로).
- **뒤에 본다.** 구획 수가 도형 파일의 102개와 같다, `CURRENT_SEASON_YEAR`가 `SITE_SEASON_YEAR`(2027)와 같다. 다르면 멈춘다(사이트가 빈 지도를 보이게 된다).
- 다시 돌려도 바뀌는 것이 없다.
- `scripts/deploy-db.ts`: `CONTEXT !== 'production'`이면 "실제 배포가 아니라 건너뜁니다"를 찍고 끝낸다. `--local`을 주면 `TURSO_DATABASE_URL`이 `file:`일 때만 돈다(이 PC 시험용). 보고는 숫자와 테이블 이름만 찍는다.
- `package.json`: `"db:deploy": "tsx scripts/deploy-db.ts"`. `netlify.toml`: `[context.production] command = "pnpm db:deploy && pnpm build"`. 미리보기·브랜치 배포는 지금처럼 `pnpm build`.

- [x] **Step 1: 테스트를 쓴다** — `tests/db/deploy-db.test.ts` (임시 SQLite 파일)
  1. 빈 DB → 마이그레이션 6개, 구획 125, 시즌 2027, 접수 꺼짐 (구획 크기·모종을 더한 뒤. 처음에는 5개, 102)
  2. 1차 구축 상태(0000만 적용, 옛 `settings`에 `CURRENT_SEASON_YEAR=2027`·`RECRUITMENT_OPEN=false`, 옛 `plots` 300줄, 옛 신청 0건) → 성공, 접수는 꺼진 채, 공지(`announcements`)는 남는다
  3. 1차 구축 상태 + 옛 신청 1건 → `DeployDbError`('옛 신청 1건'), 테이블이 그대로다
  4. 테이블은 있는데 `__drizzle_migrations`가 없다 → `DeployDbError`
  5. 두 번 돌리면 두 번째는 마이그레이션 0개·구획 새로 넣은 것 0개
  6. 시즌 연도 설정이 2026이면 → `DeployDbError`
- [x] **Step 2: 실패를 확인한다** — Run: `pnpm vitest run tests/db/deploy-db.test.ts`
- [x] **Step 3: 구현한다** — `lib/deploy-db.ts`, `scripts/deploy-db.ts`, `package.json`, `netlify.toml`
- [x] **Step 4: 통과를 확인한다** — 같은 명령, `pnpm typecheck`. 이 PC에서 빈 임시 파일로 `CONTEXT=production`과 `--local`을 각각 돌려 보고, `CONTEXT` 없이 돌리면 건너뛰는 것을 본다

---

### Task 2: 접수 첫날 시험 (동시 신청, 상태 조회 부하)

**스크립트:** `pnpm tsx scripts/rehearsal/first-day.ts --base http://localhost:3000 [--users 300] [--minutes 3] [--rush 30]`

- `.env.local`의 `TURSO_DATABASE_URL`이 `file:`가 아니면 멈춘다(실제 DB 금지). 운영자가 Turso 시험 DB를 허락하면 그때 `--allow-remote`를 더한다(G5).
- 준비: 접수 설정을 기억해 두고 연다. 가상 회원 `load-0001`…을 `users`에 넣고 회원 세션 쿠키를 앱과 같은 방식으로 만든다(`next-auth/jwt`의 `encode`, `tests/e2e/helpers.ts`와 같다).
- 1단계 몰림: `--rush`명이 같은 구획에 같은 순간 `POST /api/applications`. 기대: 성공 1, 나머지는 `PLOT_TAKEN`. 500·`BUSY`가 없어야 한다.
- 2단계 동시 신청: 서로 다른 구획 50곳에 50명이 같은 순간 신청. 기대: 모두 성공, 구획 표와 신청 표가 맞는다.
- 3단계 조회: `--users`명이 20초마다(시작을 흩어서) `GET /api/plots/status`를 `--minutes`분 동안. 응답 시간 p50·p95·최대, 오류 수.
- 보고: 단계별 숫자, 초당 요청 수, Turso 읽기 줄 수 추정(요청당 읽는 줄 × 시간당 요청). 이름·번호는 찍지 않는다.
- 끝: 가상 회원의 신청·변경 기록·회원을 지우고 구획을 풀고 접수 설정을 되돌린다. 중간에 끊겨도 다음 실행이 먼저 지운다.

- [x] **Step 1:** 신청 API의 요청 본문(`lib/schemas/`)과 응답 코드를 확인하고 스크립트를 쓴다
- [x] **Step 2:** 개발 서버에서 작게(`--users 20 --minutes 1 --rush 10`) 돌려 스크립트를 확인한다
- [x] **Step 3:** 개발 서버를 끄고 `pnpm build` → `pnpm start`(운영 빌드)로 기본값을 돌린다. 결과를 아래 '실행 결과'에 적는다
- [x] **Step 4:** 결과로 판단한다. p95가 1초를 넘거나 하루 읽기 추정이 Turso 무료 한도를 위협하면 `/api/plots/status`에 짧은 CDN 캐시를 둔다(신청은 서버가 막으므로 몇 초 늦게 보여도 겹치지 않는다). 아니면 두지 않는다
- [x] **Step 5:** `pnpm tsx scripts/check-db.ts`로 개발용 DB가 처음 상태인지 본다. 개발 서버를 다시 띄운다

---

### Task 3: 어르신 사용성 점검

**자동 검사** `tests/e2e/usability.spec.ts` (Pixel 7, 그리고 360px 폭):

| 검사 | 기준 | 근거 |
|---|---|---|
| 가로 넘침 | 공개 페이지·`/apply`·`/apply/<번호>`(로그인)·`/my`(입금 대기)·`/contact`·`/login`에서 `scrollWidth ≤ innerWidth` | 옆으로 밀리는 화면은 어르신이 놓친다 |
| 글자 크기 | 본문 문단·목록·입력칸 16px 이상, 보이는 글자는 모두 14px 이상 | 휴대폰 기본 글자 크기 |
| 누르는 곳 | 버튼·입력칸·체크박스(라벨 포함)·헤더·하단 고정 버튼은 44×44px 이상, 그 밖의 링크는 24×24px 이상(문장 안 링크 제외) | WCAG 2.5.5 / 2.5.8 |
| 글자 키우기 | 기본 글자를 130%로 키워도 가로 넘침이 없고 주요 버튼이 화면 안에 있다 | 휴대폰 '큰 글꼴' 설정 |
| 접근성 규칙 | axe-core에서 `serious`·`critical` 없음(대비, 라벨, 버튼·링크 이름, 그림 설명). 지도 캔버스는 뺀다 | |
| 지도 | 첫 화면에서 가장 작은 구획의 화면 크기와, 빗나가게 눌러도 잡히는 거리를 잰다. 둘을 합쳐 44px 이상 | 손가락으로 구획 누르기(설계서 16장) |

**따라가 보기:** Claude가 360px 폭으로 "처음 온 사람이 자리를 고르고 신청하고 계좌를 찾는" 길과 "전화 상담 요청" 길을 따라가며 화면을 찍는다. 막힐 곳(어려운 말, 다음에 할 일이 안 보임, 작은 글자, 오류 문장)을 적고 고칠 수 있는 것은 고친다. 문장을 바꿀 때는 가이드라인 문장이면 가이드라인부터.

**지인 점검표:** `docs/03-do/features/site-renewal-2027-step8-usability.md`에 운영자가 지인 3~5명과 할 과제 여섯(자리 고르기, 카카오 로그인, 신청, 계좌·입금자명 찾기, 다른 이름으로 입금했어요, 전화 상담 요청), 지켜볼 것, 묻는 말, 기록표를 쓴다. 실제 로그인은 지인의 계정이므로 개발 서버가 아니라 배포 뒤 실제 사이트(접수 꺼짐 상태)에서 하는 것으로 적는다.

- [x] **Step 1:** `pnpm add -D @axe-core/playwright`. 검사를 쓰고 돌려 지금 어긋나는 곳을 모은다 — Run: `pnpm exec playwright test tests/e2e/usability.spec.ts`
- [x] **Step 2:** 따라가 보기, 화면 찍기, 기록
- [x] **Step 3:** 고친다. 문장은 가이드라인 순서로. Run: `pnpm exec playwright test tests/e2e/usability.spec.ts`, `pnpm vitest run tests/unit/guide-copy.test.ts`
- [x] **Step 4:** 지인 점검표를 쓴다

---

### Task 4: 한 시즌 흐름 화면 시험

`tests/e2e/season-flow.spec.ts` — 이미 있는 화면 테스트가 따로 보는 것을 사람 둘로 이어 본다.

1. **같은 구획에 둘:** 시험 회원 1·2가 각자 브라우저에서 같은 구획의 신청 화면을 열고 거의 동시에 [신청]. 한 명은 '내 텃밭'으로, 한 명은 "방금 다른 분이 먼저 신청했습니다"와 가까운 빈 구획 안내를 본다.
2. **다른 사람 화면에 반영:** 회원 2의 `/apply`(목록 보기)에서 그 구획이 '신청 중'으로 보인다(새로고침 또는 20초 갱신).
3. **기한 지난 미입금 → 해제:** 회원 1의 입금 기한을 DB에서 어제로 당긴다 → 두 계좌의 반영 기록을 기한 뒤로 넣는다(수신 주소, 시험 입금 0건) → 어드민 '입금 대조'의 기한 지난 미입금에서 [일괄 해제] → 그 구획이 다시 '선택 가능' → 회원 1의 '내 텃밭'에 해제 안내.

`tests/e2e/helpers.ts`: `E2E_USER_2`(`e2e-user-2`), `memberCookie(userId?)`, 기한 당기기 도우미. 정리 함수는 `e2e-user-%` 둘 다 지운다.

- [x] **Step 1:** 테스트를 쓰고 돌린다 — Run: `pnpm exec playwright test tests/e2e/season-flow.spec.ts`
- [x] **Step 2:** 실패하면 원인을 찾아(systematic-debugging) 앱이나 테스트를 고친다
- [x] **Step 3:** 전체 화면 테스트 — Run: `pnpm test:e2e`

---

### Task 5: 처리방침의 피클 '나라' 칸

- [x] 피클 공식 개인정보 처리방침(계획서 '참고 자료'의 피클 공식 자료)에서 정보를 어느 나라에 두는지 찾는다. 찾으면 `PROCESSORS`의 피클 '나라'를 채우고, 가이드라인 13장에 한 줄 더한다. 분명하지 않으면 '—'로 두고 운영자에게 확인할 일로 남긴다(지어내지 않는다)
- [x] Run: `pnpm exec playwright test tests/e2e/public-pages.spec.ts`

---

### Task 6: 문서, 리허설 준비, 전체 확인

- [x] **Step 1:** 이 문서에 '리허설(운영자와 함께)'과 '배포 전 점검표'를 채운다(아래 틀). 설계서 3.5(검사 규칙), 13장(첫날 시험·사용성·흐름 시험), 14장(배포 순서에 `db:deploy`, 미리보기 배포 DB 분리), 16장(이번에 확인한 것), 계획서 10장, `CLAUDE.md`(명령어 `pnpm db:deploy`·첫날 시험, 진행 상태)
- [x] **Step 1-1:** 접수 공지 초안(계획서 7장 8주차)을 가이드라인 문장으로 쓴다: 접수 시작 일시, 신청 방법 네 줄, 한 사람 한 구획, 입금 기한·입금자명, 확인은 '내 텃밭'에서, 문의는 전화 상담 요청. 운영자가 어드민 공지사항에 올린다(올리는 것은 배포 뒤 운영자)
- [x] **Step 2:** Run: `pnpm test && pnpm typecheck && pnpm lint`. 개발 서버를 끄고 `pnpm build`. 개발 서버를 다시 띄우고 `pnpm test:e2e`, `python -m unittest discover -s scripts/bank-check -p "test_*.py"`. 끝나면 `pnpm tsx scripts/check-db.ts`
- [ ] **Step 3:** 운영자에게 리허설 항목(G1~G8)을 물어 허락받은 것부터 한다

---

## 리허설 (운영자와 함께, 묻고 한다)

| # | 무엇을 | 누가·어디서 | 확인할 것 | 상태 |
|---|---|---|---|---|
| G1 | 실제 1원 입금(입금자명을 `홍길동102`처럼 길게) → `nightly.py --only <계좌>`로 이 PC 개발 서버에 보내기 → 미매칭 목록 → 시험 신청에 연결 | 운영자가 입금, Claude가 조회(운영자 허락 뒤) | 통장에 찍히는 입금자명 글자 수, 미매칭 표시, 연결하면 확정 | 묻기 전 |
| G2 | 빠른조회를 한 시간 간격으로 3~4번 | 운영자 PC | 막히지 않는지(접수 첫 3일 한 시간마다 조회의 근거) | 묻기 전 |
| G3 | 화면이 잠긴 운영자 PC에서 조회 | 운영자 PC | Aside가 잠금 화면에서도 조회되는지 | 묻기 전 |
| G4 | 피클 시험 통화 | 운영자 | 발신 번호가 02로 시작하는지, 요청문의 '이번 작업'대로 하는지, 하루 한도 | 묻기 전 |
| G5 | Turso 빈 시험 DB | 운영자 계정에 DB를 만들고 접속값을 이 PC `.env` 파일에만 | `db:deploy`가 Turso에서 도는지, 첫날 시험(`--allow-remote`)에서 `BUSY`·지연 | 묻기 전 |
| G6 | 운영자 휴대폰으로 어드민 '전화 요청' 열기 | 운영자 휴대폰 | 클립보드 복사가 막힐 때 손으로 복사하는 칸이 쓸 만한지 | 묻기 전 |
| G7 | 지인 3~5명 사용성 점검 | 운영자, 배포 뒤 실제 사이트(접수 꺼짐) | 점검표(`site-renewal-2027-step8-usability.md`) | 배포 뒤 |
| G8 | 농협 거래내역 엑셀 원본 | 운영자가 파일 전달 | 파일 올리기의 열 구성, 지문이 빠른조회와 같은지(4단계 '남은 것') | 파일 기다림 |

## 배포 전 점검표

설계서 14장의 배포 순서에 이번 작업 결과를 합쳤다. 배포는 운영자가 "배포하자"고 한 뒤에 한다.

**배포 전 (운영자)**

- [x] 실제 사이트에 옛 신청이 없는지. 12/7에 0건이었고 접수를 껐다. 그 뒤 들어왔으면 `db:deploy`가 "옛 신청 N건이 있습니다"로 빌드를 멈추고 지금 사이트가 그대로 남는다. 그때는 목록을 내려받아 보관하고 지운 뒤 다시 배포한다
- [x] Netlify 환경변수 (2026-12-25: `BANK_INGEST_TOKEN`을 새로 넣고 `BANK_INFO_DISPLAY`를 지웠다. `TURSO_AUTH_TOKEN`은 Production에만 있어서 미리보기는 실제 DB에 닿지 않는다. 미리보기는 끄지 않았다)
  - `TURSO_DATABASE_URL`, `TURSO_AUTH_TOKEN`: **범위(scope)에 Builds가 있어야 한다**(빌드 때 `db:deploy`가 읽는다. 기본값은 모든 범위). 없으면 "TURSO_DATABASE_URL 이 없습니다"로 빌드가 멈춘다
  - 미리보기가 실제 DB를 쓰지 않게: 두 값을 Production 맥락에만 두고 Deploy Previews·Branch deploys를 끈다. 값만 빼고 미리보기를 켜 두면 `lib/db.ts`가 오류를 내 미리보기 빌드가 실패할 수 있다
  - `BANK_INGEST_TOKEN`: 새로 만든 32자 이상 값. 같은 값을 운영자 PC `bank.env`의 `SITE_INGEST_TOKEN`에
  - `BANK_INFO_DISPLAY`, `OPERATOR_PHONE`: 남아 있으면 지운다
- [x] **처리방침 시행일을 배포하는 날로 넣는다**(운영자, 2026-12-08): 배포하는 커밋에서 `lib/privacy-policy.ts`의 `PRIVACY_EFFECTIVE_DATE`를 그날 날짜(`'YYYY-MM-DD'`, 한국 날짜)로. 비어 있거나 배포일보다 뒤면 실제 배포의 `check:deploy`가 DB를 건드리기 전에 빌드를 멈춘다. 한 번 넣은 뒤에는 처리방침 내용을 바꿀 때만 고친다
- [x] **쓰지 않는 사진 두 장(`KakaoTalk_20260516_150830179_02.jpg`, `_03.jpg`)이 저장소에서 빠졌는지**(운영자, 2026-12-25): `git ls-files 사진 public/gallery`에 `_02`, `_03`이 없어야 한다. 파일은 운영자 PC와 저장소 밖 사본에 둔다

**배포**

- [x] (2026-12-25 배포, PR #11. 빌드 로그 대신 실제 사이트에서 구획 125개·신청 0건·접수 꺼짐을 확인했다) 실제 배포의 빌드 로그에 `[check:deploy] 통과`, 이어서 `[db:deploy] 후: 마이그레이션 6개, 구획 125개 (새로 넣은 것 125개), 시즌 2027년, 접수 꺼짐`이 찍힌다. `[db:deploy] 멈춤:`이면 그 문장대로 하고 다시 배포한다

**배포 뒤, 2월 1일 전 (운영자, 필요하면 Claude와)**

- [x] (2026-12-25 In production. 심사 필요 없음) 구글 콘솔 `Audience`에서 **Publish app** (새 처리방침이 올라간 뒤). 누르지 않으면 구글 로그인은 테스트 사용자만 된다
- [ ] 실제 사이트에서 카카오·구글 로그인, 어드민 로그인 (2026-12-25: 어드민과 구글은 확인. 카카오는 로그인 창이 뜨는 것까지)
- [ ] 운영자 PC: `bank.env`에 `SITE_INGEST_URL`·`SITE_INGEST_TOKEN`(2026-12-25 넣음. 열쇠가 맞는 것까지 확인), `nightly.py`를 손으로 한 번(반영 기록이 대시보드에 뜬다), `register-task.ps1`로 작업 등록(밤 9시 + 2/1~2/3 오전 10시~밤 10시 한 시간마다. 2026-12-25 등록함. 첫 조회 결과를 대시보드에서 본다)
- [ ] 리허설 G1(1원 입금이 미매칭으로 뜨고 연결하면 확정), G7(지인 점검, 접수를 잠깐 여는 법은 사용성 문서 3장)
- [ ] 시험 데이터 정리: 시험 신청은 어드민에서 운영자가 취소, 시험 입금은 '무관한 입금'
- [ ] (2026-12-25 스위치를 켰고, 운영자 시험을 위해 접수 시작을 2026-12-25 오전 8시로 당겨 두었다. **시험이 끝나면 되돌린다**) 어드민 설정의 시즌 일정이 접수 시작 2027-02-01 오전 10시, 환불 마감일 2027-03-31, 개장일 2027-04-02인지. **접수 스위치를 켠다**(시작 시각 전에는 열리지 않고 그 시각에 저절로 열린다)
- [x] (2026-12-25 올리고 고정) 접수 공지를 올린다: `content/notice-2027-recruitment.md`의 제목과 내용을 어드민 공지사항에 붙여 넣고 고정

**2월 1일~3일**

- [ ] 운영자 PC를 오전 10시~밤 10시 켜 두고 Aside를 띄워 둔다. 대시보드의 '거래내역 반영'을 하루 한두 번 본다(조회를 누른 뒤 실패한 계좌는 그날 더 조회하지 않는다)

**나중에**

- [ ] 5월: 브이월드 개발키 연장(2027-06-07 만료)
- [ ] 2028-11-30 전: 보관 기간이 지난 개인정보를 지우는 스크립트(설계서 12장)

## 실행 결과

**작업 1. 배포 때 DB 준비** — `lib/deploy-db.ts`, `scripts/deploy-db.ts`, `pnpm db:deploy`, `netlify.toml [context.production]`. DB 테스트 6개 통과. 이 PC에서 돌려 본 결과:

| 경우 | 결과 |
|---|---|
| `CONTEXT` 없이 | `실제 배포가 아니라 건너뜁니다 (CONTEXT=없음)`, 종료 0 |
| `--local`, 빈 파일 | 전: 테이블 0개, 마이그레이션 0개 → 후: 마이그레이션 5개, 구획 102개(새로 102), 시즌 2027년, 접수 꺼짐 |
| 같은 파일에 한 번 더 | 전: 테이블 9개, 마이그레이션 5개 → 후: 새로 넣은 구획 0개 |
| 다시 (2026-12-08, 구획 크기 두 가지와 모종 0005 뒤) `--local`, 빈 파일 → 한 번 더 | 후: 마이그레이션 6개, 구획 125개(새로 125), 시즌 2027년, 접수 꺼짐 → 두 번째는 새로 넣은 것 0개 |
| `CONTEXT=production`, 빈 파일 | 위와 같다 |
| `--local`, 원격 주소 | `--local 은 로컬 SQLite 파일(file:)에서만 돕니다`, 종료 1 |

**작업 2. 접수 첫날 시험** — 운영 빌드(`pnpm build` → `pnpm start`, 로컬 SQLite 파일)에서 기본값으로 돌렸다.

| 단계 | 요청 | 결과 | 응답 시간 |
|---|---|---|---|
| 같은 구획에 30명 동시에 | 30 | 201×1, 409 `PLOT_TAKEN`×29. DB에도 그 구획 신청 1건. 500·`BUSY` 없음 | p50 138ms, p95 176ms, 최대 178ms |
| 서로 다른 구획 50곳에 50명 동시에 | 50 | 201×50. 구획 표와 신청 표가 맞는다(51/51) | p50 186ms, p95 320ms, 최대 337ms |
| 300명이 20초마다 구획 상태 조회, 3분 | 2,696 | 모두 200. 초당 13.5요청 | p50 19ms, p95 23ms, 최대 29ms |

판단: **구획 상태 응답에 CDN 캐시를 두지 않는다.** p95가 1초보다 한참 짧다. 읽기는 요청마다 약 109줄(구획 102 + 설정)이라 300명이 지도를 쉬지 않고 보면 시간당 약 529만 줄이다. Turso 무료 요금제는 한 달 5억 줄이고(turso.tech/pricing), 넘으면 쿼리가 `BLOCKED`로 실패한다(Turso 문서). 300명이 94시간을 쉬지 않고 봐야 닿는 양이라 접수 첫 3일에는 걱정하지 않아도 된다. 지도는 화면이 보일 때만 갱신한다. 시험이 끝나고 개발용 DB는 처음 상태다(가상 회원·신청·기록 0, 접수 설정 되돌림).

**작업 3. 어르신 사용성 점검** — 자세한 것은 [사용성 문서](site-renewal-2027-step8-usability.md). 자동 검사 5개(412px·360px 공개 페이지 열한 곳, 글자 130%, 로그인한 회원의 신청·내 텃밭, 지도 구획 크기)를 만들고 어긋난 곳을 고쳤다. 지도 첫 화면의 구획이 7px이라 **구획이 24px보다 작게 보일 때 누르면 먼저 확대한다.** 지도 안내 문장을 지도 위로 올렸고, 휴대폰 번호 보기 글자를 `예) 010-1234-5678`로 바꿨다.

**작업 4. 한 시즌 흐름** — `tests/e2e/season-flow.spec.ts` 2개 통과. 두 회원이 같은 구획을 동시에 신청하면 한 명은 '내 텃밭'으로, 한 명은 "방금 다른 분이 먼저 신청했습니다"와 가까운 빈 구획을 본다. 진 쪽의 목록에서 그 구획은 누를 수 없다. 입금 기한을 당기면 한 계좌만 반영됐을 때는 해제할 수 없고, 두 계좌가 기한 뒤에 반영되면 일괄 해제되며 구획이 '선택 가능'으로, '내 텃밭'은 '자리가 풀렸습니다'가 된다.

**작업 5. 피클 '나라'** — 피클 공식 개인정보 처리방침(`pickle.com/ko/privacy-policy`, 2026-12-08 시행)의 5절 "회사는 미국 법인이고 서비스 데이터는 미국 서버에 저장됩니다", 7절 "데이터는 미국 서부의 Amazon Web Services 데이터 센터에 저장됩니다". 처리방침의 '나라'를 '미국'으로 적고 가이드라인 13장에 한 줄 더했다. 화면 테스트가 이 칸이 비지 않았는지 본다.

**작업 6. 확인**

| 명령 | 결과 |
|---|---|
| `pnpm test` | 622개 통과 (7단계 600 + 법인 3 + 배포 DB 6 + 접수 공지 5 + 처리방침 시행일 8) |
| `pnpm typecheck` | 통과 |
| `pnpm lint` | 오류 0, 경고 5(이전 단계부터 있던 것: 은행 조회 스크립트 4, 공지 편집기 1) |
| `pnpm build` | 통과 |
| `pnpm test:e2e` | 40개 통과 (7단계 33 + 사용성 5 + 흐름 2). 처음 돌린 것은 3000번에 남아 있던 운영 빌드에 붙었다(위 Global Constraints). 남은 서버를 끄고 개발 서버로 다시 돌려 40개 통과. 2026-12-08 구획 크기·모종·법인 계좌 시험(`corp-account.spec.ts`)을 더해 42개 통과 |
| `python -m unittest discover -s scripts/bank-check -p "test_*.py"` | 29개 통과 |
| `pnpm tsx scripts/check-db.ts` | 102구획 모두 선택 가능, 신청·입금·반영 기록 0, 시험 회원 없음 |

## 실행하면서 달라진 것

| 계획 | 실제 | 이유 |
|---|---|---|
| 지도: 가장 작은 구획 크기와 빗나가도 잡히는 거리를 합쳐 44px 이상 | 첫 화면의 가장 작은 구획이 7px이라 합쳐도 모자랐다. 구획이 24px보다 작게 보이면 첫 누름은 그 자리를 확대(구획이 34px로 보이게)하고 다음 누름에 고른다 | 손가락 하나에 구획 다섯 개쯤 걸려 엉뚱한 번호가 잡힌다 |
| 버튼 모양 링크 크기는 화면마다 고친다 | `LinkButton`에 크기별 최소 높이(44px, 큰 것 48px)를 두어 한 번에 | 약 20곳이 같은 원인(36px) |
| 화면 테스트 시험 회원 하나 | 둘(`e2e-user-1`, `e2e-user-2`). 사용성 시험의 신청은 회원 2로 한다 | 회원 1이 전체 화면 테스트에서 1분에 10번을 넘게 신청해 신청 API 요청 제한(429)에 걸렸다. 앱은 맞게 막았다 |
| 접수 공지 초안은 문서로 | `content/notice-2027-recruitment.md`에 두고 단위 테스트를 더했다 | 옛 표현 검사(`content/`를 훑는다)를 받고, 날짜·금액·기한이 설정 기본값과 같은지 본다 |
| 처리방침 시행일 2027년 2월 1일(고정) | 배포하는 날로 넣는다(운영자). `lib/privacy-policy.ts`의 `PRIVACY_EFFECTIVE_DATE`(지금은 비어 있어 시행일 줄이 안 나온다), 실제 배포에서 `pnpm check:deploy`(`scripts/deploy-check.ts`)가 `db:deploy`보다 먼저 본다. 단위 테스트 8개 | 빌드 시각을 쓰면 다시 배포할 때마다 시행일이 바뀐다. 손으로 넣되 잊으면 배포가 멈추게 |
| — | `next.config.ts`에 `images.qualities: [75, 85]` | 큰 사진 세 곳이 quality 85를 쓰는데 Next 16 기본은 75뿐이라 개발 서버가 경고했다 |

## 남은 것

- **리허설 G1~G8**(위 표). 운영자에게 묻고 한다. G7(지인 점검)은 배포 뒤, G8은 파일이 오면.
- 구획 상태 응답(`/api/plots/status`)에는 요청 제한이 없다. 누가 일부러 쉬지 않고 부르면 Turso 읽기 한도를 쓸 수 있다(초당 10번이면 한 달 약 28억 줄). 접수 첫날 사람이 보는 양은 문제가 없어 이번에는 두지 않았다. 대시보드나 Turso 화면에서 읽기가 이상하게 늘면 이 응답을 몇 초 CDN에 두는 것을 먼저 한다.
- Turso 서버 드라이버로 동시 신청을 해 보지 않았다(G5). 로컬 파일 드라이버로는 30명 몰림이 맞게 막혔다.
- 사용성 문서 2장의 '고치지 않고 남긴 것'(확대한 지도에서 [기울여 보기]가 구획 한두 개를 가림, 두 손가락 지도, 긴 약관)은 지인 점검 결과를 보고 정한다.
- 접수 공지는 날짜를 설정에서 읽지 않는다. 어드민에서 시즌 일정을 바꾸면 공지도 손으로 고친다.
