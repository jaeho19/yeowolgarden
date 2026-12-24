# 개편 1단계: 구획 데이터와 DB 변경 Implementation Plan

> **상태: 완료 (2026-12-07).** 테스트 23개 통과, 타입 검사·린트·빌드 통과, 로컬 DB에 102구획(호정 64, KJ팜 38). 커밋하지 않았다. 작업 브랜치는 로컬의 `feat/site-renewal-2027`.

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** 가상 배치 102구획을 지도 좌표로 바꿔 저장소에 넣고, 새 DB 구조를 만들어 로컬 DB에 102구획이 법인별(호정 64, KJ팜 38)로 들어가게 한다.

**Architecture:** 구획 도형은 저장소의 JSON 파일 한 개(`data/site/site-2027.json`)가 원본이고, DB에는 번호·밭·지번·법인·상태만 둔다. 스키마가 바뀌면 옛 신청·자동 배정 코드가 컴파일되지 않으므로, 그 코드를 먼저 걷어내고 임시 화면으로 바꾼 뒤 스키마를 갈아 끼운다(설계서 15장의 6단계 '옛 기능 삭제'를 앞으로 당긴 것이다). DB를 바꾸는 코드는 DB 객체를 인자로 받는 함수로 써서 임시 SQLite 파일로 테스트한다.

**Tech Stack:** Next.js 16 (App Router), TypeScript strict, Drizzle ORM 0.45 + libSQL, drizzle-kit 0.31, Vitest 4, Python 3 + shapely + numpy(도형 변환 스크립트만).

**설계서:** [site-renewal-2027.design.md](../../02-design/features/site-renewal-2027.design.md) 4장(데이터 모델), 9.1(도형 파일), 15장(1단계)

## Global Constraints

- 커밋·푸시·PR·배포를 하지 않는다. 운영자가 "배포하자"고 할 때까지 작업 폴더에만 둔다. 각 작업의 마지막 단계는 커밋이 아니라 확인 명령이다.
- 이 저장소는 GitHub 공개 저장소다. 비밀번호·키 값을 코드, 문서, 테스트에 적지 않는다. 키는 `.env.local`에서 읽는다.
- 페이지·라우트 코드를 고치기 전에 `node_modules/next/dist/docs/`의 해당 문서를 읽는다(AGENTS.md).
- 시즌 2027, 구획 102개(호정 64, KJ팜 38), 5평, 100,000원.
- 좌표는 GeoJSON 순서(`[경도, 위도]`)로 쓴다.
- 구획 상태: `AVAILABLE` | `HELD` | `CONFIRMED` | `BLOCKED`. 신청 상태: `PENDING_PAYMENT` | `CONFIRMED` | `RELEASED` | `CANCELLED`.
- import 순서와 이름 규칙은 CLAUDE.md의 코딩 컨벤션을 따른다. 사용자에게 보이는 문구는 한국어다.
- 로컬 DB는 `.env.local`의 `TURSO_DATABASE_URL`(로컬 SQLite 파일)이다. 실제 사이트 DB에는 닿지 않는다.

## 파일 구조

| 파일 | 역할 | 작업 |
|---|---|---|
| `vitest.config.ts` | 테스트 설정 (`@` 별칭, node 환경) | 1 |
| `lib/corps.ts` | 두 법인의 이름·계좌·지번 | 1 |
| `tests/unit/corps.test.ts` | | 1 |
| `lib/schemas/application.ts` | 상태 값과 한글 이름 (다시 씀) | 2 |
| `lib/pricing.ts` | 가격·평수 상수 (다시 씀) | 2 |
| `app/(public)/apply/page.tsx`, `app/admin/(panel)/page.tsx`, `app/admin/(panel)/plots/page.tsx`, `app/admin/(panel)/applications/page.tsx` | 임시 화면 | 2 |
| `scripts/site/build-geojson.py` | 픽셀 좌표 → 경위도 변환, 번호 매기기 | 3 |
| `data/site/cadastral-2027.json` | 브이월드에서 받은 6필지 경계 (보관본) | 3 |
| `data/site/site-2027.json` | 필지·시설·밭·구획 도형 (원본) | 3 |
| `lib/site-data.ts` | 도형 파일 읽기 | 3 |
| `tests/unit/site-data.test.ts` | | 3 |
| `db/schema.ts` | 새 테이블 | 4 |
| `db/types.ts` | `AppDb` 타입 | 4 |
| `db/migrations/0001_*.sql`, `0002_*.sql` | 옛 테이블 삭제, 새 테이블 생성 | 4 |
| `tests/helpers/test-db.ts` | 임시 SQLite DB | 4 |
| `tests/db/schema.test.ts` | 제약 확인 | 4 |
| `lib/plot-seed.ts` | 구획 시드 함수 | 5 |
| `scripts/seed-plots.ts`, `scripts/check-db.ts` | 다시 씀 | 5 |
| `tests/db/plot-seed.test.ts` | | 5 |

---

### Task 1: 테스트 기반과 법인 정보

**Files:**
- Create: `vitest.config.ts`, `lib/corps.ts`, `tests/unit/corps.test.ts`
- Modify: `package.json` (scripts)

**Interfaces:**
- Produces: `CORP_KEYS`, `type CorpKey = 'HOJEONG' | 'KJFARM'`, `interface Corp`, `CORPS: Record<CorpKey, Corp>`, `corpOfParcel(parcel: string): CorpKey`. 명령 `pnpm test`, `pnpm typecheck`.

- [x] **Step 1: 테스트 설정과 명령 추가**

`vitest.config.ts`:

```ts
import { fileURLToPath } from 'node:url'
import { defineConfig } from 'vitest/config'

export default defineConfig({
  resolve: {
    alias: { '@': fileURLToPath(new URL('.', import.meta.url)) },
  },
  test: {
    environment: 'node',
    include: ['tests/**/*.test.ts'],
    testTimeout: 20_000,
  },
})
```

`package.json`의 `scripts`를 아래로 바꾼다(기존 4개는 그대로, 6개 추가).

```json
"scripts": {
  "dev": "next dev",
  "build": "next build",
  "start": "next start",
  "lint": "eslint",
  "test": "vitest run",
  "test:watch": "vitest",
  "typecheck": "tsc --noEmit",
  "db:generate": "drizzle-kit generate",
  "db:migrate": "drizzle-kit migrate",
  "db:seed": "tsx scripts/seed-plots.ts"
}
```

- [x] **Step 2: 실패하는 테스트 작성**

`tests/unit/corps.test.ts`:

```ts
import { describe, expect, it } from 'vitest'

import { CORP_KEYS, CORPS, corpOfParcel } from '@/lib/corps'

describe('corps', () => {
  it('112 계열 지번은 호정, 111 계열 지번은 KJ팜이다', () => {
    expect(corpOfParcel('112')).toBe('HOJEONG')
    expect(corpOfParcel('112-1')).toBe('HOJEONG')
    expect(corpOfParcel('112-2')).toBe('HOJEONG')
    expect(corpOfParcel('111')).toBe('KJFARM')
    expect(corpOfParcel('111-1')).toBe('KJFARM')
    expect(corpOfParcel('111-2')).toBe('KJFARM')
  })

  it('모르는 지번은 오류를 낸다', () => {
    expect(() => corpOfParcel('113')).toThrow('113')
  })

  it('한 지번이 두 법인에 속하지 않는다', () => {
    const all = CORP_KEYS.flatMap((k) => CORPS[k].parcels)
    expect(new Set(all).size).toBe(all.length)
    expect(all).toHaveLength(6)
  })

  it('두 법인의 계좌가 서로 다르다', () => {
    expect(CORPS.HOJEONG.account).not.toBe(CORPS.KJFARM.account)
    for (const k of CORP_KEYS) {
      expect(CORPS[k].account).toMatch(/^\d{3}-\d{4}-\d{4}-\d{2}$/)
    }
  })
})
```

- [x] **Step 3: 실패 확인**

Run: `pnpm test tests/unit/corps.test.ts`
Expected: FAIL — `@/lib/corps`를 찾을 수 없다는 오류.

- [x] **Step 4: 구현**

`lib/corps.ts`:

```ts
/**
 * 농장을 운영하는 두 법인. 구획이 놓인 지번에 따라 입금 계좌가 정해진다.
 *
 * 계좌번호는 신청자에게 보여 주는 값이라 코드에 둔다.
 * (빠른조회에 쓰는 계좌 비밀번호·사업자번호는 운영자 PC에만 있다.)
 */
export const CORP_KEYS = ['HOJEONG', 'KJFARM'] as const

export type CorpKey = (typeof CORP_KEYS)[number]

export interface Corp {
  key: CorpKey
  /** 법인 이름 (약관·안내 문구용) */
  name: string
  bank: string
  account: string
  /** 이체 화면에 나오는 예금주 표기 */
  holder: string
  /** 이 법인 땅의 지번 */
  parcels: readonly string[]
}

export const CORPS: Record<CorpKey, Corp> = {
  HOJEONG: {
    key: 'HOJEONG',
    name: '농업회사법인 유한회사 호정',
    bank: '농축협',
    account: '351-1404-1415-83',
    holder: '농업회사법인 유한회사 호정',
    parcels: ['112', '112-1', '112-2'],
  },
  KJFARM: {
    key: 'KJFARM',
    name: '농업회사법인 주식회사 케이제이팜',
    bank: '농축협',
    account: '351-1404-1545-73',
    holder: '케이제이팜',
    parcels: ['111', '111-1', '111-2'],
  },
}

export function corpOfParcel(parcel: string): CorpKey {
  for (const key of CORP_KEYS) {
    if (CORPS[key].parcels.includes(parcel)) return key
  }
  throw new Error(`법인을 알 수 없는 지번: ${parcel}`)
}
```

