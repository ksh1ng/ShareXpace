CREATE TABLE `memory_entities` (
	`id` text PRIMARY KEY NOT NULL,
	`workspace_id` text NOT NULL,
	`normalized_name` text NOT NULL,
	`display_name` text NOT NULL,
	`entity_type` text DEFAULT 'concept' NOT NULL,
	`mention_count` integer DEFAULT 1 NOT NULL,
	`first_seen_at` text NOT NULL,
	`last_seen_at` text NOT NULL,
	`metadata_json` text
);--> statement-breakpoint
CREATE UNIQUE INDEX `memory_entities_workspace_name_idx` ON `memory_entities` (`workspace_id`,`normalized_name`);--> statement-breakpoint
CREATE TABLE `memory_entity_links` (
	`memory_id` text NOT NULL,
	`entity_id` text NOT NULL,
	`workspace_id` text NOT NULL,
	`relevance` real DEFAULT 0.5 NOT NULL,
	`mention_count` integer DEFAULT 1 NOT NULL,
	`created_at` text NOT NULL,
	PRIMARY KEY(`memory_id`, `entity_id`)
);--> statement-breakpoint
CREATE INDEX `memory_entity_links_workspace_entity_idx` ON `memory_entity_links` (`workspace_id`,`entity_id`);--> statement-breakpoint
CREATE TABLE `memory_relations` (
	`id` text PRIMARY KEY NOT NULL,
	`workspace_id` text NOT NULL,
	`from_entity_id` text NOT NULL,
	`relation_type` text NOT NULL,
	`to_entity_id` text NOT NULL,
	`confidence` real DEFAULT 0.5 NOT NULL,
	`evidence_count` integer DEFAULT 1 NOT NULL,
	`first_seen_at` text NOT NULL,
	`last_seen_at` text NOT NULL
);--> statement-breakpoint
CREATE INDEX `memory_relations_workspace_from_idx` ON `memory_relations` (`workspace_id`,`from_entity_id`);--> statement-breakpoint
CREATE INDEX `memory_relations_workspace_to_idx` ON `memory_relations` (`workspace_id`,`to_entity_id`);--> statement-breakpoint
CREATE UNIQUE INDEX `memory_relations_workspace_edge_idx` ON `memory_relations` (`workspace_id`,`from_entity_id`,`relation_type`,`to_entity_id`);--> statement-breakpoint
CREATE TABLE `memory_conflicts` (
	`id` text PRIMARY KEY NOT NULL,
	`workspace_id` text NOT NULL,
	`subject_key` text NOT NULL,
	`left_memory_id` text NOT NULL,
	`right_memory_id` text NOT NULL,
	`status` text DEFAULT 'open' NOT NULL,
	`reason` text NOT NULL,
	`created_at` text NOT NULL,
	`resolved_at` text,
	`resolution_memory_id` text
);--> statement-breakpoint
CREATE INDEX `memory_conflicts_workspace_subject_idx` ON `memory_conflicts` (`workspace_id`,`subject_key`);--> statement-breakpoint
CREATE UNIQUE INDEX `memory_conflicts_workspace_pair_idx` ON `memory_conflicts` (`workspace_id`,`left_memory_id`,`right_memory_id`);--> statement-breakpoint
CREATE TABLE `consolidation_runs` (
	`id` text PRIMARY KEY NOT NULL,
	`workspace_id` text NOT NULL,
	`trigger_memory_id` text,
	`status` text NOT NULL,
	`entities_upserted` integer DEFAULT 0 NOT NULL,
	`relations_upserted` integer DEFAULT 0 NOT NULL,
	`duplicates_merged` integer DEFAULT 0 NOT NULL,
	`conflicts_found` integer DEFAULT 0 NOT NULL,
	`error` text,
	`started_at` text NOT NULL,
	`completed_at` text
);--> statement-breakpoint
CREATE INDEX `consolidation_runs_workspace_time_idx` ON `consolidation_runs` (`workspace_id`,`started_at`);
