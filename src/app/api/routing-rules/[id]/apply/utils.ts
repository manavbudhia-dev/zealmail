type ApplyCursor = { createdAt: Date; id: string };

export function formatApplyCursor(row: ApplyCursor): string {
	return `${row.createdAt.getTime()}:${row.id}`;
}

/** Null starts from the newest message; undefined means the value is not a cursor. */
export function parseApplyCursor(value: unknown): ApplyCursor | null | undefined {
	if (value === undefined || value === null) return null;
	const match = typeof value === "string" ? /^(\d{1,15}):(.+)$/.exec(value) : null;
	return match ? { createdAt: new Date(Number(match[1])), id: match[2] } : undefined;
}
