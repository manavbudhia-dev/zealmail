CREATE TABLE `folder_tabs` (
	`folder_id` text PRIMARY KEY NOT NULL,
	`created_at` integer NOT NULL,
	FOREIGN KEY (`folder_id`) REFERENCES `folders`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE TABLE `routing_rule_options` (
	`rule_id` text PRIMARY KEY NOT NULL,
	`conditions` text NOT NULL,
	`mark_read` integer DEFAULT false NOT NULL,
	`star` integer DEFAULT false NOT NULL,
	FOREIGN KEY (`rule_id`) REFERENCES `routing_rules`(`id`) ON UPDATE no action ON DELETE cascade
);
