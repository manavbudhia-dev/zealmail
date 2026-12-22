import type { CustomFolder } from "@/components/dashboard-nav-types";

export type FolderDialogProps = {
	open: boolean;
	onOpenChange: (open: boolean) => void;
	mailboxId: string;
	/** Edits this folder; without it the dialog creates one. */
	folder?: CustomFolder;
	defaultShowAsTab?: boolean;
	onSaved?: (folder: CustomFolder) => void;
};
