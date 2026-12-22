"use client";

import { useState } from "react";
import type { CustomFolder } from "@/components/dashboard-nav-types";
import { MoreVertical, Pencil, Trash2 } from "@/components/icons";
import { useLanguage } from "@/components/language-provider";
import { MessageActionMenu, MessageActionMenuItem } from "@/components/message-actions/action-menu";
import { alertDialog, confirmDestructive } from "@/components/ui/confirm-dialog";
import { deleteFolder } from "@/lib/folders/client";
import { FolderDialog } from "./folder-dialog";

/** Edit and delete for one folder in the sidebar. */
export function FolderOptionsMenu({ folder, mailboxId, onDeleted }: { folder: CustomFolder; mailboxId: string; onDeleted: () => void }) {
	const { t } = useLanguage();
	const [editing, setEditing] = useState(false);
	const label = t("navigation.folderOptions", { name: folder.name });

	async function onDelete() {
		if (!await confirmDestructive(t("navigation.deleteFolderConfirm", { name: folder.name }))) return;
		try {
			await deleteFolder(folder.id);
			onDeleted();
		} catch (error) {
			void alertDialog(error instanceof Error && error.message ? error.message : t("navigation.folderSaveFailed"));
		}
	}

	return (
		// The sidebar list starts a drag on press and hold; the menu must not.
		<span className="shrink-0" onPointerDown={(event) => event.stopPropagation()}>
			<MessageActionMenu
				label={label}
				trigger={
					<button
						type="button"
						aria-label={label}
						className="flex h-8 w-7 items-center justify-center rounded-full text-[#444746] opacity-0 hover:bg-[#e3e5e8] focus-visible:opacity-100 group-hover/folder:opacity-100 data-[state=open]:opacity-100 max-md:opacity-100"
					>
						<MoreVertical className="h-4 w-4" />
					</button>
				}
			>
				<MessageActionMenuItem icon={<Pencil className="h-4 w-4" />} onSelect={() => setEditing(true)}>
					{t("navigation.editFolder")}
				</MessageActionMenuItem>
				<MessageActionMenuItem icon={<Trash2 className="h-4 w-4" />} destructive onSelect={() => void onDelete()}>
					{t("navigation.deleteFolder")}
				</MessageActionMenuItem>
			</MessageActionMenu>
			<FolderDialog open={editing} onOpenChange={setEditing} mailboxId={mailboxId} folder={folder} />
		</span>
	);
}
