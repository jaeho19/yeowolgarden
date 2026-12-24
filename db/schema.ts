/**
 * Drizzle ORM schema — Turso (libSQL/SQLite)
 *
 * 테이블:
 *   - users             : 로그인 계정 (카카오·구글)
 *   - plots             : 구획 (번호·밭·지번·법인·상태). 도형은 data/site/ 에 있다
 *   - applications      : 신청 1건 = 구획 1개
 *   - bankTransactions  : 입금 행
 *   - bankSyncs         : 거래내역 반영 기록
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
import {
  BANK_MATCH_STATUS,
  BANK_SOURCE,
  BANK_SYNC_STATUS,
} from '../lib/schemas/bank'
import {
  CALLBACK_CATEGORY,
  CALLBACK_SOURCE,
  CALLBACK_STATUS,
  CALLBACK_TIME,
} from '../lib/schemas/callback'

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
    // 쓰지 않는 칸 둘. 모종은 참여자가 준비하기로 해서 신청서에서 뺐다(운영자 2026-12-24). 늘 null
    seedlings: text('seedlings'),
    seedlingOther: text('seedling_other'),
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
    // 운영자가 재신청을 허용한 시각. 있으면 놓친 횟수(해제·본인 취소)에 세지 않는다
    missedWaivedAt: integer('missed_waived_at', { mode: 'timestamp_ms' }),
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
    matchStatus: text('match_status', { enum: BANK_MATCH_STATUS }).notNull(),
    matchReason: text('match_reason'),
    applicationId: text('application_id'),
    matchedBy: text('matched_by', { enum: ['AUTO', 'ADMIN'] }),
    source: text('source', { enum: BANK_SOURCE }).notNull(),
    createdAt: createdAt(),
  },
  (t) => ({
    uqRowKey: uniqueIndex('uq_bank_row_key').on(t.rowKey),
    idxMatchStatus: index('idx_bank_match_status').on(t.matchStatus, t.txAt),
    idxApplication: index('idx_bank_application').on(t.applicationId),
  })
)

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

/* ─────────────────────────────────────────────────────────
 * CallbackRequest — 전화 상담 요청
 * ─────────────────────────────────────────────────────── */
export const callbackRequests = sqliteTable(
  'callback_requests',
  {
    id: text('id').primaryKey(),
    name: text('name').notNull(),
    phone: text('phone').notNull(),
    preferredTime: text('preferred_time', { enum: CALLBACK_TIME })
      .notNull()
      .default('ANY'),
    category: text('category', { enum: CALLBACK_CATEGORY }).notNull(),
    question: text('question').notNull(),
    consentAt: integer('consent_at', { mode: 'timestamp_ms' }).notNull(),
    adminAnswer: text('admin_answer'),
    reuseAnswer: integer('reuse_answer', { mode: 'boolean' })
      .notNull()
      .default(false),
    status: text('status', { enum: CALLBACK_STATUS }).notNull().default('NEW'),
    attemptCount: integer('attempt_count').notNull().default(0),
    lastCalledAt: integer('last_called_at', { mode: 'timestamp_ms' }),
    source: text('source', { enum: CALLBACK_SOURCE }).notNull().default('WEB'),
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
    actor: text('actor').notNull(), // 'admin' | 'system:bank' | 'user:<id>' | 'public'(홈페이지 전화 상담 요청)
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
 *   - REFUND_DEADLINE_DATE  : '2027-03-31' (환불 마감일. 그날까지 확정 취소는 전액 환불)
 *   - SEASON_OPEN_DATE      : '2027-04-02' (개장일. 안내에 쓴다)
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
export type BankSync = typeof bankSyncs.$inferSelect
export type NewBankSync = typeof bankSyncs.$inferInsert
export type CallbackRequest = typeof callbackRequests.$inferSelect
export type NewCallbackRequest = typeof callbackRequests.$inferInsert
export type Announcement = typeof announcements.$inferSelect
export type NewAnnouncement = typeof announcements.$inferInsert
export type AuditLog = typeof auditLogs.$inferSelect
export type NewAuditLog = typeof auditLogs.$inferInsert
