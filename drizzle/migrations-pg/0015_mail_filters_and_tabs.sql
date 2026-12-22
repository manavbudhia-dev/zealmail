CREATE TABLE "folder_tabs" (
	"folder_id" text PRIMARY KEY NOT NULL,
	"created_at" bigint NOT NULL
);
--> statement-breakpoint
CREATE TABLE "routing_rule_options" (
	"rule_id" text PRIMARY KEY NOT NULL,
	"conditions" text NOT NULL,
	"mark_read" boolean DEFAULT false NOT NULL,
	"star" boolean DEFAULT false NOT NULL
);
--> statement-breakpoint
ALTER TABLE "folder_tabs" ADD CONSTRAINT "folder_tabs_folder_id_folders_id_fk" FOREIGN KEY ("folder_id") REFERENCES "public"."folders"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "routing_rule_options" ADD CONSTRAINT "routing_rule_options_rule_id_routing_rules_id_fk" FOREIGN KEY ("rule_id") REFERENCES "public"."routing_rules"("id") ON DELETE cascade ON UPDATE no action;
