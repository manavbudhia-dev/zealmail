import { and, eq } from "drizzle-orm";
import type { AppDatabase } from "@/db";
import { folders, routingRuleOptions } from "@/db/schema";
import { isMissingTableError } from "@/lib/database-errors";
import { DATABASE_UPDATE_REQUIRED } from "@/lib/migrations/messages";
import type { routingRuleSchema } from "@/lib/validators";
import type { z } from "zod";
import type { RuleOptionsInput, RuleTarget } from "./types";

/**
 * Turns a mailbox rule's `destination` into the columns that store it. Returns an
 * `error` and `status` instead when the destination is missing or not usable.
 */
export async function resolveRuleTarget(
	db: AppDatabase,
	mailboxId: string,
	input: z.infer<typeof routingRuleSchema>,
): Promise<RuleTarget | { error: string; status: number }> {
	const destination = input.destination ?? (input.folderId ? `folder:${input.folderId}` : "");

	if (destination === "forward") {
		// Forwards are actioned while the message is still being received, before its body is
		// available, so a rule that matches on content can never fire.
		if (input.matchField === "content" || input.conditions.some((condition) => condition.field === "content")) {
			return { error: "Forwarding rules cannot match on message content", status: 400 };
		}
		if (!input.forwardTo) return { error: "A forwarding address is required", status: 400 };
		return {
			action: "forward",
			folderId: null,
			forwardTo: input.forwardTo,
			keepCopy: input.keepCopy ?? false,
		};
	}

	if (destination === "spam" || destination === "trash") {
		return { action: destination, folderId: null, forwardTo: null, keepCopy: false };
	}

	if (destination === "inbox") {
		if (!input.markRead && !input.star) return { error: "Choose what the filter should do", status: 400 };
		return { action: "store", folderId: null, forwardTo: null, keepCopy: false };
	}

	const folderId = destination.startsWith("folder:") ? destination.slice("folder:".length) : null;
	if (!folderId) return { error: "Destination is required", status: 400 };

	const [folder] = await db
		.select({ id: folders.id })
		.from(folders)
		.where(and(eq(folders.id, folderId), eq(folders.mailboxId, mailboxId)))
		.limit(1);
	if (!folder) return { error: "Folder not found", status: 404 };

	return { action: "store", folderId, forwardTo: null, keepCopy: false };
}

/** The options row a rule needs, or null when its first condition and destination say everything. */
export function getRuleOptions(
	action: RuleTarget["action"],
	input: z.infer<typeof routingRuleSchema>,
): RuleOptionsInput | null {
	// Marking and starring only mean something for mail that stays in the mailbox's view.
	const markRead = action === "store" && input.markRead;
	const star = action === "store" && input.star;
	if (input.conditions.length === 0 && !markRead && !star) return null;
	return { conditions: input.conditions, markRead, star };
}

/** An error when the options table is missing, checked before a rule is saved without its other conditions. */
export async function checkRuleOptionsAvailable(db: AppDatabase): Promise<{ error: string; status: number } | null> {
	try {
		await db.select({ ruleId: routingRuleOptions.ruleId }).from(routingRuleOptions).limit(1);
		return null;
	} catch (error) {
		if (isMissingTableError(error)) return { error: DATABASE_UPDATE_REQUIRED, status: 503 };
		throw error;
	}
}

export function toRuleOptionsRow(ruleId: string, options: RuleOptionsInput) {
	return {
		ruleId,
		conditions: JSON.stringify(options.conditions),
		markRead: options.markRead,
		star: options.star,
	};
}
