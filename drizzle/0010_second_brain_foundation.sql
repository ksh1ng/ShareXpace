ALTER TABLE `memory_records` ADD `memory_type` text DEFAULT 'semantic' NOT NULL;--> statement-breakpoint
ALTER TABLE `memory_records` ADD `confidence` real DEFAULT 0.7 NOT NULL;--> statement-breakpoint
ALTER TABLE `memory_records` ADD `importance` real DEFAULT 0.5 NOT NULL;--> statement-breakpoint
ALTER TABLE `memory_records` ADD `effective_from` text;--> statement-breakpoint
ALTER TABLE `memory_records` ADD `effective_to` text;--> statement-breakpoint
ALTER TABLE `memory_records` ADD `last_confirmed_at` text;--> statement-breakpoint
ALTER TABLE `memory_records` ADD `last_accessed_at` text;--> statement-breakpoint
ALTER TABLE `memory_records` ADD `access_count` integer DEFAULT 0 NOT NULL;--> statement-breakpoint
CREATE TABLE `workspace_events` (
	`id` text PRIMARY KEY NOT NULL,
	`workspace_id` text NOT NULL,
	`actor` text NOT NULL,
	`event_type` text NOT NULL,
	`content` text NOT NULL,
	`source_type` text NOT NULL,
	`source_id` text,
	`content_hash` text NOT NULL,
	`metadata_json` text,
	`occurred_at` text NOT NULL,
	`created_at` text NOT NULL
);--> statement-breakpoint
CREATE INDEX `workspace_events_workspace_time_idx` ON `workspace_events` (`workspace_id`,`occurred_at`);--> statement-breakpoint
CREATE INDEX `workspace_events_workspace_source_idx` ON `workspace_events` (`workspace_id`,`source_type`,`source_id`);--> statement-breakpoint
CREATE INDEX `workspace_events_workspace_hash_idx` ON `workspace_events` (`workspace_id`,`content_hash`);--> statement-breakpoint
CREATE TABLE `memory_sources` (
	`memory_id` text NOT NULL,
	`event_id` text NOT NULL,
	`workspace_id` text NOT NULL,
	`relation` text DEFAULT 'derived_from' NOT NULL,
	`created_at` text NOT NULL,
	PRIMARY KEY(`memory_id`, `event_id`)
);--> statement-breakpoint
CREATE INDEX `memory_sources_workspace_event_idx` ON `memory_sources` (`workspace_id`,`event_id`);
--> statement-breakpoint
UPDATE `memory_records` SET
	`memory_type` = CASE
		WHEN `knowledge_type` = 'internal_decision' THEN 'decision'
		WHEN `knowledge_type` = 'transactional' THEN 'episodic'
		ELSE 'semantic'
	END,
	`confidence` = CASE WHEN `kind` = 'file' THEN 0.95 WHEN `knowledge_type` = 'internal_decision' THEN 0.9 ELSE 0.7 END,
	`importance` = CASE WHEN `knowledge_type` = 'internal_decision' THEN 0.85 WHEN `kind` = 'file' THEN 0.7 ELSE 0.5 END,
	`effective_from` = COALESCE(`generated_at`, `created_at`),
	`last_confirmed_at` = COALESCE(`generated_at`, `created_at`);
--> statement-breakpoint
INSERT OR IGNORE INTO `workspace_events`
	(`id`, `workspace_id`, `actor`, `event_type`, `content`, `source_type`, `source_id`, `content_hash`, `metadata_json`, `occurred_at`, `created_at`)
SELECT 'legacy-chat-event-' || `id`, `workspace_id`, `author`,
	CASE WHEN `message_type` = 'task' THEN 'task_requested' WHEN `message_type` = 'agent' THEN 'agent_completed' ELSE 'discussion_posted' END,
	`content`, 'chat_message', `id`, 'legacy-chat:' || `id`, NULL, `created_at`, `created_at`
FROM `chat_messages`;
--> statement-breakpoint
INSERT OR IGNORE INTO `workspace_events`
	(`id`, `workspace_id`, `actor`, `event_type`, `content`, `source_type`, `source_id`, `content_hash`, `metadata_json`, `occurred_at`, `created_at`)
SELECT 'legacy-memory-event-' || `id`, `workspace_id`, `author`,
	CASE WHEN `kind` = 'file' THEN 'file_uploaded' ELSE 'memory_created' END,
	`title` || char(10) || char(10) || `detail`, 'memory_record', `id`, 'legacy-memory:' || `id`, NULL,
	COALESCE(`generated_at`, `created_at`), `created_at`
FROM `memory_records`;
--> statement-breakpoint
INSERT OR IGNORE INTO `memory_sources` (`memory_id`, `event_id`, `workspace_id`, `relation`, `created_at`)
SELECT `id`, 'legacy-memory-event-' || `id`, `workspace_id`, 'derived_from', `created_at`
FROM `memory_records`;