- [x] **Step 5: 통과 확인**

Run: `pnpm test tests/unit/corps.test.ts`
Expected: PASS (4 tests)

Run: `pnpm typecheck`
Expected: 오류 없음.

---

### Task 2: 옛 신청·자동 배정 기능 걷어내기

스키마를 바꾸기 전에, 옛 컬럼에 기대는 코드를 지우고 임시 화면으로 바꾼다. 이 작업이 끝나면 저장소에 자동 배정 코드가 없다. 새 화면은 3~6단계에서 만든다.

**Files:**
- Delete:
  - `lib/allocation.ts`, `lib/applications.ts`, `lib/availability.ts`
  - `app/api/applications/` (폴더 전체), `app/api/plots/` (폴더 전체)
  - `app/api/admin/applications/` (폴더 전체), `app/api/admin/plots/` (폴더 전체)
  - `app/(public)/apply/success/`, `app/(public)/apply/status/` (폴더 전체)
  - `app/admin/(panel)/applications/[id]/` (폴더 전체)
  - `components/public/ApplyForm.tsx`, `components/public/LookupForm.tsx`, `components/public/ApplicationStatusCard.tsx`
  - `components/admin/ApplicationActions.tsx`, `components/admin/PlotEditDialog.tsx`, `components/admin/PlotsGrid.tsx`, `components/admin/StatusBadge.tsx`
- Rewrite: `lib/schemas/application.ts`, `lib/pricing.ts`, `app/(public)/apply/page.tsx`, `app/admin/(panel)/page.tsx`, `app/admin/(panel)/plots/page.tsx`, `app/admin/(panel)/applications/page.tsx`

**Interfaces:**
- Produces: `PLOT_STATUS`, `APPLICATION_STATUS`, `ACTIVE_APPLICATION_STATUS`, `REFUND_STATUS`, `type PlotStatus`, `type ApplicationStatus`, `PLOT_STATUS_LABEL`, `APPLICATION_STATUS_LABEL` (`lib/schemas/application.ts`). `PRICE_PER_PLOT_KRW`, `PLOT_AREA_PYEONG`, `formatKrw(amount: number): string` (`lib/pricing.ts`).

- [x] **Step 1: 파일 삭제**

```bash
rm -f lib/allocation.ts lib/applications.ts lib/availability.ts
rm -rf app/api/applications app/api/plots app/api/admin/applications app/api/admin/plots
rm -rf "app/(public)/apply/success" "app/(public)/apply/status" "app/admin/(panel)/applications/[id]"
rm -f components/public/ApplyForm.tsx components/public/LookupForm.tsx components/public/ApplicationStatusCard.tsx
rm -f components/admin/ApplicationActions.tsx components/admin/PlotEditDialog.tsx components/admin/PlotsGrid.tsx components/admin/StatusBadge.tsx
```

- [x] **Step 2: 상태 값과 가격 상수 다시 쓰기**

`lib/schemas/application.ts` (전체 교체):

```ts
/**
 * 구획·신청 상태 값. 클라이언트와 서버가 함께 쓴다.
 * 신청 입력 검증 스키마는 신청 화면을 만들 때 이 파일에 더한다.
 *
 * 참고: docs/02-design/features/site-renewal-2027.design.md 4장
 */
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
```

`lib/pricing.ts` (전체 교체):

```ts
/**
 * 가격·면적 상수. 화면과 서버가 이 값만 쓴다.
 */
export const PRICE_PER_PLOT_KRW = 100_000
export const PLOT_AREA_PYEONG = 5

export function formatKrw(amount: number): string {
  return `${amount.toLocaleString('ko-KR')}원`
}
```

- [x] **Step 3: 임시 화면으로 바꾸기**

`app/(public)/apply/page.tsx` (전체 교체):

```tsx
import type { Metadata } from 'next'

import { LinkButton } from '@/components/public/LinkButton'
import { getCurrentSeasonYear } from '@/lib/settings'

export const metadata: Metadata = {
  title: '분양 신청',
  description: '여월농장 주말 텃밭 분양 신청. 5평 100,000원.',
}

export const dynamic = 'force-dynamic'

// 임시 화면. 지도에서 구획을 고르는 화면은 개편 3단계에서 만든다.
export default async function ApplyPage() {
  const seasonYear = await getCurrentSeasonYear()

  return (
    <>
      <section
        className="border-b border-border bg-secondary py-12 sm:py-16"
        aria-labelledby="apply-hero-heading"
      >
        <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
          <p className="text-sm font-medium text-brand-700">
            {seasonYear} 시즌 분양 신청
          </p>
          <h1
            id="apply-hero-heading"
            className="mt-3 font-heading text-h1 font-bold leading-[1.15] tracking-tight text-foreground"
          >
            분양 신청
          </h1>
        </div>
      </section>

      <section className="py-10">
        <div className="mx-auto max-w-2xl px-4 sm:px-6 lg:px-8">
          <div className="rounded-md border border-border bg-card p-8 sm:p-12">
            <p className="text-sm font-medium text-brand-700">분양 신청 안내</p>
            <h2 className="mt-3 font-heading text-h2 font-bold leading-tight tracking-tight text-foreground">
              현재 분양 신청을 받지 않고 있습니다
            </h2>
            <p className="mt-4 text-sm leading-relaxed text-muted-foreground">
              {seasonYear} 시즌 분양 일정은 공지사항으로 안내합니다.
            </p>
            <div className="mt-8 flex flex-col gap-3 sm:flex-row">
              <LinkButton href="/notice">공지사항 보기 →</LinkButton>
              <LinkButton href="/plots" variant="outline">
                분양 안내 다시 보기
              </LinkButton>
            </div>
          </div>
        </div>
      </section>
    </>
  )
}
```

`app/admin/(panel)/page.tsx` (전체 교체):

```tsx
/**
 * /admin — 대시보드 (임시).
 * 구획과 신청을 상태별로 센다. 처리할 일 목록은 개편 6단계에서 더한다.
 */
import Link from 'next/link'
import { eq, sql } from 'drizzle-orm'

import { db } from '@/lib/db'
import { applications, plots } from '@/db/schema'
import { getCurrentSeasonYear, isRecruitmentOpen } from '@/lib/settings'
import {
  APPLICATION_STATUS_LABEL,
  PLOT_STATUS_LABEL,
} from '@/lib/schemas/application'

export const dynamic = 'force-dynamic'

function labelOf(map: Record<string, string>, status: string): string {
  return map[status] ?? status
}

export default async function AdminDashboardPage() {
  const seasonYear = await getCurrentSeasonYear()
  const [open, plotRows, appRows] = await Promise.all([
    isRecruitmentOpen(),
    db
      .select({ status: plots.status, cnt: sql<number>`count(*)` })
      .from(plots)
      .where(eq(plots.seasonYear, seasonYear))
      .groupBy(plots.status)
      .all(),
    db
      .select({ status: applications.status, cnt: sql<number>`count(*)` })
      .from(applications)
      .where(eq(applications.seasonYear, seasonYear))
      .groupBy(applications.status)
      .all(),
  ])
  const totalPlots = plotRows.reduce((sum, r) => sum + Number(r.cnt), 0)

  return (
    <div className="space-y-6">
      <header>
        <h1 className="font-heading text-2xl font-bold">대시보드</h1>
        <p className="mt-1 text-sm text-muted-foreground">
          {seasonYear} 시즌 · 접수 {open ? '켜짐' : '꺼짐'}
        </p>
      </header>

      <section className="rounded-md border border-border bg-card p-6">
        <h2 className="text-sm font-medium text-muted-foreground">
          구획 {totalPlots}개
        </h2>
        <ul className="mt-3 grid grid-cols-2 gap-3 sm:grid-cols-4">
          {plotRows.map((r) => (
            <li key={r.status} className="rounded-md border border-border p-3">
              <p className="text-xs text-muted-foreground">
                {labelOf(PLOT_STATUS_LABEL, r.status)}
              </p>
              <p className="mt-1 text-xl font-bold">{Number(r.cnt)}</p>
            </li>
          ))}
        </ul>
        <Link
          href="/admin/plots"
          className="mt-4 inline-block text-sm text-brand-700 underline"
        >
          구획 현황 보기
        </Link>
      </section>

      <section className="rounded-md border border-border bg-card p-6">
        <h2 className="text-sm font-medium text-muted-foreground">신청</h2>
        {appRows.length === 0 ? (
          <p className="mt-3 text-sm text-muted-foreground">
            아직 신청이 없습니다.
          </p>
        ) : (
          <ul className="mt-3 grid grid-cols-2 gap-3 sm:grid-cols-4">
            {appRows.map((r) => (
              <li
                key={r.status}
                className="rounded-md border border-border p-3"
              >
                <p className="text-xs text-muted-foreground">
                  {labelOf(APPLICATION_STATUS_LABEL, r.status)}
                </p>
                <p className="mt-1 text-xl font-bold">{Number(r.cnt)}</p>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  )
}
```

`app/admin/(panel)/plots/page.tsx` (전체 교체):

