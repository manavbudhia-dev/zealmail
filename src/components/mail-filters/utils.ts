import type { InboxRule } from "@/components/settings/inbox-rules-types";
import { authFetch } from "@/lib/auth/client";
import { normalizeEmailAddress } from "@/lib/email/address";
import type { RuleCondition } from "@/lib/email/rule-conditions";

export function getInitialConditions(rule: InboxRule | null | undefined, senderAddress: string | undefined): RuleCondition[] {
	if (rule) {
		return [
			{ field: rule.matchField, operator: rule.matchOperator, value: rule.matchValue || rule.pattern },
			...rule.conditions,
		];
	}
	const sender = senderAddress ? normalizeEmailAddress(senderAddress) : "";
	return [{ field: "sender", operator: sender ? "exact" : "contains", value: sender }];
}

/**
 * A rule is stored as one condition plus extras. The first must be a positive
 * match, so a filter can never consist only of exclusions; null when none is.
 */
export function splitConditions(conditions: RuleCondition[]) {
	const index = conditions.findIndex((condition) => condition.operator !== "not_contains");
	if (index < 0) return null;
	const { field, operator, value } = conditions[index];
	return {
		matchField: field,
		matchOperator: operator as Exclude<RuleCondition["operator"], "not_contains">,
		matchValue: value.trim(),
		conditions: conditions.filter((_, position) => position !== index).map((condition) => ({ ...condition, value: condition.value.trim() })),
	};
}

/** Runs a saved filter over the mail already in the inbox and returns how many messages it changed. */
export async function applyFilterToInbox(ruleId: string): Promise<number> {
	let cursor: string | null = null;
	let matched = 0;
	do {
		const response: Response = await authFetch(`/api/routing-rules/${encodeURIComponent(ruleId)}/apply`, {
			method: "POST",
			headers: { "Content-Type": "application/json" },
			body: JSON.stringify({ cursor }),
		});
		if (!response.ok) throw new Error("Unable to apply filter");
		const page = (await response.json()) as { matched: number; nextCursor: string | null };
		matched += page.matched;
		cursor = page.nextCursor;
	} while (cursor);
	return matched;
}
