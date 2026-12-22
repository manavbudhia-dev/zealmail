export type FolderListItem = {
	id: string;
	userId: string;
	mailboxId: string;
	name: string;
	color: string;
	createdAt: Date;
};

export type FolderRouteParams = {
	params: Promise<{ id: string }>;
};