```tsx
/**
 * /admin/plots — 구획 현황 (임시 번호 목록).
 * 지도 화면은 개편 6단계에서 만든다.
 */
import { asc, eq } from 'drizzle-orm'

import { db } from '@/lib/db'
import { plots } from '@/db/schema'
import { getCurrentSeasonYear } from '@/lib/settings'
import { PLOT_STATUS_LABEL } from '@/lib/schemas/application'

export const dynamic = 'force-dynamic'

const STATUS_CLASS: Record<string, string> = {
  AVAILABLE: 'border-brand-700 text-brand-700',
  HELD: 'border-amber-500 bg-amber-50 text-amber-800',
  CONFIRMED: 'border-border bg-muted text-muted-foreground',
  BLOCKED: 'border-dashed border-border text-muted-foreground',
}

export default async function AdminPlotsPage() {
  const seasonYear = await getCurrentSeasonYear()
  const rows = await db
    .select({ plotNumber: plots.plotNumber, status: plots.status })
    .from(plots)
    .where(eq(plots.seasonYear, seasonYear))
    .orderBy(asc(plots.plotNumber))
    .all()

  return (
    <div className="space-y-6">
      <header>
        <h1 className="font-heading text-2xl font-bold">구획 현황</h1>
        <p className="mt-1 text-sm text-muted-foreground">
          {seasonYear} 시즌 · {rows.length}구획
        </p>
      </header>

      {rows.length === 0 ? (
        <p className="text-sm text-muted-foreground">
          구획이 없습니다. <code>pnpm db:seed</code>를 실행하세요.
        </p>
      ) : (
        <ul className="grid grid-cols-6 gap-2 sm:grid-cols-10">
          {rows.map((r) => (
            <li
              key={r.plotNumber}
              title={
                (PLOT_STATUS_LABEL as Record<string, string>)[r.status] ??
                r.status
              }
              className={`rounded-md border p-2 text-center text-sm ${
                STATUS_CLASS[r.status] ?? 'border-border'
              }`}
            >
              {r.plotNumber}
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}
```

`app/admin/(panel)/applications/page.tsx` (전체 교체):

```tsx
/**
 * /admin/applications — 신청 목록 (임시).
 * 목록·대리 신청·취소·환불 화면은 개편 6단계에서 만든다.
 */
export default function AdminApplicationsPage() {
  return (
    <div className="space-y-2">
      <h1 className="font-heading text-2xl font-bold">신청 관리</h1>
      <p className="text-sm text-muted-foreground">
        새 신청 방식에 맞춰 다시 만드는 중입니다.
      </p>
    </div>
  )
}
```

- [x] **Step 4: 남은 참조가 없는지 확인**

Run:

```bash
grep -rnE "lib/(allocation|applications|availability)|ApplyForm|LookupForm|ApplicationStatusCard|PlotsGrid|PlotEditDialog|ApplicationActions|StatusBadge|PRICE_PER_UNIT_KRW|PYEONG_PER_UNIT|MAX_UNITS_PER_APPLICATION|totalPriceKrw|totalAreaPyeong" app components lib scripts
```

Expected: 출력 없음. 나오면 그 파일을 고친다(삭제 대상이면 지우고, 남길 파일이면 새 상수를 쓰게 한다).

- [x] **Step 5: 타입·린트·빌드 확인**

Run: `pnpm typecheck`
Expected: 오류 없음.

Run: `pnpm lint`
Expected: 오류 없음.

Run: `pnpm build`
Expected: 빌드 성공. 경로 목록에 `/apply/success`, `/apply/status`, `/api/applications`가 없다.

알려진 죽은 링크(3단계와 7단계에서 고친다): `/apply/status`를 가리키는 `app/(public)/notice/page.tsx`, `app/(public)/privacy/page.tsx`, `components/public/Footer.tsx`.

---

### Task 3: 구획 도형을 지도 좌표로 바꾸기

`docs/03-analysis/site-layout-draft/site-geometry.json`의 좌표는 화면 픽셀이다(1픽셀 = 0.25m). 브이월드 연속지적도에서 6필지 경계를 받아, 필지 중심점 6쌍으로 닮음 변환(이동·회전·축척, 위아래 뒤집힘)을 구한다. 2026-12-07 시험에서 축척 0.2498m/px, 회전 0.24°, 중심점 오차 평균 0.32m, 필지 겹침 0.945~0.975가 나왔다.

**Files:**
- Create: `scripts/site/build-geojson.py`, `data/site/cadastral-2027.json`(스크립트가 만든다), `data/site/site-2027.json`(스크립트가 만든다), `lib/site-data.ts`, `tests/unit/site-data.test.ts`

**Interfaces:**
- Consumes: `corpOfParcel`, `type CorpKey` (Task 1)
- Produces (`lib/site-data.ts`): `type LngLat = [number, number]`, `interface SitePlot { plotNumber: number; zone: number; parcel: string; corp: CorpKey; ring: LngLat[] }`, `SITE` (FeatureCollection), `SITE_SEASON_YEAR: number`, `SITE_PLOTS: SitePlot[]` (번호순).
- `data/site/site-2027.json`의 모양: `{ type: 'FeatureCollection', seasonYear: 2027, features: Feature[] }`. 각 Feature의 `properties.kind`는 `'parcel' | 'structure' | 'zone' | 'plot'`이고, `plot`은 `plotNumber`, `zone`, `parcel`, `corp`를 갖는다. 도형은 모두 `Polygon`이다.

- [x] **Step 1: 변환 스크립트 작성**

`scripts/site/build-geojson.py`:

