CREATE TABLE `applications` (
	`id` text PRIMARY KEY NOT NULL,
	`season_year` integer NOT NULL,
	`user_id` text,
	`plot_id` text NOT NULL,
	`plot_number` integer NOT NULL,
	`applicant_name` text NOT NULL,
	`applicant_phone` text NOT NULL,
	`amount_krw` integer NOT NULL,
	`depositor_name` text NOT NULL,
	`alt_depositor_name` text,
	`status` text DEFAULT 'PENDING_PAYMENT' NOT NULL,
	`payment_due_at` integer NOT NULL,
	`confirmed_at` integer,
	`released_at` integer,
	`cancelled_at` integer,
	`cancelled_by` text,
	`refund_status` text DEFAULT 'NONE' NOT NULL,
	`refunded_at` integer,
	`created_via` text DEFAULT 'WEB' NOT NULL,
	`terms_agreed_at` integer,
	`privacy_agreed_at` integer,
	`admin_note` text,
	`created_at` integer DEFAULT (unixepoch() * 1000) NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX `uq_app_active_plot` ON `applications` (`season_year`,`plot_id`) WHERE status in ('PENDING_PAYMENT','CONFIRMED');--> statement-breakpoint
CREATE UNIQUE INDEX `uq_app_active_user` ON `applications` (`season_year`,`user_id`) WHERE status in ('PENDING_PAYMENT','CONFIRMED') and user_id is not null;--> statement-breakpoint
CREATE UNIQUE INDEX `uq_app_active_phone` ON `applications` (`season_year`,`applicant_phone`) WHERE status in ('PENDING_PAYMENT','CONFIRMED');--> statement-breakpoint
CREATE INDEX `idx_app_season_status` ON `applications` (`season_year`,`status`,`created_at`);--> statement-breakpoint
CREATE INDEX `idx_app_user` ON `applications` (`user_id`);--> statement-breakpoint
CREATE TABLE `bank_transactions` (
	`id` text PRIMARY KEY NOT NULL,
	`corp` text NOT NULL,
	`tx_at` integer NOT NULL,
	`amount_krw` integer NOT NULL,
	`depositor_raw` text NOT NULL,
	`bank_memo` text,
	`row_key` text NOT NULL,
	`match_status` text NOT NULL,
	`match_reason` text,
	`application_id` text,
	`matched_by` text,
	`source` text NOT NULL,
	`created_at` integer DEFAULT (unixepoch() * 1000) NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX `uq_bank_row_key` ON `bank_transactions` (`row_key`);--> statement-breakpoint
CREATE INDEX `idx_bank_match_status` ON `bank_transactions` (`match_status`,`tx_at`);--> statement-breakpoint
CREATE INDEX `idx_bank_application` ON `bank_transactions` (`application_id`);--> statement-breakpoint
CREATE TABLE `callback_requests` (
	`id` text PRIMARY KEY NOT NULL,
	`name` text NOT NULL,
	`phone` text NOT NULL,
	`preferred_time` text DEFAULT 'ANY' NOT NULL,
	`category` text NOT NULL,
	`question` text NOT NULL,
	`consent_at` integer NOT NULL,
	`admin_answer` text,
	`reuse_answer` integer DEFAULT false NOT NULL,
	`status` text DEFAULT 'NEW' NOT NULL,
	`attempt_count` integer DEFAULT 0 NOT NULL,
	`last_called_at` integer,
	`source` text DEFAULT 'WEB' NOT NULL,
	`created_at` integer DEFAULT (unixepoch() * 1000) NOT NULL
);
--> statement-breakpoint
CREATE INDEX `idx_callback_status_created` ON `callback_requests` (`status`,`created_at`);--> statement-breakpoint
CREATE INDEX `idx_callback_phone` ON `callback_requests` (`phone`);--> statement-breakpoint
CREATE TABLE `plots` (
	`id` text PRIMARY KEY NOT NULL,
	`season_year` integer NOT NULL,
	`plot_number` integer NOT NULL,
	`zone` integer NOT NULL,
	`parcel` text NOT NULL,
	`corp` text NOT NULL,
	`status` text DEFAULT 'AVAILABLE' NOT NULL,
	`application_id` text,
	`notes` text,
	`created_at` integer DEFAULT (unixepoch() * 1000) NOT NULL,
	`updated_at` integer DEFAULT (unixepoch() * 1000) NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX `uq_season_plot` ON `plots` (`season_year`,`plot_number`);--> statement-breakpoint
CREATE INDEX `idx_plot_season_status` ON `plots` (`season_year`,`status`);--> statement-breakpoint
CREATE TABLE `users` (
	`id` text PRIMARY KEY NOT NULL,
	`provider` text NOT NULL,
	`provider_account_id` text NOT NULL,
	`created_at` integer DEFAULT (unixepoch() * 1000) NOT NULL,
	`last_login_at` integer
);
--> statement-breakpoint
CREATE UNIQUE INDEX `uq_user_provider_account` ON `users` (`provider`,`provider_account_id`);