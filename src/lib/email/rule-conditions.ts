export const RULE_FIELDS = ["email", "sender", "recipient", "title", "content"] as const;
export const RULE_OPERATORS = ["contains", "exact", "not_contains"] as const;
export const MAX_EXTRA_CONDITIONS = 9;

export type RuleCondition = {
	field: (typeof RULE_FIELDS)[number];
	operator: (typeof RULE_OPERATORS)[number];
	value: string;
};

/** Stored conditions, or null when the JSON is not a list this version understands. */
export function parseConditions(json: string): RuleCondition[] | null {
	try {
		const value: unknown = JSON.parse(json);
		if (!Array.isArray(value)) return null;
		const valid = value.every((item) => typeof item?.value === "string" && item.value
			&& RULE_FIELDS.includes(item.field) && RULE_OPERATORS.includes(item.operator));
		return valid ? value as RuleCondition[] : null;
	} catch {
		return null;
	}
}
