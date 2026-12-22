import { and, asc, eq } from "drizzle-orm";
import type { getDb } from "@/db";
import { folders, folderTabs } from "@/db/schema";
import { isMissingTableError } from "@/lib/database-errors";
import { DATABASE_UPDATE_REQUIRED } from "@/lib/migrations/messages";
import type { SessionUser } from "@/lib/auth/types";
import { getMailboxAccessLevel } from "@/lib/mailboxes/access";

type Db = ReturnType<typeof getDb>;

export async function getMailboxFolderAccess(db: Db, user: SessionUser, mailboxId: string) {
	const access = await getMailboxAccessLevel(db, user, mailboxId);
	if (!access?.canRead) return null;
	return { mailboxId: access.mailbox.id, mailboxUserId: access.mailbox.userId, canManage: access.canManage };
}

export async function listFoldersForMailbox(db: Db, mailboxId: string) {
	const [rows, tabs] = await Promise.all([
		db
			.select()
			.from(folders)
			.where(eq(folders.mailboxId, mailboxId))
			.orderBy(asc(folders.name)),
		listTabFolderIds(db, mailboxId),
	]);
	return rows.map((row) => ({ ...row, showAsTab: tabs.has(row.id) }));
}

/** Folders shown as inbox tabs. None before migration 0091. */
async function listTabFolderIds(db: Db, mailboxId: string): Promise<Set<string>> {
	try {
		const rows = await db
			.select({ folderId: folderTabs.folderId })
			.from(folderTabs)
			.innerJoin(folders, eq(folders.id, folderTabs.folderId))
			.where(eq(folders.mailboxId, mailboxId));
		return new Set(rows.map((row) => row.folderId));
	} catch (error) {
		if (isMissingTableError(error)) return new Set();
		throw error;
	}
}

/** Checked before anything is saved, so asking for a tab never half succeeds. */
export async function getFolderTabsError(db: Db): Promise<string | null> {
	try {
		await db.select({ folderId: folderTabs.folderId }).from(folderTabs).limit(1);
		return null;
	} catch (error) {
		if (isMissingTableError(error)) return DATABASE_UPDATE_REQUIRED;
		throw error;
	}
}

export async function setFolderTab(db: Db, folderId: string, showAsTab: boolean): Promise<void> {
	if (showAsTab) await db.insert(folderTabs).values({ folderId }).onConflictDoNothing();
	else await db.delete(folderTabs).where(eq(folderTabs.folderId, folderId));
}

export async function getFolderForMailbox(db: Db, folderId: string, mailboxId: string) {
	const [folder] = await db
		.select()
		.from(folders)
		.where(and(eq(folders.id, folderId), eq(folders.mailboxId, mailboxId)))
		.limit(1);
	return folder ?? null;
}
