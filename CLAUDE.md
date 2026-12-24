# yeowolgarden — 개발 가이드 (Claude/개발자용)

> 여월농장 홈페이지. 2027 시즌부터 신청자가 지도에서 구획을 직접 고른다.
> Plan/Design/Do 문서: `docs/01-plan/`, `docs/02-design/`, `docs/03-do/`

## 프로젝트 개요

- **목적**: 부천 여월농장의 2027 시즌 치유 텃밭 참여 모집·관리
- **방향(운영자, 2026-12-24)**: 도시에서 받은 스트레스를 농사를 지으며 푸는 치유 텃밭이다. 땅을 빌려주는 일이 아니지만, 화면과 안내문에 ‘땅을 빌려주지 않습니다’라고 대놓고 적지 않는다(어떤 땅인지 오해할 수 있다). ‘분양·임대·주말 텃밭·비용’ 대신 ‘참여·맡아 가꾼다·치유 텃밭·체험비’를 쓴다(가이드라인의 ‘쓰는 말’ 표). 치료 효과나 인증으로 읽힐 말은 쓰지 않는다
- **지원과 원칙(운영자, 2026-12-24)**: 농장이 로터리 작업·농업용수·퇴비·농기구(삽, 호미 등)·씨앗을 지원한다. 모종은 참여자가 준비한다(신청서에서 고르기를 뺐다. DB의 `seedlings`, `seedling_other` 칸은 비워 둔다). 무농약·무비료·무비닐, 덩굴 작물과 키 큰 작물(옥수수 등) 금지. 문장은 `lib/farm-purpose.ts`
- **일정**: 2027-02-01(월) 오전 10시 접수 개시. 개편은 2026-12-25에 배포했다(PR #11). 운영자가 신청을 시험해 볼 수 있게 2026-12-25부터 실제 사이트의 접수를 열어 두었다(접수 시작 시각을 2026-12-25 오전 8시로 당김). 2월 1일 전에 시험 신청을 정리하고 접수 시작 시각을 2027-02-01 오전 10시로 되돌린다
- **지금 하는 일**: 2027 개편. 이어서 볼 문서는 아래 셋이다
  - 계획: `docs/01-plan/features/site-renewal-2027.plan.md` (10장에 현재 상태와 다음 단계)
  - 설계: `docs/02-design/features/site-renewal-2027.design.md`
  - 단계별 구현 계획: `docs/03-do/features/site-renewal-2027-step*.do.md`
- **구획과 체험비**: 3평 46개(밭 1·3·4) + 5평 79개 = 125개. 3평 10만 원, 5평 15만 원(`lib/pricing.ts`, 크기는 도형 파일의 구획별 `pyeong`).
- **핵심 기능**: 구획 직접 선택(1인 1필지) + 카카오·구글 로그인 + 계좌이체 후 자동 입금 대조(매일 밤 9시, 접수 첫 3일인 2/1~2/3은 오전 10시~밤 10시 한 시간마다) + '내 텃밭' + 전화 상담 요청(어드민에서 요청문을 복사해 피클 앱에 붙여 넣는다. 사이트가 직접 전화를 걸지 않는다)
- **시즌 날짜는 어드민 설정에 있다**: 접수 시작 2027-02-01 오전 10시, 환불 마감일 2027-03-31(확정 신청을 이 날까지 취소하면 전액 환불, 다음 날 0시부터 없음), 개장 2027-04-02, 끝 11-30. 환불 판정과 약관·안내 문장이 같은 설정을 읽는다
- **문장의 단일 원본은 운영 가이드라인**(`docs/05-guide/farm-operating-guideline.md`): 바꿀 때는 가이드라인 → `lib/faq.ts`·`lib/terms.ts`·`content/pickle-brief.md` 순서. `tests/unit/guide-copy.test.ts`가 다른 곳과 옛 표현(300구획, 구좌, 분양, 주말 텃밭, 부삽 등)을 잡는다
- **두 번 놓친 회원**(미입금 해제·본인 취소)은 온라인 재신청이 막히고, 문의하면 운영자가 어드민 신청 관리에서 풀어 준다
- **신청은 홈페이지에서만** — 어드민 대리 신청은 없다(운영자, 2026-12-08)
- **메시지 발송 없음** — 신청자는 로그인해서 '내 텃밭'에서 확인한다. 운영자 휴대폰으로도 알리지 않는다

## 기술 스택

| Layer | 선택 |
|---|---|
| Framework | Next.js 16 (App Router) + TypeScript strict |
| UI | Tailwind 4 + shadcn/ui (neutral base) |
| DB | Turso (libSQL/SQLite) + Drizzle ORM |
| Auth | NextAuth v5 인스턴스 둘. 어드민은 Credentials + bcrypt(`lib/auth.ts`, `/api/admin/auth`), 회원은 카카오·구글(`lib/member-auth.ts`, `/api/auth`, 쿠키 `yeowol.member-*`) |
| Validation | zod + react-hook-form |
| Map | MapLibre GL JS 6 + 브이월드 항공사진 (`components/public/SiteMap.tsx`). 오시는 길은 Naver 지도 iframe |
| Test | Vitest (임시 SQLite 파일로 DB 테스트) + Playwright (화면 테스트, 개발 서버와 `local.db` 사용) |
| Hosting | Netlify (Next.js Runtime Plugin) |

## 명령어 Quick Reference

```bash
# 개발
pnpm dev                              # 로컬 dev (http://localhost:3000)
pnpm build                            # 프로덕션 빌드
pnpm lint                             # ESLint
pnpm typecheck                        # tsc --noEmit
pnpm test                             # Vitest 전체
pnpm test:e2e                         # Playwright 화면 테스트 (개발 서버 + local.db, 인터넷 필요)
pnpm exec playwright test --config scripts/demo/playwright.demo.config.ts   # 시연 영상(자리 고르기→신청→입금→확정, 호정·케이제이팜). test-results/demo/ 에 webm. 끝나면 시험 자료를 지운다
# 주의: 백그라운드로 띄운 pnpm dev·pnpm start 를 멈춰도 node 프로세스가 3000번에 남는다.
#       남은 채로 pnpm dev 를 띄우면 3001번으로 가고 화면 테스트는 옛 서버에 붙는다. 띄우기 전·빌드 전에 3000번이 비었는지 본다

# DB (Drizzle + Turso). .env.local은 로컬 SQLite 파일을 가리킨다
pnpm db:generate --name <이름>        # schema 변경 → 마이그레이션 SQL 생성
pnpm db:migrate                       # 마이그레이션 적용
pnpm db:seed                          # 구획 125개(3평 46, 5평 79) + 설정 기본값 (다시 돌려도 안전)
pnpm check:deploy                     # 배포 전 값 검사(처리방침 시행일). Netlify 실제 배포에서 db:deploy 보다 먼저 돈다
pnpm db:deploy                        # 배포 때 DB 준비(검사 → 마이그레이션 → 시드 → 검사). Netlify 실제 배포에서만 돈다
TURSO_DATABASE_URL=file:<임시파일> pnpm db:deploy --local   # 이 PC 시험 (로컬 파일에만)
pnpm tsx scripts/check-db.ts          # DB 상태 확인 (구획·신청·입금·반영 기록)

# 접수 첫날 시험 (운영 빌드: 개발 서버 끄고 pnpm build → pnpm start). 로컬 DB에만, 끝나면 지운다
pnpm tsx scripts/rehearsal/first-day.ts   # 기본 300명·3분·같은 구획 30명·여러 구획 50명

# 운영자 PC 스크립트 (농협 빠른조회 → 입금 수신 주소). 실제 조회는 운영자에게 묻고 돌린다
python -m unittest discover -s scripts/bank-check -p "test_*.py"   # 은행 없이 시험
python scripts/bank-check/nightly.py --dry-run --only hojeong       # 조회만 (보내지 않음)

# 부지 도형
python scripts/site/build-geojson.py  # 픽셀 좌표 → 경위도, data/site/site-2027.json 생성 (numpy, shapely)

# 기타
pnpm tsx scripts/hash-password.ts <pw> # 어드민 비번 해시 생성
```

## 디렉토리 구조

```
app/
  (public)/         # 공개 페이지
  admin/            # 어드민
  api/              # API Routes
content/
  pickle-brief.md   # 피클 요약본. 운영 가이드라인 10·11장에서 만든다. 계좌번호 금지
  notice-2027-recruitment.md # 접수 공지 초안. 운영자가 어드민 공지사항에 붙여 넣는다. 날짜는 손으로 맞춘다
data/site/          # 부지 도형 원본 (필지·시설·밭·구획). 스크립트가 만든다
db/
  schema.ts         # Drizzle 테이블 9개 (상대 경로 import만 쓴다. drizzle-kit이 직접 읽는다)
  types.ts          # AppDb — DB를 인자로 받는 함수용 타입
  migrations/       # drizzle-kit이 생성
components/{ui,public,admin}/
lib/
  db.ts             # Turso 클라이언트 (서버 전용)
  auth.ts           # 어드민 로그인 (Auth.js). admin-guard.ts 의 requireAdmin()
  member-auth.ts    # 회원 로그인 (Auth.js). member-guard.ts 의 getMember(), requireMember()
  claims.ts         # 임시 확보(체험비는 구획 크기로)·본인 취소·실제 입금자명·내 신청 조회
  admin-applications.ts # 어드민 취소(환불 대상 표시)·환불 완료·재신청 허용·어드민 신청 목록
  admin-plots.ts    # 어드민 구획 목록, 잠그기(준비 중)·풀기·메모
  admin-dashboard.ts # 대시보드: 처리할 일 개수, 구획·신청 숫자, 거래내역 반영 상태
  pricing.ts        # 크기별 체험비(3평 100,000, 5평 150,000)
  farm-purpose.ts   # 운영 취지, 농장이 지원하는 것, 무농약·무비료·무비닐 원칙 문장
  walk-film.ts      # 홈 '역에서 걸어오는 길' 영상(public/film/)의 자막 시각과 걸어오는 순서(오시는 길도 쓴다). 영상을 바꾸면 시각도 맞추고 파일 이름을 바꾼다(1년 캐시)
  walk-map.ts       # 홈과 오시는 길이 함께 쓰는 약도의 도형 (components/public/WalkMap.tsx). 영상 오른쪽 위 키맵(WalkKeyMap.tsx)도 쓴다
  farm-film.ts      # 홈 첫 화면 '농장 전경' 영상의 시각↔달(실물 스캔 자료로 Blender 에서 그렸다). 다시 만드는 법은 docs/02-design/mockups/2026-12-24-home-redesign/README.md
  photos.ts         # 화면에 쓰는 농장 사진 목록(public/photos/). 원본은 사진/
  motion.ts         # 움직임 줄이기·데이터 절약을 켰는지
  refund.ts         # 환불 판정 (순수 함수). 환불 마감일 당일까지 취소한 확정 신청은 환불할 것
  callbacks.ts      # 전화 상담 요청: 저장(같은 번호면 덧붙이기)·답과 결과·발신함 표시·어드민 목록
  callback-text.ts  # 피클에 붙여 넣을 '오늘 요청문' (순수 함수. 저장하지 않는다)
  pickle-brief.ts   # 피클 요약본 읽기 (서버 전용)
  bank/             # 입금 대조. match.ts(대조 규칙, 순수 함수), ingest.ts(입금 저장·확정·반영 기록),
                    #   reconcile.ts(신청 연결·무관한 입금·일괄 해제·되살리기), excel.ts(농협 엑셀 읽기),
                    #   overview.ts(어드민 '입금 대조' 화면), row-key.ts(입금 지문), ingest-auth.ts(전용 열쇠)
  write-tx.ts       # 쓰기 트랜잭션 (DB를 바꾸는 함수는 writeTx 로 감싼다)
  deploy-db.ts      # 배포 때 DB 준비. 옛 신청·기록 없는 테이블·다른 시즌이면 바꾸지 않고 멈춘다
  privacy-policy.ts # 처리방침 시행일 PRIVACY_EFFECTIVE_DATE. 배포하는 커밋에서 그날 날짜로 넣는다(비면 실제 배포가 멈춘다)
  season.ts         # 시즌 설정 읽기(접수 중인지, 스위치, 환불 마감일, 개장일)와 쓰기(접수 켜기·끄기, 시즌 일정). recruitment.ts 가 판정
  season-calendar.ts # 시즌 날짜와 날짜가 든 문장(약관·FAQ·일정표). 순수 함수, readSeason() 결과를 받는다
  faq.ts            # 자주 묻는 질문 (가이드라인 11장 그대로. /faq, /contact)
  terms.ts          # 약관 조항 (가이드라인 1~9장 그대로. /terms)
  deadline.ts       # 입금 기한, 한국 시각 표기
  rate-limit.ts     # 공개 API 요청 제한 (메모리, 키마다 창 길이)
  plot-status.ts    # 공개용 구획 상태
  errors.ts         # DomainError 와 오류 코드. api.ts 가 응답으로 바꾼다
  session-role.ts   # 세션의 역할 판별 (admin / member)
  members.ts        # 회원 계정 넣기
  corps.ts          # 두 법인의 이름·계좌·지번. 대표자명·사업자등록번호·보호책임자 자리(운영자에게 받으면 넣는다)
  site-data.ts      # 부지 도형 읽기
  plot-seed.ts      # 구획 시드
  schemas/          # 상태 값, zod 스키마 (클라+서버 공유)
scripts/
  site/             # 도형 변환
  bank-check/       # 농협 빠른조회 자동 조회 (운영자 PC에서 실행). nightly.py + history.js,
                    #   register-task.ps1(밤 9시 + 2/1~2/3 한 시간마다 작업 등록. 배포 때 등록한다)
  deploy-db.ts      # pnpm db:deploy. CONTEXT=production 이 아니면 건너뛴다
  deploy-check.ts   # pnpm check:deploy. 같은 조건. --force 로 이 PC에서 돌려 본다
  rehearsal/        # first-day.ts: 접수 첫날 시험 (가상 회원 load-*)
  demo/             # apply-flow.demo.ts: 시연 영상 (화면 테스트의 시험 회원·시험 입금을 쓴다)
tests/{unit,db,auth,helpers}/   # Vitest
tests/e2e/                     # Playwright (*.spec.ts)
docs/               # PDCA 문서. 05-guide/ 는 운영 가이드라인(홈페이지 문장의 원본)
사진/                # 운영자 제공 사진
```

## 코딩 컨벤션

- **Naming**: 컴포넌트 PascalCase, 함수 camelCase, 상수 UPPER_SNAKE, 폴더 kebab-case
- **Import 순서**: react/next → 외부 → `@/...` → `./` → type
- **Server vs Client**: Server Component 우선, `'use client'`는 폼·지도·인터랙티브만
- **DB 접근**: `lib/db.ts`는 서버 전용. 클라이언트에서 import 금지 (TURSO_AUTH_TOKEN 노출)
- **DB를 바꾸는 코드**: `db: AppDb`를 인자로 받는 함수로 쓰고, 한 함수가 트랜잭션 하나로 끝낸다. 트랜잭션은 `writeTx(db, fn)`(`lib/write-tx.ts`)로 연다. `db.transaction()`을 직접 쓰지 않는다(로컬 SQLite에서 쓰기가 겹치면 서로 막힌다). `tests/helpers/test-db.ts`로 테스트한다
- **오류와 API**: lib 함수는 `DomainError(code)`를 던진다. 코드·HTTP 상태·문장은 `lib/errors.ts`에 있다. API 라우트는 인증, `parseBody()`, 함수 호출, `errorResponse()`만 한다(`lib/api.ts`)
- **zod 단일 소스**: `lib/schemas/`의 스키마를 클라+서버에서 공유
- **로그인·로그아웃**: 서버 액션에서 각 인스턴스의 `signIn`·`signOut`을 부른다. `next-auth/react`는 쓰지 않는다 (브라우저에서 `/api/auth`를 기본 주소로 잡아 어드민과 회원이 섞인다)
- **회원 확인**: 화면은 `getMember()`, API는 `requireMember()`. 로그인으로 보낼 때는 `/login?next=<경로>`. 회원의 신청은 세션의 `userId`로만 찾는다(주소·본문으로 신청 ID를 받지 않는다)
- **Next.js 16**: 페이지·라우트 코드를 쓰기 전에 `node_modules/next/dist/docs/`의 해당 문서를 읽는다 (AGENTS.md)

## 환경변수

`.env.example` 참조. 핵심:
- `TURSO_DATABASE_URL`, `TURSO_AUTH_TOKEN` — DB
- `NEXTAUTH_SECRET` — 세션 암호화
- `ADMIN_ID`, `ADMIN_PASSWORD_HASH` — 어드민 단일 계정
- `AUTH_KAKAO_ID`, `AUTH_KAKAO_SECRET`, `AUTH_GOOGLE_ID`, `AUTH_GOOGLE_SECRET` — 회원 로그인
- `NEXT_PUBLIC_VWORLD_KEY` — 브이월드 지도 (개발키, 2027-06-07 만료. 5월에 연장)
- `BANK_INGEST_TOKEN` — 입금 수신 주소(`POST /api/bank/ingest`)의 전용 열쇠. 32자 이상. 운영자 PC의 `bank.env`에 `SITE_INGEST_TOKEN`으로 같은 값을 둔다

## 보안 원칙

- **이 저장소는 GitHub 공개 저장소다.** 비밀번호·키 값을 코드, 문서, 커밋 메시지에 적지 않는다. 문서에는 어디에 보관하는지만 쓴다
- `.env.local` Git 미커밋 (`.gitignore` 처리됨)
- 어드민 라우트는 `proxy.ts`, `requireAdmin()`, 어드민 레이아웃으로 보호한다. 세 곳 모두 세션의 `role === 'admin'`을 확인한다. 회원 세션으로는 들어가지 못한다 (`tests/auth/`가 고정한다)
- 은행 빠른조회에 쓰는 값은 운영자 PC의 파일에만 둔다
- 공개 응답에는 필요한 필드만 넣는다 (이름·전화·메모 비공개)
- 커밋·푸시·PR·배포는 운영자가 "배포하자"고 할 때까지 하지 않는다
- "배포하자"고 하면: 8단계 문서의 '배포 전 점검표'를 따른다. 배포하는 커밋에서 `lib/privacy-policy.ts`의 처리방침 시행일을 그날(한국 날짜)로 넣는다(운영자, 2026-12-08)

## 개편 진행 상태

```
1단계: 구획 데이터와 DB 변경        ✅ (2026-12-07)
2단계: 회원 로그인, 어드민 가드 보강 ✅ (2026-12-07)
3단계: 구획 선택·신청·내 텃밭       ✅ (2026-12-07)
4단계: 입금 대조, 밤 9시 자동 조회   ✅ (2026-12-08)
5단계: 전화 상담 요청               ✅ (2026-12-08)
6단계: 어드민 정리                  ✅ (2026-12-08)
7단계: 문구·약관·처리방침           ✅ (2026-12-08)
8단계: 통합 시험, 리허설            ⏳ (배포 2026-12-25. 남은 것은 8단계 문서의 '배포 뒤'와 리허설)
```

배포 순서와 리허설 표: `docs/03-do/features/site-renewal-2027-step8.do.md`의 '배포 전 점검표'·'리허설'.

1차 구축 기록: `docs/03-do/features/yeowol-farm-website.do.md`
