"use client";

import Link from "next/link";
import type { DragEvent } from "react";
import { useState } from "react";
import type { CustomFolder } from "@/components/dashboard-nav-types";
import { moveMessagesToCustomFolder, moveMessagesToSystemFolder } from "@/components/dashboard-nav-utils";
import { FolderDialog } from "@/components/folders/folder-dialog";
import { Folder, Inbox, Plus } from "@/components/icons";
import { useLanguage } from "@/components/language-provider";
import { Tooltip } from "@/components/ui/tooltip";
import type { MessageCounts } from "@/hooks/types";
import { getMessageDragData } from "@/lib/messages/drag-utils";
import { cn } from "@/lib/utils";
import { useMailboxFolders } from "./use-mailbox-folders";

type InboxTabsProps = {
	mailboxId: string;
	/** The folder being listed; undefined is the inbox itself. */
	folderId?: string;
	counts: MessageCounts;
	compact: boolean;
};

/** The inbox and the folders shown as tabs. Hidden in folders that are not tabs. */
export function InboxTabs({ mailboxId, folderId, counts, compact }: InboxTabsProps) {
	const { t } = useLanguage();
	const [creating, setCreating] = useState(false);
	const tabs = useMailboxFolders(mailboxId).filter((folder) => folder.showAsTab);
	if (folderId && !tabs.some((tab) => tab.id === folderId)) return null;

	return (
		<nav aria-label={t("list.tabs")} className="flex shrink-0 items-stretch overflow-x-auto border-b border-neutral-200">
			<InboxTab
				href="/inbox"
				label={t("list.primaryTab")}
				unread={counts.folders.inbox.unread}
				active={!folderId}
				compact={compact}
				onDropMessages={(ids) => moveMessagesToSystemFolder(ids, "inbox")}
			/>
			{tabs.map((tab) => (
				<InboxTab
					key={tab.id}
					href={`/folders/${tab.id}`}
					label={tab.name}
					folder={tab}
					unread={counts.customFolders[tab.id]?.unread}
					active={tab.id === folderId}
					compact={compact}
					onDropMessages={(ids) => moveMessagesToCustomFolder(ids, tab.id)}
				/>
			))}
			<Tooltip label={t("list.addTab")} className="shrink-0 self-center">
				<button
					type="button"
					aria-label={t("list.addTab")}
					onClick={() => setCreating(true)}
					className="mx-1 flex h-8 w-8 items-center justify-center rounded-full text-neutral-500 hover:bg-neutral-100"
				>
					<Plus className="h-4 w-4" />
				</button>
			</Tooltip>
			<FolderDialog open={creating} onOpenChange={setCreating} mailboxId={mailboxId} defaultShowAsTab />
		</nav>
	);
}

type InboxTabProps = {
	href: string;
	label: string;
	folder?: CustomFolder;
	unread?: number;
	active: boolean;
	compact: boolean;
	onDropMessages: (messageIds: string[]) => Promise<void>;
};

function InboxTab({ href, label, folder, unread, active, compact, onDropMessages }: InboxTabProps) {
	const [dragOver, setDragOver] = useState(false);
	const Icon = folder ? Folder : Inbox;

	function onDrop(event: DragEvent) {
		setDragOver(false);
		const payload = getMessageDragData(event.dataTransfer);
		if (!payload || active) return;
		event.preventDefault();
		void onDropMessages(payload.messageIds).catch((error) => console.error(error));
	}

	return (
		<Link
			href={href}
			aria-current={active ? "page" : undefined}
			onDragOver={(event) => {
				event.preventDefault();
				setDragOver(true);
			}}
			onDragLeave={() => setDragOver(false)}
			onDrop={onDrop}
			className={cn(
				"flex shrink-0 items-center gap-2 border-b-2 text-sm transition-colors focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-blue-600",
				compact ? "h-10 px-3" : "h-12 min-w-32 px-4",
				active ? "border-b-blue-600 font-semibold text-blue-700" : "border-b-transparent text-neutral-600 hover:bg-neutral-50",
				dragOver && "bg-blue-50",
			)}
		>
			<Icon className="h-4 w-4 shrink-0" style={folder ? { color: folder.color } : undefined} />
			<span className="max-w-40 truncate">{label}</span>
			{!!unread && (
				<span className="rounded-full bg-blue-100 px-1.5 text-xs font-semibold leading-5 text-blue-700">{unread > 99 ? "99+" : unread}</span>
			)}
		</Link>
	);
}