```python
# -*- coding: utf-8 -*-
"""가상 구획 배치(픽셀 좌표)를 경위도로 바꿔 data/site/site-2027.json 을 만든다.

사용: python scripts/site/build-geojson.py            (보관해 둔 지적도 경계 사용)
      python scripts/site/build-geojson.py --refresh  (브이월드에서 경계를 다시 받음)

- 지적도 경계는 브이월드 2D데이터 API(LP_PA_CBND_BUBUN)에서 받는다. 키는 .env.local 의
  NEXT_PUBLIC_VWORLD_KEY 에서 읽는다. 받은 경계는 data/site/cadastral-2027.json 에 보관한다.
- 픽셀 → 미터 변환은 6필지 중심점으로 닮음 변환(이동·회전·축척, 뒤집힘 허용)을 맞춘다.
- 구획 번호는 밭 1부터 차례로, 밭 안에서는 줄(북→남 또는 서→동) 순서로 매긴다.
필요: numpy, shapely
"""
import io
import json
import math
import os
import re
import sys
import urllib.parse
import urllib.request

import numpy as np
from shapely.geometry import Polygon, shape
from shapely.ops import unary_union

sys.stdout = io.TextIOWrapper(sys.stdout.buffer, encoding="utf-8")

ROOT = os.path.abspath(os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", ".."))
SRC = os.path.join(ROOT, "docs", "03-analysis", "site-layout-draft", "site-geometry.json")
CADASTRAL = os.path.join(ROOT, "data", "site", "cadastral-2027.json")
OUT = os.path.join(ROOT, "data", "site", "site-2027.json")
ENV = os.path.join(ROOT, ".env.local")

SEASON_YEAR = 2027
DOMAIN = "yeowolfarm.netlify.app"
LAT0, LON0 = 37.5138, 126.7935           # 농장 중심 (로컬 미터 좌표의 원점)
MX = 111320.0 * math.cos(math.radians(LAT0))
MY = 110574.0
PARCELS = ["111", "111-1", "111-2", "112", "112-1", "112-2"]
CORP = {"111": "KJFARM", "111-1": "KJFARM", "111-2": "KJFARM",
        "112": "HOJEONG", "112-1": "HOJEONG", "112-2": "HOJEONG"}
EXPECTED = {"total": 102, "HOJEONG": 64, "KJFARM": 38}


def to_m(lon, lat):
    return ((lon - LON0) * MX, (lat - LAT0) * MY)


def to_lnglat(x, y):
    return [round(LON0 + x / MX, 7), round(LAT0 + y / MY, 7)]


def fetch_cadastral():
    key = re.search(r"^NEXT_PUBLIC_VWORLD_KEY=(.+)$", open(ENV, encoding="utf-8").read(), re.M).group(1).strip()
    box = (LON0 - 0.0030, LAT0 - 0.0030, LON0 + 0.0030, LAT0 + 0.0030)
    query = urllib.parse.urlencode({
        "service": "data", "request": "GetFeature", "data": "LP_PA_CBND_BUBUN", "key": key,
        "domain": DOMAIN, "format": "json", "geometry": "true", "attribute": "true",
        "crs": "EPSG:4326", "size": "1000", "page": "1", "geomFilter": "BOX(%f,%f,%f,%f)" % box,
    })
    req = urllib.request.Request("https://api.vworld.kr/req/data?" + query, headers={"User-Agent": "Mozilla/5.0"})
    with urllib.request.urlopen(req, timeout=30) as r:
        resp = json.loads(r.read())["response"]
    if resp.get("status") != "OK":
        raise SystemExit("브이월드 응답 오류: %s" % resp.get("error"))
    found = {}
    for f in resp["result"]["featureCollection"]["features"]:
        p = f["properties"]
        jibun = re.sub(r"[^0-9-]", "", p.get("jibun", ""))
        if "여월동" in (p.get("addr") or "") and jibun in PARCELS:
            found[jibun] = {"jibun": jibun, "pnu": p.get("pnu"), "addr": p.get("addr"), "geometry": f["geometry"]}
    missing = [k for k in PARCELS if k not in found]
    if missing:
        raise SystemExit("지적도에서 찾지 못한 지번: %s" % missing)
    os.makedirs(os.path.dirname(CADASTRAL), exist_ok=True)
    json.dump({"source": "브이월드 연속지적도 LP_PA_CBND_BUBUN", "parcels": [found[k] for k in PARCELS]},
              open(CADASTRAL, "w", encoding="utf-8"), ensure_ascii=False, indent=1)
    print("지적도 경계를 받아 보관함:", os.path.relpath(CADASTRAL, ROOT))


def load_cadastral():
    data = json.load(open(CADASTRAL, encoding="utf-8"))
    out = {}
    for p in data["parcels"]:
        g = shape(p["geometry"])
        polys = list(g.geoms) if g.geom_type == "MultiPolygon" else [g]
        out[p["jibun"]] = [Polygon([to_m(x, y) for x, y in poly.exterior.coords]) for poly in polys]
    return out


def fit_similarity(a, b):
    """b ≈ s * R * a + t 인 s, R, t (뒤집힘 허용, Umeyama)."""
    a, b = np.array(a, dtype=float), np.array(b, dtype=float)
    mu_a, mu_b = a.mean(0), b.mean(0)
    a0, b0 = a - mu_a, b - mu_b
    u, sv, vt = np.linalg.svd(a0.T @ b0 / len(a))
    best = None
    for flip in (1.0, -1.0):
        d = np.diag([1.0, flip])
        rot = vt.T @ d @ u.T
        s = float((sv * np.diag(d)).sum() / (a0 ** 2).sum() * len(a))
        t = mu_b - s * rot @ mu_a
        res = np.linalg.norm((s * (rot @ a.T)).T + t - b, axis=1)
        if best is None or res.mean() < best[3].mean():
            best = (s, rot, t, res)
    return best


def number_zone(polys):
    """밭 하나의 구획들을 줄 순서로 정렬한 인덱스 목록을 돌려준다.

    구획의 긴 변 방향(v)으로 줄이 나뉘고, 짧은 변 방향(u)으로 옆 구획이 이어진다.
    """
    if len(polys) == 1:
        return [0]
    xs, ys = polys[0].exterior.coords.xy
    edges = [np.array([xs[i + 1] - xs[i], ys[i + 1] - ys[i]]) for i in range(4)]
    long_edge = max(edges, key=lambda e: float(np.linalg.norm(e)))
    v = long_edge / np.linalg.norm(long_edge)
    u = np.array([-v[1], v[0]])
    # 번호가 북→남, 서→동으로 늘도록 방향을 맞춘다 (y는 북쪽이 +)
    if abs(v[1]) >= abs(v[0]):
        if v[1] > 0:
            v = -v
    elif v[0] < 0:
        v = -v
    if abs(u[0]) >= abs(u[1]):
        if u[0] < 0:
            u = -u
    elif u[1] > 0:
        u = -u
    cents = np.array([p.centroid.coords[0] for p in polys])
    cu, cv = cents @ u, cents @ v
    order = sorted(range(len(polys)), key=lambda i: cv[i])
    rows, current = [], [order[0]]
    for i in order[1:]:
        if cv[i] - cv[current[-1]] > 3.0:   # 줄 간격은 6.5m, 같은 줄 안의 차이는 0에 가깝다
            rows.append(current)
            current = [i]
        else:
            current.append(i)
    rows.append(current)
    return [i for row in rows for i in sorted(row, key=lambda k: cu[k])]


def feature(kind, poly, **props):
    ring = [to_lnglat(x, y) for x, y in poly.exterior.coords]
    return {"type": "Feature", "properties": {"kind": kind, **props},
            "geometry": {"type": "Polygon", "coordinates": [ring]}}


def main():
    if "--refresh" in sys.argv or not os.path.exists(CADASTRAL):
        fetch_cadastral()
    cad = load_cadastral()
    src = json.load(open(SRC, encoding="utf-8"))

    a = [Polygon(src["parcels"][k]).centroid.coords[0] for k in PARCELS]
    b = [unary_union(cad[k]).centroid.coords[0] for k in PARCELS]
    s, rot, t, res = fit_similarity(a, b)
    angle = math.degrees(math.atan2(rot[1, 0], rot[0, 0]))
    print("축척 %.4f m/px | 회전 %.2f° | 중심점 오차 평균 %.2f m, 최대 %.2f m" % (s, angle, res.mean(), res.max()))
    if not (0.24 < s < 0.26) or res.max() > 2.0:
        raise SystemExit("변환이 예상 범위를 벗어남. 원본 좌표나 지적도를 확인할 것")

    def px_poly(points):
        return Polygon([tuple(s * (rot @ np.array(pt, dtype=float)) + t) for pt in points])

    for k in PARCELS:
        mine, real = px_poly(src["parcels"][k]), unary_union(cad[k])
        print("  %-6s 겹침 %.3f" % (k, mine.intersection(real).area / mine.union(real).area))

    features = []
    for k in PARCELS:
        for poly in cad[k]:
            features.append(feature("parcel", poly, parcel=k, corp=CORP[k]))
    for name in sorted(src["structures"]):
        features.append(feature("structure", px_poly(src["structures"][name]), name=name))

    all_parcels = unary_union([p for k in PARCELS for p in cad[k]]).buffer(1.5)
    number, counts = 0, {"HOJEONG": 0, "KJFARM": 0}
    for zone in sorted(src["zones"], key=lambda z: int(z["id"])):
        zone_id, parcel = int(zone["id"]), zone["parcel"]
        features.append(feature("zone", px_poly(zone["polygon"]), zone=zone_id, parcel=parcel, name=zone["name"]))
        polys = [px_poly(p) for p in zone["plots"]]
        for i in number_zone(polys):
            number += 1
            if not all_parcels.contains(polys[i]):
                raise SystemExit("구획 %d 이 6필지 밖으로 나감" % number)
            if not (15.5 < polys[i].area < 17.5):
                raise SystemExit("구획 %d 의 면적이 이상함: %.2f m2" % (number, polys[i].area))
            counts[CORP[parcel]] += 1
            features.append(feature("plot", polys[i], plotNumber=number, zone=zone_id, parcel=parcel, corp=CORP[parcel]))
        print("  밭 %d (%s, %s): 구획 %d개, 번호 %d~%d" % (zone_id, parcel, zone["name"], len(polys), number - len(polys) + 1, number))

    got = {"total": number, **counts}
    print("구획 합계:", got)
    if got != EXPECTED:
        raise SystemExit("구획 수가 예상(%s)과 다름" % EXPECTED)

    out = {"type": "FeatureCollection", "seasonYear": SEASON_YEAR,
           "source": "docs/03-analysis/site-layout-draft/site-geometry.json + 브이월드 연속지적도",
           "features": features}
    json.dump(out, open(OUT, "w", encoding="utf-8"), ensure_ascii=False, separators=(",", ":"))
    print("저장:", os.path.relpath(OUT, ROOT), "(%d bytes)" % os.path.getsize(OUT))


if __name__ == "__main__":
    main()
```

- [x] **Step 2: 스크립트 실행**

Run: `python scripts/site/build-geojson.py`
Expected: 마지막 줄 근처에 `구획 합계: {'total': 102, 'HOJEONG': 64, 'KJFARM': 38}`와 `저장: data\site\site-2027.json`. 축척은 0.25 안팎, 중심점 오차 최대 2m 미만, 6필지의 겹침이 모두 0.9 이상. `data/site/cadastral-2027.json`도 생긴다.

밭마다 찍힌 번호 범위(1~12, 13~41, …)가 끊기지 않고 이어지는지 본다.

- [x] **Step 3: 실패하는 테스트 작성**

`tests/unit/site-data.test.ts`:

```ts
import { describe, expect, it } from 'vitest'

import { corpOfParcel } from '@/lib/corps'
import { SITE, SITE_PLOTS, SITE_SEASON_YEAR, type LngLat } from '@/lib/site-data'

/** 농장 근처에서 쓰는 평면 근사 면적(㎡) */
function areaM2(ring: LngLat[]): number {
  const lat0 = 37.5138
  const mx = 111320 * Math.cos((lat0 * Math.PI) / 180)
  const my = 110574
  let sum = 0
  for (let i = 0; i < ring.length - 1; i++) {
    const [x1, y1] = [ring[i][0] * mx, ring[i][1] * my]
    const [x2, y2] = [ring[i + 1][0] * mx, ring[i + 1][1] * my]
    sum += x1 * y2 - x2 * y1
  }
  return Math.abs(sum) / 2
}

describe('site-data', () => {
  it('2027 시즌 구획이 102개이고 번호가 1부터 102까지 하나씩 있다', () => {
    expect(SITE_SEASON_YEAR).toBe(2027)
    expect(SITE_PLOTS).toHaveLength(102)
    expect(SITE_PLOTS.map((p) => p.plotNumber)).toEqual(
      Array.from({ length: 102 }, (_, i) => i + 1)
    )
  })

  it('호정 땅에 64개, KJ팜 땅에 38개다', () => {
    expect(SITE_PLOTS.filter((p) => p.corp === 'HOJEONG')).toHaveLength(64)
    expect(SITE_PLOTS.filter((p) => p.corp === 'KJFARM')).toHaveLength(38)
  })

  it('구획의 법인이 지번에서 정해지는 법인과 같다', () => {
    for (const p of SITE_PLOTS) {
      expect(p.corp).toBe(corpOfParcel(p.parcel))
    }
  })

  it('구획은 닫힌 사각형이고 면적이 5평(16.5㎡) 안팎이다', () => {
    for (const p of SITE_PLOTS) {
      expect(p.ring).toHaveLength(5)
      expect(p.ring[0]).toEqual(p.ring[4])
      const area = areaM2(p.ring)
      expect(area).toBeGreaterThan(15.5)
      expect(area).toBeLessThan(17.5)
    }
  })

  it('모든 좌표가 농장 주변에 있다', () => {
    for (const f of SITE.features) {
      for (const [lng, lat] of f.geometry.coordinates[0]) {
        expect(lng).toBeGreaterThan(126.79)
        expect(lng).toBeLessThan(126.797)
        expect(lat).toBeGreaterThan(37.511)
        expect(lat).toBeLessThan(37.517)
      }
    }
  })

  it('밭은 8개, 필지는 6개 지번이다', () => {
    const zones = SITE.features.filter((f) => f.properties.kind === 'zone')
    expect(zones).toHaveLength(8)
    const parcels = new Set(
      SITE.features
        .filter((f) => f.properties.kind === 'parcel')
        .map((f) => f.properties.parcel)
    )
    expect(parcels.size).toBe(6)
  })
})
```

