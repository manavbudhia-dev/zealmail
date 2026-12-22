import type { RuleCondition } from "@/lib/email/rule-conditions";

export type RuleTarget = {
	action: "store" | "forward" | "spam" | "trash";
	folderId: string | null;
	forwardTo: string | null;
	keepCopy: boolean;
};

export type RuleOptionsInput = {
	conditions: RuleCondition[];
	markRead: boolean;
	star: boolean;
};
