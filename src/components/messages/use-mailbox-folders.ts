"use client";

import { useEffect, useState } from "react";
import { FOLDERS_CHANGED_EVENT, getMailboxFolders } from "@/lib/folders/client";
import { getClientSessionToken } from "@/lib/auth/client";
import type { CustomFolder } from "@/components/dashboard-nav-types";

export function useMailboxFolders(mailboxId: string | undefined): CustomFolder[] {
	const [fetched, setFetched] = useState<{ mailboxId: string; sessionToken: string | null; folders: CustomFolder[] } | null>(null);

	useEffect(() => {
		if (!mailboxId) return;
		const id = mailboxId;
		let cancelled = false;
		function load() {
			getMailboxFolders<{ folders?: CustomFolder[] }>(id)
				.then((data) => {
					const folders = data.folders ?? [];
					if (!cancelled) setFetched({ mailboxId: id, sessionToken: getClientSessionToken(), folders });
				})
				.catch(() => undefined);
		}
		load();
		window.addEventListener(FOLDERS_CHANGED_EVENT, load);
		return () => {
			cancelled = true;
			window.removeEventListener(FOLDERS_CHANGED_EVENT, load);
		};
	}, [mailboxId]);

	if (!mailboxId) return [];
	return fetched?.mailboxId === mailboxId && fetched.sessionToken === getClientSessionToken() ? fetched.folders : [];
}