- [x] **Step 4: 실패 확인**

Run: `pnpm test tests/unit/site-data.test.ts`
Expected: FAIL — `@/lib/site-data`를 찾을 수 없다는 오류.

- [x] **Step 5: 구현**

`lib/site-data.ts`:

```ts
/**
 * 부지 도형(필지·시설·밭·구획). 원본은 data/site/site-2027.json 이고
 * scripts/site/build-geojson.py 가 만든다. 손으로 고치지 않는다.
 */
import raw from '@/data/site/site-2027.json'

import type { CorpKey } from '@/lib/corps'

/** [경도, 위도] */
export type LngLat = [number, number]

export type SiteFeatureKind = 'parcel' | 'structure' | 'zone' | 'plot'

export interface SiteFeature {
  type: 'Feature'
  properties: {
    kind: SiteFeatureKind
    name?: string
    plotNumber?: number
    zone?: number
    parcel?: string
    corp?: CorpKey
  }
  geometry: { type: 'Polygon'; coordinates: LngLat[][] }
}

export interface SiteFeatureCollection {
  type: 'FeatureCollection'
  seasonYear: number
  source: string
  features: SiteFeature[]
}

export interface SitePlot {
  plotNumber: number
  zone: number
  parcel: string
  corp: CorpKey
  /** 닫힌 고리. 첫 점과 끝 점이 같다 */
  ring: LngLat[]
}

export const SITE = raw as unknown as SiteFeatureCollection

export const SITE_SEASON_YEAR: number = SITE.seasonYear

export const SITE_PLOTS: SitePlot[] = SITE.features
  .filter((f) => f.properties.kind === 'plot')
  .map((f) => ({
    plotNumber: f.properties.plotNumber as number,
    zone: f.properties.zone as number,
    parcel: f.properties.parcel as string,
    corp: f.properties.corp as CorpKey,
    ring: f.geometry.coordinates[0],
  }))
  .sort((a, b) => a.plotNumber - b.plotNumber)
```

- [x] **Step 6: 통과 확인**

Run: `pnpm test tests/unit/site-data.test.ts`
Expected: PASS (6 tests)

Run: `pnpm typecheck`
Expected: 오류 없음.

---

### Task 4: 새 스키마와 마이그레이션

drizzle-kit은 컬럼이 빠지고 더해진 테이블을 만나면 "이름을 바꾼 것인지" 묻는다. 대화형 입력을 피하려고 두 번에 나눠 만든다. 첫 번째는 옛 `plots`·`applications`를 지우기만 하고, 두 번째는 새 테이블을 만들기만 한다.

**Files:**
- Modify: `db/schema.ts` (전체 교체)
- Create: `db/types.ts`, `db/migrations/0001_drop_legacy.sql`, `db/migrations/0002_site_renewal.sql` (drizzle-kit이 만든다. `meta/` 아래 스냅샷도 함께 생긴다), `tests/helpers/test-db.ts`, `tests/db/schema.test.ts`

**Interfaces:**
- Consumes: `CORP_KEYS` (Task 1), `PLOT_STATUS`, `APPLICATION_STATUS`, `REFUND_STATUS` (Task 2)
- Produces: 테이블 `users`, `plots`, `applications`, `bankTransactions`, `callbackRequests`, `announcements`, `auditLogs`, `settings`와 그 `$inferSelect`/`$inferInsert` 타입(`db/schema.ts`). `type AppDb = LibSQLDatabase<typeof schema>`(`db/types.ts`). `createTestDb(): Promise<{ db: AppDb; client: Client; close(): void }>`(`tests/helpers/test-db.ts`).

- [x] **Step 1: 실패하는 테스트 작성**

`tests/helpers/test-db.ts`:

```ts
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'

import { createClient } from '@libsql/client'
import { drizzle } from 'drizzle-orm/libsql'
import { migrate } from 'drizzle-orm/libsql/migrator'

import * as schema from '@/db/schema'
import type { AppDb } from '@/db/types'

const PREFIX = 'yeowol-test-'
const STALE_MS = 60_000

let swept = false

/**
 * 이전 실행이 남긴 임시 폴더를 치운다.
 * Windows에서는 DB 파일 잠금이 프로세스가 끝날 때까지 풀리지 않아,
 * 테스트가 끝난 직후에는 지워지지 않을 때가 있다.
 */
function sweepStale(): void {
  if (swept) return
  swept = true
  const now = Date.now()
  for (const name of fs.readdirSync(os.tmpdir())) {
    if (!name.startsWith(PREFIX)) continue
    const dir = path.join(os.tmpdir(), name)
    try {
      if (now - fs.statSync(dir).mtimeMs > STALE_MS) {
        fs.rmSync(dir, { recursive: true, force: true })
      }
    } catch {
      // 다른 실행이 쓰는 중이면 그대로 둔다
    }
  }
}

/** 마이그레이션을 모두 적용한 임시 SQLite 파일 DB. 테스트가 끝나면 close()를 부른다. */
export async function createTestDb() {
  sweepStale()
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), PREFIX))
  const file = path.join(dir, 'test.db').replace(/\\/g, '/')
  const client = createClient({ url: `file:${file}` })
  const db: AppDb = drizzle(client, { schema })
  await migrate(db, {
    migrationsFolder: path.resolve(process.cwd(), 'db/migrations'),
  })
  return {
    db,
    client,
    close() {
      client.close()
      try {
        fs.rmSync(dir, { recursive: true, force: true })
      } catch {
        // 잠금이 아직 안 풀렸으면 다음 실행의 sweepStale()이 치운다
      }
    },
  }
}
```

`tests/db/schema.test.ts`:

```ts
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { eq } from 'drizzle-orm'

import { applications, plots, users } from '@/db/schema'
import { createTestDb } from '@/tests/helpers/test-db'

type Ctx = Awaited<ReturnType<typeof createTestDb>>

const DUE = new Date('2027-02-03T14:59:59.999Z')

function app(over: Partial<typeof applications.$inferInsert> = {}) {
  return {
    id: 'app-1',
    seasonYear: 2027,
    userId: 'user-1',
    plotId: 'plot-1',
    plotNumber: 1,
    applicantName: '홍길동',
    applicantPhone: '01012345678',
    amountKrw: 100_000,
    depositorName: '홍길동1',
    paymentDueAt: DUE,
    ...over,
  } satisfies typeof applications.$inferInsert
}

describe('새 스키마', () => {
  let ctx: Ctx

  beforeEach(async () => {
    ctx = await createTestDb()
    await ctx.db.insert(users).values([
      { id: 'user-1', provider: 'kakao', providerAccountId: 'k-1' },
      { id: 'user-2', provider: 'google', providerAccountId: 'g-1' },
    ])
    await ctx.db.insert(plots).values([
      { id: 'plot-1', seasonYear: 2027, plotNumber: 1, zone: 1, parcel: '112-1', corp: 'HOJEONG' },
      { id: 'plot-2', seasonYear: 2027, plotNumber: 2, zone: 1, parcel: '112-1', corp: 'HOJEONG' },
    ])
  })

  afterEach(() => ctx.close())

  it('테이블이 모두 있다', async () => {
    const res = await ctx.client.execute(
      "SELECT name FROM sqlite_master WHERE type='table' AND name NOT LIKE 'sqlite_%' AND name NOT LIKE '__drizzle%' ORDER BY name"
    )
    expect(res.rows.map((r) => r.name)).toEqual([
      'announcements',
      'applications',
      'audit_logs',
      'bank_transactions',
      'callback_requests',
      'plots',
      'settings',
      'users',
    ])
  })

  it('구획과 신청의 기본 상태는 선택 가능, 입금 대기다', async () => {
    await ctx.db.insert(applications).values(app())
    const p = await ctx.db.select().from(plots).where(eq(plots.id, 'plot-1')).get()
    const a = await ctx.db.select().from(applications).where(eq(applications.id, 'app-1')).get()
    expect(p?.status).toBe('AVAILABLE')
    expect(a?.status).toBe('PENDING_PAYMENT')
    expect(a?.refundStatus).toBe('NONE')
    expect(a?.createdVia).toBe('WEB')
  })

  it('같은 시즌에 같은 구획 번호를 두 번 넣을 수 없다', async () => {
    await expect(
      ctx.db.insert(plots).values({
        id: 'plot-x', seasonYear: 2027, plotNumber: 1, zone: 1, parcel: '112-1', corp: 'HOJEONG',
      })
    ).rejects.toThrow()
  })

  it('같은 로그인 계정을 두 번 넣을 수 없다', async () => {
    await expect(
      ctx.db.insert(users).values({ id: 'user-x', provider: 'kakao', providerAccountId: 'k-1' })
    ).rejects.toThrow()
  })

  it('한 구획에 살아 있는 신청은 1건뿐이다', async () => {
    await ctx.db.insert(applications).values(app())
    await expect(
      ctx.db.insert(applications).values(
        app({ id: 'app-2', userId: 'user-2', applicantPhone: '01099998888' })
      )
    ).rejects.toThrow()
  })

  it('한 회원에 살아 있는 신청은 1건뿐이다', async () => {
    await ctx.db.insert(applications).values(app())
    await expect(
      ctx.db.insert(applications).values(
        app({ id: 'app-2', plotId: 'plot-2', plotNumber: 2, applicantPhone: '01099998888' })
      )
    ).rejects.toThrow()
  })

  it('한 휴대폰 번호에 살아 있는 신청은 1건뿐이다', async () => {
    await ctx.db.insert(applications).values(app())
    await expect(
      ctx.db.insert(applications).values(
        app({ id: 'app-2', userId: 'user-2', plotId: 'plot-2', plotNumber: 2 })
      )
    ).rejects.toThrow()
  })

  it('해제되거나 취소된 신청은 제약에 걸리지 않는다', async () => {
    await ctx.db.insert(applications).values(app({ status: 'RELEASED' }))
    await ctx.db.insert(applications).values(app({ id: 'app-2', status: 'CANCELLED' }))
    await ctx.db.insert(applications).values(app({ id: 'app-3' }))
    const rows = await ctx.db.select().from(applications).all()
    expect(rows).toHaveLength(3)
  })

  it('대리 신청(회원 없음)은 여러 건이 함께 있을 수 있다', async () => {
    await ctx.db.insert(applications).values(
      app({ userId: null, createdVia: 'ADMIN' })
    )
    await ctx.db.insert(applications).values(
      app({
        id: 'app-2', userId: null, createdVia: 'ADMIN',
        plotId: 'plot-2', plotNumber: 2, applicantPhone: '01099998888',
      })
    )
    const rows = await ctx.db.select().from(applications).all()
    expect(rows).toHaveLength(2)
  })
})
```

