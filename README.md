# 여월농장 (yeowolgarden)

부천 여월농장의 2027 시즌 치유 텃밭 참여 모집·관리 시스템. 도시에서 받은 스트레스를 농사를 지으며 푸는 치유 텃밭이다.

- 사이트: https://yeowolfarm.netlify.app
- 농원 주소: 경기도 부천시 오정구 여월동 112
- 운영: 농업회사법인 유한회사 호정, 농업회사법인 주식회사 케이제이팜 (구획 위치에 따라 나뉜다)

## 주요 기능

- 공개 페이지 (홈/참여 안내/오시는 길/농원 소개/갤러리/자주 묻는 질문/공지/이용약관/개인정보 처리방침)
- 카카오·구글 로그인 후 지도에서 구획을 직접 고르는 신청 (1인 1필지, 125구획: 3평 10만 원 46개, 5평 15만 원 79개)
- **내 텃밭** — 로그인해서 신청·입금 확인·확정 상태를 본다. 문자는 보내지 않는다
- 입금 자동 대조 — 운영자 PC가 농협 빠른조회로 거래내역을 읽어 보내면 입금자명으로 신청을 확정한다
- 전화 상담 요청 — 어드민에서 요청문을 복사해 AI 전화 비서(피클)에 붙여 넣는다
- 어드민 — 대시보드, 신청·구획·입금 대조·전화 상담 요청·공지·설정
- 문구의 기준은 운영 가이드라인(`docs/05-guide/farm-operating-guideline.md`)

## 기술 스택

Next.js 16 / TypeScript / Tailwind 4 / shadcn/ui / Turso(SQLite) + Drizzle ORM / NextAuth v5 / Netlify

## 빠른 시작

```bash
# 의존성 설치
pnpm install

# 환경변수 설정
cp .env.example .env.local
# .env.local 편집 후 실제 값 입력

# DB 마이그레이션 + 시드
pnpm db:migrate
pnpm db:seed

# 개발 서버
pnpm dev
# → http://localhost:3000
```

자세한 가이드는 [CLAUDE.md](./CLAUDE.md) 참조.

## 문서

- 2027 개편: [계획](./docs/01-plan/features/site-renewal-2027.plan.md) · [설계](./docs/02-design/features/site-renewal-2027.design.md) · 단계별 구현 계획 `docs/03-do/features/site-renewal-2027-step*.do.md`
- [운영 가이드라인](./docs/05-guide/farm-operating-guideline.md) — 홈페이지 문구·약관·자주 묻는 질문의 기준
- 1차 구축:
  - [Plan](./docs/01-plan/features/yeowol-farm-website.plan.md)
  - [Design](./docs/02-design/features/yeowol-farm-website.design.md)
  - [Implementation Guide](./docs/03-do/features/yeowol-farm-website.do.md)
