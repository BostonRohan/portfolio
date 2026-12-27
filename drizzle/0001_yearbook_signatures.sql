CREATE TABLE `wrapped_yearbook_signatures` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`year` integer NOT NULL,
	`signature` text NOT NULL,
	`status` text DEFAULT 'pending' NOT NULL,
	`rate_key` text NOT NULL,
	`submitted_at` text NOT NULL
);
--> statement-breakpoint
CREATE INDEX `wrapped_yearbook_gallery_idx` ON `wrapped_yearbook_signatures` (`year`,`status`,`id`);--> statement-breakpoint
CREATE INDEX `wrapped_yearbook_rate_idx` ON `wrapped_yearbook_signatures` (`year`,`rate_key`);