- [x] **Step 2: 실패 확인**

Run: `pnpm test tests/db/schema.test.ts`
Expected: FAIL — `@/db/types`를 찾을 수 없거나, `users` export가 없다는 오류.

- [x] **Step 3: 첫 번째 마이그레이션 — 옛 테이블 지우기**

`db/schema.ts`에서 `plots` 테이블 정의, `applications` 테이블 정의, 맨 아래의 `Plot`, `NewPlot`, `Application`, `NewApplication` 타입 네 줄을 **지운다**(다른 테이블은 그대로 둔다). 그리고 실행한다.

Run: `pnpm drizzle-kit generate --name drop_legacy`
Expected: `db/migrations/0001_drop_legacy.sql`이 생기고, 내용은 `DROP TABLE \`applications\`;`와 `DROP TABLE \`plots\`;` 두 문장(사이에 `--> statement-breakpoint`)이다. 질문이 뜨지 않는다.

- [x] **Step 4: 새 스키마 쓰기**

`db/types.ts`:

```ts
import type { LibSQLDatabase } from 'drizzle-orm/libsql'

import type * as schema from '@/db/schema'

/** DB를 인자로 받는 함수가 쓰는 타입. 앱의 db와 테스트용 db가 모두 여기에 맞는다. */
export type AppDb = LibSQLDatabase<typeof schema>
```

`db/schema.ts` (전체 교체):

