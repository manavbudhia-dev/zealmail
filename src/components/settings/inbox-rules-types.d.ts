import type { RuleCondition } from "@/lib/email/rule-conditions";

export type RuleFolder = {
	id: string;
	name: string;
};

export type InboxRule = {
	id: string;
	pattern: string;
	matchField: RuleCondition["field"];
	matchOperator: "contains" | "exact";
	matchValue: string;
	action: "store" | "forward" | "reject" | "spam" | "trash";
	folderId: string | null;
	forwardTo: string | null;
	keepCopy: boolean;
	/** Conditions besides the first; all must match. */
	conditions: RuleCondition[];
	markRead: boolean;
	star: boolean;
	priority: number;
};

export type InboxRuleInput = {
	mailboxId: string;
	matchField: RuleCondition["field"];
	matchOperator: "contains" | "exact";
	matchValue: string;
	destination: string;
	forwardTo?: string;
	keepCopy?: boolean;
	conditions: RuleCondition[];
	markRead: boolean;
	star: boolean;
	priority: number;
};

export type InboxRulesResponse = {
	rules: InboxRule[];
	error?: string;
};

export type RuleFoldersResponse = {
	folders: RuleFolder[];
	error?: string;
};
