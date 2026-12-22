import { eq } from "drizzle-orm";
import { NextResponse } from "next/server";
import { getDb } from "@/db";
import { routingRuleOptions, routingRules } from "@/db/schema";
import { requireUser } from "@/lib/auth/cookies";
import { getEnv } from "@/lib/cloudflare";
import { loadMailboxRuleOptions } from "@/lib/email/rule-options";
import { getMailboxAccessLevel } from "@/lib/mailboxes/access";
import { routingRuleSchema } from "@/lib/validators";
import { checkRuleOptionsAvailable, getRuleOptions, resolveRuleTarget, toRuleOptionsRow } from "../utils";
import type { RoutingRuleRouteParams } from "./types";

export async function PATCH(request: Request, { params }: RoutingRuleRouteParams) {
	const { id } = await params;
	const env = getEnv();
	const user = await requireUser(env, request);
	const parsed = routingRuleSchema.safeParse(await request.json());
	if (!parsed.success) {
		return NextResponse.json({ error: parsed.error.flatten() }, { status: 400 });
	}

	const db = getDb(env);
	const [rule] = await db.select().from(routingRules).where(eq(routingRules.id, id)).limit(1);
	if (rule?.scope !== "mailbox" || !rule.mailboxId || rule.mailboxId !== parsed.data.mailboxId) {
		return NextResponse.json({ error: "Rule not found" }, { status: 404 });
	}
	const access = await getMailboxAccessLevel(db, user, rule.mailboxId);
	if (!access?.canManage) {
		return NextResponse.json({ error: "Rule not found" }, { status: 404 });
	}

	const target = await resolveRuleTarget(db, rule.mailboxId, parsed.data);
	if ("error" in target) {
		return NextResponse.json({ error: target.error }, { status: target.status });
	}

	const options = getRuleOptions(target.action, parsed.data);
	const unavailable = options && await checkRuleOptionsAvailable(db);
	if (unavailable) return NextResponse.json({ error: unavailable.error }, { status: unavailable.status });

	const updateRule = db
		.update(routingRules)
		.set({
			pattern: parsed.data.matchValue.trim(),
			matchField: parsed.data.matchField,
			matchOperator: parsed.data.matchOperator,
			matchValue: parsed.data.matchValue.trim(),
			action: target.action,
			folderId: target.folderId,
			forwardTo: target.forwardTo,
			keepCopy: target.keepCopy,
			priority: parsed.data.priority,
		})
		.where(eq(routingRules.id, id));
	const clearOptions = db.delete(routingRuleOptions).where(eq(routingRuleOptions.ruleId, id));
	if (options) await db.batch([updateRule, clearOptions, db.insert(routingRuleOptions).values(toRuleOptionsRow(id, options))]);
	else if ((await loadMailboxRuleOptions(db, rule.mailboxId)).has(id)) await db.batch([updateRule, clearOptions]);
	else await updateRule;

	return NextResponse.json({ ok: true });
}

export async function DELETE(request: Request, { params }: RoutingRuleRouteParams) {
	const { id } = await params;
	const env = getEnv();
	const user = await requireUser(env, request);
	const db = getDb(env);
	const [rule] = await db.select().from(routingRules).where(eq(routingRules.id, id)).limit(1);
	if (rule?.scope !== "mailbox" || !rule.mailboxId) {
		return NextResponse.json({ error: "Rule not found" }, { status: 404 });
	}
	const access = await getMailboxAccessLevel(db, user, rule.mailboxId);
	if (!access?.canManage) {
		return NextResponse.json({ error: "Rule not found" }, { status: 404 });
	}

	await db.delete(routingRules).where(eq(routingRules.id, id));

	return NextResponse.json({ ok: true });
}