```ts
/**
 * Drizzle ORM schema — Turso (libSQL/SQLite)
 *
 * 테이블:
 *   - users             : 로그인 계정 (카카오·구글)
 *   - plots             : 구획 (번호·밭·지번·법인·상태). 도형은 data/site/ 에 있다
 *   - applications      : 신청 1건 = 구획 1개
 *   - bankTransactions  : 입금 행
 *   - callbackRequests  : 전화 상담 요청
 *   - announcements     : 홈페이지 공지
 *   - auditLogs         : 변경 기록
 *   - settings          : (key, value) 설정
 *
 * 참고: docs/02-design/features/site-renewal-2027.design.md 4장
 */
import { sql } from 'drizzle-orm'
import { sqliteTable, integer, text, index, uniqueIndex } from 'drizzle-orm/sqlite-core'

// drizzle-kit이 이 파일을 직접 읽으므로 '@/' 별칭 대신 상대 경로를 쓴다
import { CORP_KEYS } from '../lib/corps'
import {
  APPLICATION_STATUS,
  PLOT_STATUS,
  REFUND_STATUS,
} from '../lib/schemas/application'

const createdAt = () =>
  integer('created_at', { mode: 'timestamp_ms' })
    .default(sql`(unixepoch() * 1000)`)
    .notNull()

/* ─────────────────────────────────────────────────────────
 * User — 로그인 계정. 이름·연락처는 받지 않는다
 * ─────────────────────────────────────────────────────── */
export const users = sqliteTable(
  'users',
  {
    id: text('id').primaryKey(),
    provider: text('provider', { enum: ['kakao', 'google'] }).notNull(),
    providerAccountId: text('provider_account_id').notNull(),
    createdAt: createdAt(),
    lastLoginAt: integer('last_login_at', { mode: 'timestamp_ms' }),
  },
  (t) => ({
    uqProviderAccount: uniqueIndex('uq_user_provider_account').on(
      t.provider,
      t.providerAccountId
    ),
  })
)

/* ─────────────────────────────────────────────────────────
 * Plot — 구획
 * ─────────────────────────────────────────────────────── */
export const plots = sqliteTable(
  'plots',
  {
    id: text('id').primaryKey(),
    seasonYear: integer('season_year').notNull(),
    plotNumber: integer('plot_number').notNull(),
    zone: integer('zone').notNull(),
    parcel: text('parcel').notNull(),
    corp: text('corp', { enum: CORP_KEYS }).notNull(),
    status: text('status', { enum: PLOT_STATUS }).notNull().default('AVAILABLE'),
    // 지금 이 구획을 잡고 있는 신청
    applicationId: text('application_id'),
    notes: text('notes'),
    createdAt: createdAt(),
    updatedAt: integer('updated_at', { mode: 'timestamp_ms' })
      .default(sql`(unixepoch() * 1000)`)
      .notNull(),
  },
  (t) => ({
    uqSeasonPlot: uniqueIndex('uq_season_plot').on(t.seasonYear, t.plotNumber),
    idxSeasonStatus: index('idx_plot_season_status').on(t.seasonYear, t.status),
  })
)

/* ─────────────────────────────────────────────────────────
 * Application — 신청 1건 = 구획 1개
 * ─────────────────────────────────────────────────────── */
export const applications = sqliteTable(
  'applications',
  {
    id: text('id').primaryKey(),
    seasonYear: integer('season_year').notNull(),
    // 대리 신청이면 비어 있다
    userId: text('user_id'),
    plotId: text('plot_id').notNull(),
    plotNumber: integer('plot_number').notNull(),
    applicantName: text('applicant_name').notNull(),
    // 숫자만 (01012345678)
    applicantPhone: text('applicant_phone').notNull(),
    amountKrw: integer('amount_krw').notNull(),
    // 안내한 입금자명 (이름 + 구획번호)
    depositorName: text('depositor_name').notNull(),
    // 신청자가 적은 실제 입금자명
    altDepositorName: text('alt_depositor_name'),
    status: text('status', { enum: APPLICATION_STATUS })
      .notNull()
      .default('PENDING_PAYMENT'),
    paymentDueAt: integer('payment_due_at', { mode: 'timestamp_ms' }).notNull(),
    confirmedAt: integer('confirmed_at', { mode: 'timestamp_ms' }),
    releasedAt: integer('released_at', { mode: 'timestamp_ms' }),
    cancelledAt: integer('cancelled_at', { mode: 'timestamp_ms' }),
    cancelledBy: text('cancelled_by', { enum: ['USER', 'ADMIN'] }),
    refundStatus: text('refund_status', { enum: REFUND_STATUS })
      .notNull()
      .default('NONE'),
    refundedAt: integer('refunded_at', { mode: 'timestamp_ms' }),
    createdVia: text('created_via', { enum: ['WEB', 'ADMIN'] })
      .notNull()
      .default('WEB'),
    termsAgreedAt: integer('terms_agreed_at', { mode: 'timestamp_ms' }),
    privacyAgreedAt: integer('privacy_agreed_at', { mode: 'timestamp_ms' }),
    adminNote: text('admin_note'),
    createdAt: createdAt(),
  },
  (t) => ({
    // 살아 있는 신청(입금 대기·확정)은 구획당·회원당·휴대폰 번호당 1건
    uqActivePlot: uniqueIndex('uq_app_active_plot')
      .on(t.seasonYear, t.plotId)
      .where(sql`status in ('PENDING_PAYMENT','CONFIRMED')`),
    uqActiveUser: uniqueIndex('uq_app_active_user')
      .on(t.seasonYear, t.userId)
      .where(sql`status in ('PENDING_PAYMENT','CONFIRMED') and user_id is not null`),
    uqActivePhone: uniqueIndex('uq_app_active_phone')
      .on(t.seasonYear, t.applicantPhone)
      .where(sql`status in ('PENDING_PAYMENT','CONFIRMED')`),
    idxSeasonStatus: index('idx_app_season_status').on(
      t.seasonYear,
      t.status,
      t.createdAt
    ),
    idxUser: index('idx_app_user').on(t.userId),
  })
)

/* ─────────────────────────────────────────────────────────
 * BankTransaction — 입금 행. 출금과 잔액은 저장하지 않는다
 * ─────────────────────────────────────────────────────── */
export const bankTransactions = sqliteTable(
  'bank_transactions',
  {
    id: text('id').primaryKey(),
    corp: text('corp', { enum: CORP_KEYS }).notNull(),
    txAt: integer('tx_at', { mode: 'timestamp_ms' }).notNull(),
    amountKrw: integer('amount_krw').notNull(),
    depositorRaw: text('depositor_raw').notNull(),
    bankMemo: text('bank_memo'),
    // 중복 판별 지문
    rowKey: text('row_key').notNull(),
    matchStatus: text('match_status', {
      enum: ['MATCHED', 'UNMATCHED', 'WRONG_ACCOUNT', 'IGNORED'],
    }).notNull(),
    matchReason: text('match_reason'),
    applicationId: text('application_id'),
    matchedBy: text('matched_by', { enum: ['AUTO', 'ADMIN'] }),
    source: text('source', { enum: ['AUTO_FETCH', 'FILE_UPLOAD'] }).notNull(),
    createdAt: createdAt(),
  },
  (t) => ({
    uqRowKey: uniqueIndex('uq_bank_row_key').on(t.rowKey),
    idxMatchStatus: index('idx_bank_match_status').on(t.matchStatus, t.txAt),
    idxApplication: index('idx_bank_application').on(t.applicationId),
  })
)

/* ─────────────────────────────────────────────────────────
 * CallbackRequest — 전화 상담 요청
 * ─────────────────────────────────────────────────────── */
export const callbackRequests = sqliteTable(
  'callback_requests',
  {
    id: text('id').primaryKey(),
    name: text('name').notNull(),
    phone: text('phone').notNull(),
    preferredTime: text('preferred_time', {
      enum: ['MORNING', 'AFTERNOON', 'ANY'],
    })
      .notNull()
      .default('ANY'),
    category: text('category', {
      enum: ['APPLY', 'PAYMENT', 'LOCATION', 'RULES', 'OTHER'],
    }).notNull(),
    question: text('question').notNull(),
    consentAt: integer('consent_at', { mode: 'timestamp_ms' }).notNull(),
    adminAnswer: text('admin_answer'),
    reuseAnswer: integer('reuse_answer', { mode: 'boolean' })
      .notNull()
      .default(false),
    status: text('status', {
      enum: ['NEW', 'DONE', 'NO_ANSWER', 'NEEDS_OPERATOR'],
    })
      .notNull()
      .default('NEW'),
    attemptCount: integer('attempt_count').notNull().default(0),
    lastCalledAt: integer('last_called_at', { mode: 'timestamp_ms' }),
    source: text('source', { enum: ['WEB', 'ADMIN'] }).notNull().default('WEB'),
    createdAt: createdAt(),
  },
  (t) => ({
    idxStatusCreated: index('idx_callback_status_created').on(
      t.status,
      t.createdAt
    ),
    idxPhone: index('idx_callback_phone').on(t.phone),
  })
)

/* ─────────────────────────────────────────────────────────
 * Announcement (홈페이지 공지)
 * ─────────────────────────────────────────────────────── */
export const announcements = sqliteTable(
  'announcements',
  {
    id: text('id').primaryKey(),
    title: text('title').notNull(),
    content: text('content').notNull(),
    isPinned: integer('is_pinned', { mode: 'boolean' }).notNull().default(false),
    isVisible: integer('is_visible', { mode: 'boolean' }).notNull().default(true),
    createdAt: integer('created_at', { mode: 'timestamp_ms' })
      .default(sql`(unixepoch() * 1000)`)
      .notNull(),
    updatedAt: integer('updated_at', { mode: 'timestamp_ms' })
      .default(sql`(unixepoch() * 1000)`)
      .notNull(),
  },
  (t) => ({
    idxVisible: index('idx_ann_visible').on(t.isVisible, t.isPinned, t.createdAt),
  })
)

/* ─────────────────────────────────────────────────────────
 * AuditLog
 * ─────────────────────────────────────────────────────── */
export const auditLogs = sqliteTable(
  'audit_logs',
  {
    id: text('id').primaryKey(),
    action: text('action').notNull(),
    targetType: text('target_type').notNull(),
    targetId: text('target_id').notNull(),
    payload: text('payload'), // JSON string
    actor: text('actor').notNull(), // 'admin' | 'system:bank' | 'user:<id>'
    createdAt: integer('created_at', { mode: 'timestamp_ms' })
      .default(sql`(unixepoch() * 1000)`)
      .notNull(),
  },
  (t) => ({
    idxTarget: index('idx_audit_target').on(t.targetType, t.targetId),
    idxCreated: index('idx_audit_created').on(t.createdAt),
  })
)

/* ─────────────────────────────────────────────────────────
 * Settings (key-value)
 *   - RECRUITMENT_OPEN      : 'true' | 'false'
 *   - RECRUITMENT_OPENS_AT  : '2027-02-01T10:00:00+09:00'
 *   - CURRENT_SEASON_YEAR   : '2027'
 *   - SEASON_OPEN_DATE      : '2027-03-06' (환불 기준일)
 * ─────────────────────────────────────────────────────── */
export const settings = sqliteTable('settings', {
  key: text('key').primaryKey(),
  value: text('value').notNull(),
  updatedAt: integer('updated_at', { mode: 'timestamp_ms' })
    .default(sql`(unixepoch() * 1000)`)
    .notNull(),
})

/* ─────────────────────────────────────────────────────────
 * Type exports (Drizzle infer)
 * ─────────────────────────────────────────────────────── */
export type User = typeof users.$inferSelect
export type NewUser = typeof users.$inferInsert
export type Plot = typeof plots.$inferSelect
export type NewPlot = typeof plots.$inferInsert
export type Application = typeof applications.$inferSelect
export type NewApplication = typeof applications.$inferInsert
export type BankTransaction = typeof bankTransactions.$inferSelect
export type NewBankTransaction = typeof bankTransactions.$inferInsert
export type CallbackRequest = typeof callbackRequests.$inferSelect
export type NewCallbackRequest = typeof callbackRequests.$inferInsert
export type Announcement = typeof announcements.$inferSelect
export type NewAnnouncement = typeof announcements.$inferInsert
export type AuditLog = typeof auditLogs.$inferSelect
export type NewAuditLog = typeof auditLogs.$inferInsert
```

`announcements`, `auditLogs`, `settings`의 컬럼은 지금과 같아야 한다(주석만 다르다). 다르면 두 번째 마이그레이션에 그 테이블의 변경이 섞인다.

- [x] **Step 5: 두 번째 마이그레이션 — 새 테이블 만들기**

Run: `pnpm drizzle-kit generate --name site_renewal`
Expected: `db/migrations/0002_site_renewal.sql`이 생기고, `CREATE TABLE`이 `applications`, `bank_transactions`, `callback_requests`, `plots`, `users` 다섯 개다. `CREATE UNIQUE INDEX \`uq_app_active_plot\` … WHERE status in ('PENDING_PAYMENT','CONFIRMED')`처럼 부분 인덱스 세 개에 `WHERE`가 붙어 있다. `announcements`·`audit_logs`·`settings`에 대한 문장은 없다. 질문이 뜨지 않는다.

- [x] **Step 6: 테스트 통과 확인**

Run: `pnpm test tests/db/schema.test.ts`
Expected: PASS (9 tests)

- [x] **Step 7: 로컬 DB에 적용**

Run: `pnpm db:migrate`
Expected: 두 마이그레이션이 적용됐다는 출력. 로컬 DB의 옛 구획 300개는 지워진다(개발용 데이터).

이 시점의 `pnpm typecheck`는 옛 `scripts/seed-plots.ts` 한 곳에서 오류가 난다. Task 5에서 그 파일을 다시 쓰면 없어진다.

---

### Task 5: 구획 시드

**Files:**
- Create: `lib/plot-seed.ts`, `tests/db/plot-seed.test.ts`
- Rewrite: `scripts/seed-plots.ts`, `scripts/check-db.ts`

**Interfaces:**
- Consumes: `SITE_PLOTS`, `SITE_SEASON_YEAR` (Task 3), `plots`, `settings`, `AppDb`, `createTestDb` (Task 4)
- Produces (`lib/plot-seed.ts`): `seedPlots(db: AppDb, seasonYear?: number): Promise<{ total: number; inserted: number }>`, `seedSettings(db: AppDb, seasonYear?: number): Promise<void>`

- [x] **Step 1: 실패하는 테스트 작성**

`tests/db/plot-seed.test.ts`:

