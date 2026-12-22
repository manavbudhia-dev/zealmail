import { eq } from "drizzle-orm";
import type { AppDatabase } from "@/db";
import { routingRuleOptions, routingRules } from "@/db/schema";
import { isMissingTableError } from "@/lib/database-errors";
import { parseConditions, type RuleCondition } from "@/lib/email/rule-conditions";

export type RuleOptions = {
	/** Null when the stored conditions cannot be read; such a rule never matches. */
	conditions: RuleCondition[] | null;
	markRead: boolean;
	star: boolean;
};

/** Options of a mailbox's rules by rule id. Empty before migration 0091, so mail keeps being delivered. */
export async function loadMailboxRuleOptions(db: AppDatabase, mailboxId: string): Promise<Map<string, RuleOptions>> {
	try {
		const rows = await db
			.select({
				ruleId: routingRuleOptions.ruleId,
				conditions: routingRuleOptions.conditions,
				markRead: routingRuleOptions.markRead,
				star: routingRuleOptions.star,
			})
			.from(routingRuleOptions)
			.innerJoin(routingRules, eq(routingRules.id, routingRuleOptions.ruleId))
			.where(eq(routingRules.mailboxId, mailboxId));
		return new Map(rows.map((row) => [row.ruleId, {
			conditions: parseConditions(row.conditions),
			markRead: Boolean(row.markRead),
			star: Boolean(row.star),
		}]));
	} catch (error) {
		if (isMissingTableError(error)) return new Map();
		throw error;
	}
}
