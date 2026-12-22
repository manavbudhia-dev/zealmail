CREATE TABLE `folder_tabs` (
	`folder_id` varchar(191) NOT NULL,
	`created_at` bigint NOT NULL,
	CONSTRAINT `folder_tabs_folder_id` PRIMARY KEY(`folder_id`)
);
--> statement-breakpoint
CREATE TABLE `routing_rule_options` (
	`rule_id` varchar(191) NOT NULL,
	`conditions` longtext NOT NULL,
	`mark_read` boolean NOT NULL DEFAULT false,
	`star` boolean NOT NULL DEFAULT false,
	CONSTRAINT `routing_rule_options_rule_id` PRIMARY KEY(`rule_id`)
);
--> statement-breakpoint
ALTER TABLE `folder_tabs` ADD CONSTRAINT `folder_tabs_folder_id_folders_id_fk` FOREIGN KEY (`folder_id`) REFERENCES `folders`(`id`) ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `routing_rule_options` ADD CONSTRAINT `routing_rule_options_rule_id_routing_rules_id_fk` FOREIGN KEY (`rule_id`) REFERENCES `routing_rules`(`id`) ON DELETE cascade ON UPDATE no action;