```ts
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { eq, sql } from 'drizzle-orm'

import { plots, settings } from '@/db/schema'
import { seedPlots, seedSettings } from '@/lib/plot-seed'
import { createTestDb } from '@/tests/helpers/test-db'

type Ctx = Awaited<ReturnType<typeof createTestDb>>

describe('구획 시드', () => {
  let ctx: Ctx

  beforeEach(async () => {
    ctx = await createTestDb()
  })

  afterEach(() => ctx.close())

  it('102구획을 법인별로 넣는다', async () => {
    const result = await seedPlots(ctx.db)
    expect(result).toEqual({ total: 102, inserted: 102 })

    const rows = await ctx.db
      .select({ corp: plots.corp, cnt: sql<number>`count(*)` })
      .from(plots)
      .where(eq(plots.seasonYear, 2027))
      .groupBy(plots.corp)
      .all()
    const byCorp = Object.fromEntries(rows.map((r) => [r.corp, Number(r.cnt)]))
    expect(byCorp).toEqual({ HOJEONG: 64, KJFARM: 38 })
  })

  it('모든 구획이 선택 가능 상태로 들어간다', async () => {
    await seedPlots(ctx.db)
    const rows = await ctx.db.select().from(plots).all()
    expect(rows.every((r) => r.status === 'AVAILABLE')).toBe(true)
    expect(rows.every((r) => r.zone >= 1 && r.zone <= 8)).toBe(true)
  })

  it('다시 돌려도 늘지 않고, 이미 바뀐 상태를 건드리지 않는다', async () => {
    await seedPlots(ctx.db)
    await ctx.db
      .update(plots)
      .set({ status: 'HELD', applicationId: 'app-1' })
      .where(eq(plots.plotNumber, 27))

    const again = await seedPlots(ctx.db)
    expect(again).toEqual({ total: 102, inserted: 0 })

    const all = await ctx.db.select().from(plots).all()
    expect(all).toHaveLength(102)
    const p27 = all.find((r) => r.plotNumber === 27)
    expect(p27?.status).toBe('HELD')
    expect(p27?.applicationId).toBe('app-1')
  })

  it('설정 기본값을 넣되 이미 있는 값은 그대로 둔다', async () => {
    await ctx.db.insert(settings).values({ key: 'RECRUITMENT_OPEN', value: 'true' })
    await seedSettings(ctx.db)

    const rows = await ctx.db.select().from(settings).all()
    const map = Object.fromEntries(rows.map((r) => [r.key, r.value]))
    expect(map).toEqual({
      RECRUITMENT_OPEN: 'true',
      CURRENT_SEASON_YEAR: '2027',
      RECRUITMENT_OPENS_AT: '2027-02-01T10:00:00+09:00',
    })
  })
})
```

- [x] **Step 2: 실패 확인**

Run: `pnpm test tests/db/plot-seed.test.ts`
Expected: FAIL — `@/lib/plot-seed`를 찾을 수 없다는 오류.

- [x] **Step 3: 구현**

`lib/plot-seed.ts`:

```ts
/**
 * 구획 시드. 도형 파일(data/site/)의 구획을 plots 테이블에 넣는다.
 * 다시 돌려도 이미 있는 구획의 상태는 건드리지 않는다.
 */
import { createId } from '@paralleldrive/cuid2'
import { eq, sql } from 'drizzle-orm'

import { plots, settings } from '@/db/schema'
import type { AppDb } from '@/db/types'
import { SITE_PLOTS, SITE_SEASON_YEAR } from '@/lib/site-data'

async function countPlots(db: AppDb, seasonYear: number): Promise<number> {
  const row = await db
    .select({ cnt: sql<number>`count(*)` })
    .from(plots)
    .where(eq(plots.seasonYear, seasonYear))
    .get()
  return Number(row?.cnt ?? 0)
}

export async function seedPlots(
  db: AppDb,
  seasonYear: number = SITE_SEASON_YEAR
): Promise<{ total: number; inserted: number }> {
  const before = await countPlots(db, seasonYear)
  const rows = SITE_PLOTS.map((p) => ({
    id: createId(),
    seasonYear,
    plotNumber: p.plotNumber,
    zone: p.zone,
    parcel: p.parcel,
    corp: p.corp,
  }))
  await db
    .insert(plots)
    .values(rows)
    .onConflictDoNothing({ target: [plots.seasonYear, plots.plotNumber] })
  const after = await countPlots(db, seasonYear)
  return { total: after, inserted: after - before }
}

/** 접수는 꺼진 상태로 시작한다. 이미 있는 값은 바꾸지 않는다. */
export async function seedSettings(
  db: AppDb,
  seasonYear: number = SITE_SEASON_YEAR
): Promise<void> {
  await db
    .insert(settings)
    .values([
      { key: 'CURRENT_SEASON_YEAR', value: String(seasonYear) },
      { key: 'RECRUITMENT_OPEN', value: 'false' },
      { key: 'RECRUITMENT_OPENS_AT', value: `${seasonYear}-02-01T10:00:00+09:00` },
    ])
    .onConflictDoNothing({ target: settings.key })
}
```

- [x] **Step 4: 통과 확인**

Run: `pnpm test tests/db/plot-seed.test.ts`
Expected: PASS (4 tests)

- [x] **Step 5: 스크립트 다시 쓰기**

`scripts/seed-plots.ts` (전체 교체):

```ts
/**
 * 구획 시드 스크립트
 *
 * 사용법: pnpm db:seed
 *
 * data/site/site-2027.json 의 구획 102개를 plots 에 넣고 설정 기본값을 넣는다.
 * 다시 돌려도 이미 있는 구획과 설정은 건드리지 않는다.
 */
import { config } from 'dotenv'
config({ path: '.env.local' })

import { createClient } from '@libsql/client'
import { drizzle } from 'drizzle-orm/libsql'

import * as schema from '../db/schema'
import { seedPlots, seedSettings } from '../lib/plot-seed'

async function main() {
  const url = process.env.TURSO_DATABASE_URL
  const authToken = process.env.TURSO_AUTH_TOKEN
  if (!url) throw new Error('TURSO_DATABASE_URL is not set')

  const db = drizzle(createClient({ url, authToken }), { schema })
  const result = await seedPlots(db)
  await seedSettings(db)
  console.log(`구획 ${result.total}개 (새로 넣은 것 ${result.inserted}개), 설정 기본값 확인`)
}

main()
  .then(() => process.exit(0))
  .catch((err) => {
    console.error('시드 실패:', err)
    process.exit(1)
  })
```

`scripts/check-db.ts` (전체 교체):

```ts
/**
 * DB 상태 확인
 * 사용: pnpm tsx scripts/check-db.ts
 */
import { config } from 'dotenv'
config({ path: '.env.local' })

import { createClient } from '@libsql/client'

async function main() {
  const c = createClient({
    url: process.env.TURSO_DATABASE_URL!,
    authToken: process.env.TURSO_AUTH_TOKEN,
  })

  const tables = await c.execute(
    "SELECT name FROM sqlite_master WHERE type='table' AND name NOT LIKE 'sqlite_%' AND name NOT LIKE '__drizzle%' ORDER BY name"
  )
  console.log('테이블:', tables.rows.map((r) => r.name).join(', '))

  const byCorp = await c.execute(
    'SELECT season_year, corp, status, COUNT(*) AS cnt FROM plots GROUP BY season_year, corp, status ORDER BY season_year, corp, status'
  )
  console.log('구획 (시즌·법인·상태별):', byCorp.rows)

  const apps = await c.execute(
    'SELECT season_year, status, COUNT(*) AS cnt FROM applications GROUP BY season_year, status'
  )
  console.log('신청 (시즌·상태별):', apps.rows)

  const settings = await c.execute('SELECT key, value FROM settings ORDER BY key')
  console.log('설정:', settings.rows)
}

main()
  .then(() => process.exit(0))
  .catch((e) => {
    console.error(e)
    process.exit(1)
  })
```

- [x] **Step 6: 로컬 DB에 넣고 확인**

Run: `pnpm db:seed`
Expected: `구획 102개 (새로 넣은 것 102개), 설정 기본값 확인`

Run: `pnpm tsx scripts/check-db.ts`
Expected: 테이블 8개. 구획은 `2027 HOJEONG AVAILABLE 64`, `2027 KJFARM AVAILABLE 38`. 신청은 빈 목록.

Run: `pnpm db:seed` (한 번 더)
Expected: `구획 102개 (새로 넣은 것 0개), 설정 기본값 확인`

---

### Task 6: 전체 확인

- [x] **Step 1: 모든 테스트**

Run: `pnpm test`
Expected: 4개 파일, 23개 테스트 PASS (corps 4, site-data 6, schema 9, plot-seed 4).

- [x] **Step 2: 타입·린트·빌드**

Run: `pnpm typecheck && pnpm lint && pnpm build`
Expected: 모두 성공.

- [x] **Step 3: 화면 확인**

Run: `pnpm dev` 후 브라우저에서 확인한다.

- `http://localhost:3000/apply` — "현재 분양 신청을 받지 않고 있습니다"
- `http://localhost:3000/admin` (로컬 어드민 계정) — 구획 102개, 선택 가능 102
- `http://localhost:3000/admin/plots` — 1~102 번호 목록

- [x] **Step 4: 문서 갱신**

- `docs/01-plan/features/site-renewal-2027.plan.md` 10장의 '끝난 것'에 1단계 완료를 적는다.
- `CLAUDE.md`의 명령어 표에 `pnpm test`, `pnpm typecheck`, `pnpm db:migrate`, `pnpm db:seed`, `python scripts/site/build-geojson.py`를 더하고, 디렉토리 구조에 `data/site/`와 `tests/`를 더한다. "Drizzle 테이블 5개"는 8개로 고친다.
- 커밋하지 않는다. `git status --short`로 바뀐 파일을 확인만 한다.

---

## 이 계획이 다루지 않는 것

- 로그인, 신청 화면, 내 텃밭, 입금 대조, 전화 상담 요청, 문구 개정(2~7단계).
- 실제 사이트 DB 적용. 배포할 때 빌드 단계에서 마이그레이션과 시드가 돌게 하는 것은 배포 직전 단계에서 만든다(설계서 3.5, 14장).
- 111번지 18구획을 잠그는 것(`BLOCKED`). 접수를 열기 전에 운영자가 정하면 어드민에서 바꾼다.
