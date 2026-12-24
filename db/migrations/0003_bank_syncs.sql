CREATE TABLE `bank_syncs` (
	`id` text PRIMARY KEY NOT NULL,
	`corp` text NOT NULL,
	`status` text NOT NULL,
	`source` text NOT NULL,
	`fetched_at` integer NOT NULL,
	`received` integer DEFAULT 0 NOT NULL,
	`new_count` integer DEFAULT 0 NOT NULL,
	`matched` integer DEFAULT 0 NOT NULL,
	`unmatched` integer DEFAULT 0 NOT NULL,
	`reason` text,
	`created_at` integer DEFAULT (unixepoch() * 1000) NOT NULL
);
--> statement-breakpoint
CREATE INDEX `idx_bank_sync_corp_status` ON `bank_syncs` (`corp`,`status`,`fetched_at`);