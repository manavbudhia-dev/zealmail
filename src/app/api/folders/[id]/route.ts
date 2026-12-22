import { and, eq, ne } from "drizzle-orm";
import { NextResponse } from "next/server";
import { getDb } from "@/db";
import { folders, messages, routingRules } from "@/db/schema";
import { requireUser } from "@/lib/auth/cookies";
import { getEnv } from "@/lib/cloudflare";
import { updateFolderSchema } from "@/lib/validators";
import type { FolderRouteParams } from "../types";
import { getFolderTabsError, getMailboxFolderAccess, setFolderTab } from "../utils";

async function getManagedFolder(request: Request, params: FolderRouteParams["params"]) {
	const { id } = await params;
	const env = getEnv();
	const user = await requireUser(env, request);
	const db = getDb(env);
	const [folder] = await db.select().from(folders).where(eq(folders.id, id)).limit(1);
	const access = folder ? await getMailboxFolderAccess(db, user, folder.mailboxId) : null;
	return { db, folder: access?.canManage ? folder : null };
}

export async function PATCH(request: Request, { params }: FolderRouteParams) {
	const { db, folder } = await getManagedFolder(request, params);
	if (!folder) return NextResponse.json({ error: "Folder not found" }, { status: 404 });
	const parsed = updateFolderSchema.safeParse(await request.json());
	if (!parsed.success) {
		return NextResponse.json({ error: parsed.error.flatten() }, { status: 400 });
	}

	const { name = folder.name, color = folder.color, showAsTab } = parsed.data;
	const [duplicate] = await db
		.select({ id: folders.id })
		.from(folders)
		.where(and(eq(folders.mailboxId, folder.mailboxId), eq(folders.name, name), ne(folders.id, folder.id)))
		.limit(1);
	if (duplicate) return NextResponse.json({ error: "Folder already exists" }, { status: 409 });

	const tabsError = showAsTab === undefined ? null : await getFolderTabsError(db);
	if (tabsError && showAsTab) return NextResponse.json({ error: tabsError }, { status: 503 });

	await db.update(folders).set({ name, color }).where(eq(folders.id, folder.id));
	if (showAsTab !== undefined && !tabsError) await setFolderTab(db, folder.id, showAsTab);

	return NextResponse.json({ ok: true });
}

/** Deletes the folder and the filters that file into it. Its mail goes back to where its status lists it. */
export async function DELETE(request: Request, { params }: FolderRouteParams) {
	const { db, folder } = await getManagedFolder(request, params);
	if (!folder) return NextResponse.json({ error: "Folder not found" }, { status: 404 });

	await db.batch([
		db.delete(routingRules).where(eq(routingRules.folderId, folder.id)),
		db.update(messages).set({ folderId: null }).where(eq(messages.folderId, folder.id)),
		db.delete(folders).where(eq(folders.id, folder.id)),
	]);

	return NextResponse.json({ ok: true });
}
