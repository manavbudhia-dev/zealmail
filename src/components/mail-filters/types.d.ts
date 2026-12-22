import type { InboxRule } from "@/components/settings/inbox-rules-types";

export type FilterDialogProps = {
	open: boolean;
	onOpenChange: (open: boolean) => void;
	mailboxId: string;
	/** Edits this filter; without it the dialog creates one. */
	rule?: InboxRule | null;
	/** Prefills "From" when filtering mail like the one being read. */
	senderAddress?: string;
};
