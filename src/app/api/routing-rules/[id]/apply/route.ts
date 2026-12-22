import { and, desc, eq, inArray, isNull, lt, or } from "drizzle-orm";
import { NextResponse } from "next/server";
import { getDb } from "@/db";
import { messages, routingRules } from "@/db/schema";
import { requireUser } from "@/lib/auth/cookies";
import { getEnv } from "@/lib/cloudflare";
import { splitEmailAddressList } from "@/lib/email/address";
import { matchesConditions, matchesRule } from "@/lib/email/routing";
import { loadMailboxRuleOptions } from "@/lib/email/rule-options";
import { getMailboxAccessLevel } from "@/lib/mailboxes/access";
import { createAuditLogs } from "@/lib/mailboxes/audit";
import type { RoutingRuleRouteParams } from "../types";
import { formatApplyCursor, parseApplyCursor } from "./utils";

/** Bodies are large, so rules that read them scan fewer messages per request. */
const PAGE_SIZE = 400;
const CONTENT_PAGE_SIZE = 50;
const UPDATE_CHUNK = 90;

/**
 * Applies one filter to mail already in the inbox, a page per request, newest
 * first. The caller repeats with `nextCursor` until it is null.
 */
export async function POST(request: Request, { params }: RoutingRuleRouteParams) {
	const { id } = await params;
	const env = getEnv();
	const user = await requireUser(env, request);
	const body = (await request.json().catch(() => ({}))) as { cursor?: unknown };
	const cursor = parseApplyCursor(body.cursor);
	if (cursor === undefined) return NextResponse.json({ error: "Invalid cursor" }, { status: 400 });

	const db = getDb(env);
	const [rule] = await db.select().from(routingRules).where(eq(routingRules.id, id)).limit(1);
	const access = rule?.scope === "mailbox" && rule.mailboxId
		? await getMailboxAccessLevel(db, user, rule.mailboxId)
		: null;
	if (!rule?.mailboxId || !access?.canManage) {
		return NextResponse.json({ error: "Rule not found" }, { status: 404 });
	}

	const options = (await loadMailboxRuleOptions(db, rule.mailboxId)).get(rule.id);
	const markRead = options?.markRead ?? false;
	const star = options?.star ?? false;
	const status = rule.action === "spam" || rule.action === "trash" ? rule.action : null;
	if (rule.action === "forward" || (!status && !rule.folderId && !markRead && !star)) {
		return NextResponse.json({ error: "This filter only applies to new mail" }, { status: 400 });
	}

	const conditions = options ? options.conditions : [];
	const readsContent = rule.matchField === "content" || !!conditions?.some((condition) => condition.field === "content");
	const pageSize = readsContent ? CONTENT_PAGE_SIZE : PAGE_SIZE;
	const rows = await db
		.select({
			id: messages.id,
			createdAt: messages.createdAt,
			fromAddr: messages.fromAddr,
			toAddr: messages.toAddr,
			subject: messages.subject,
			...(readsContent ? { textBody: messages.textBody, htmlBody: messages.htmlBody, snippet: messages.snippet } : {}),
		})
		.from(messages)
		.where(and(
			eq(messages.mailboxId, rule.mailboxId),
			eq(messages.direction, "inbound"),
			eq(messages.status, "received"),
			isNull(messages.folderId),
			cursor
				? or(lt(messages.createdAt, cursor.createdAt), and(eq(messages.createdAt, cursor.createdAt), lt(messages.id, cursor.id)))
				: undefined,
		))
		.orderBy(desc(messages.createdAt), desc(messages.id))
		.limit(pageSize);

	const matchedIds = rows.filter((row) => {
		const input = {
			toAddress: row.toAddr,
			toAddresses: splitEmailAddressList(row.toAddr),
			fromAddress: row.fromAddr,
			subject: row.subject,
			content: readsContent ? [row.textBody, row.htmlBody, row.snippet].filter(Boolean).join(" ") : null,
		};
		return matchesRule(rule, input) && matchesConditions(conditions, input);
	}).map((row) => row.id);

	const values = status
		? { status, folderId: null }
		: {
			...(rule.folderId ? { folderId: rule.folderId } : {}),
			...(markRead ? { read: true } : {}),
			...(star ? { starred: true } : {}),
		};
	for (let index = 0; index < matchedIds.length; index += UPDATE_CHUNK) {
		await db.update(messages).set(values).where(inArray(messages.id, matchedIds.slice(index, index + UPDATE_CHUNK)));
	}
	if (status) {
		await createAuditLogs(env, matchedIds.map((messageId) => ({
			actorUserId: user.id,
			messageId,
			action: "email.delete" as const,
			metadata: { ruleId: rule.id, status },
		})));
	}

	const last = rows.at(-1);
	return NextResponse.json({
		matched: matchedIds.length,
		nextCursor: rows.length === pageSize && last ? formatApplyCursor(last) : null,
	});
}
