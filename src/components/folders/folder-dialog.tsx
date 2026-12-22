"use client";

import type { FormEvent } from "react";
import { useState } from "react";
import type { CustomFolder } from "@/components/dashboard-nav-types";
import { useLanguage } from "@/components/language-provider";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { saveFolder } from "@/lib/folders/client";
import { folderColorKeys } from "@/lib/folders/color-keys";
import { DEFAULT_FOLDER_COLOR, FOLDER_COLOR_OPTIONS } from "@/lib/folders/colors";
import type { FolderColor } from "@/lib/folders/types";
import type { FolderDialogProps } from "./types";

/** Creates a folder in `mailboxId`, or edits `folder` when one is given. */
export function FolderDialog({ open, onOpenChange, ...form }: FolderDialogProps) {
	const { t } = useLanguage();
	return (
		<Dialog open={open} onOpenChange={onOpenChange}>
			<DialogContent>
				<DialogHeader>
					<DialogTitle>{form.folder ? t("navigation.editFolder") : t("navigation.createFolder")}</DialogTitle>
					<DialogDescription>{t("navigation.folderDescription")}</DialogDescription>
				</DialogHeader>
				{/* Mounted only while the dialog is open, so every opening starts from the props. */}
				<FolderForm {...form} onClose={() => onOpenChange(false)} />
			</DialogContent>
		</Dialog>
	);
}

function FolderForm({ mailboxId, folder, defaultShowAsTab = false, onSaved, onClose }: Omit<FolderDialogProps, "open" | "onOpenChange"> & { onClose: () => void }) {
	const { t } = useLanguage();
	const [name, setName] = useState(folder?.name ?? "");
	const [color, setColor] = useState<FolderColor>((folder?.color as FolderColor | undefined) ?? DEFAULT_FOLDER_COLOR);
	const [showAsTab, setShowAsTab] = useState(folder?.showAsTab ?? defaultShowAsTab);
	const [saving, setSaving] = useState(false);
	const [error, setError] = useState<string | null>(null);

	async function onSubmit(event: FormEvent<HTMLFormElement>) {
		event.preventDefault();
		// React bubbles this through the portal into a form that opened the dialog.
		event.stopPropagation();
		setSaving(true);
		setError(null);
		try {
			const saved: CustomFolder = await saveFolder({ id: folder?.id, mailboxId, name: name.trim(), color, showAsTab });
			onClose();
			onSaved?.(saved);
		} catch (saveError) {
			setError(saveError instanceof Error && saveError.message ? saveError.message : t("navigation.folderSaveFailed"));
			setSaving(false);
		}
	}

	return (
		<form onSubmit={onSubmit} className="space-y-4">
			<div className="space-y-2">
				<Label htmlFor="folderName">{t("navigation.folderName")}</Label>
				<Input
					id="folderName"
					value={name}
					maxLength={80}
					onChange={(event) => setName(event.target.value)}
					placeholder={t("navigation.folderExample")}
					autoFocus
				/>
			</div>
			<div className="space-y-2">
				<Label>{t("navigation.color")}</Label>
				<div className="flex flex-wrap gap-2" role="radiogroup" aria-label={t("navigation.folderColor")}>
					{FOLDER_COLOR_OPTIONS.map((option) => (
						<button
							key={option.value}
							type="button"
							role="radio"
							aria-checked={color === option.value}
							aria-label={t(folderColorKeys[option.value])}
							title={t(folderColorKeys[option.value])}
							onClick={() => setColor(option.value)}
							className={`h-8 w-8 rounded-full border-2 transition-transform hover:scale-110 ${color === option.value
								? "border-neutral-900 ring-2 ring-neutral-300 ring-offset-2"
								: "border-transparent"}`}
							style={{ backgroundColor: option.value }}
						/>
					))}
				</div>
			</div>
			<label className="flex items-center gap-2 text-sm text-neutral-700">
				<Checkbox checked={showAsTab} onChange={(event) => setShowAsTab(event.target.checked)} />
				{t("navigation.showAsTab")}
			</label>
			{error && <p role="alert" className="text-sm text-red-600">{error}</p>}
			<Button type="submit" disabled={saving || !name.trim()}>
				{saving ? t("common.saving") : folder ? t("common.save") : t("navigation.createFolder")}
			</Button>
		</form>
	);
}
