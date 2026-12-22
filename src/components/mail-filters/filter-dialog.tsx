"use client";

import type { FormEvent } from "react";
import { useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { useCompose } from "@/components/compose/compose-context";
import type { CustomFolder } from "@/components/dashboard-nav-types";
import { FolderDialog } from "@/components/folders/folder-dialog";
import { Plus, X } from "@/components/icons";
import { useLanguage } from "@/components/language-provider";
import { useMailboxFolders } from "@/components/messages/use-mailbox-folders";
import { RoutingRuleSelect } from "@/components/settings/domain-routing/routing-rule-select";
import { createInboxRule, getInboxRuleDestination, updateInboxRule } from "@/components/settings/inbox-rules-utils";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { MAX_EXTRA_CONDITIONS, type RuleCondition } from "@/lib/email/rule-conditions";
import { dispatchMessagesChanged } from "@/lib/messages/change-events";
import type { FilterDialogProps } from "./types";
import { applyFilterToInbox, getInitialConditions, splitConditions } from "./utils";

const NEW_FOLDER = "new-folder";

/** Creates or edits a mailbox filter: conditions that must all match, and what to do with the mail. */
export function FilterDialog({ open, onOpenChange, ...form }: FilterDialogProps) {
	const { t } = useLanguage();
	return (
		<Dialog open={open} onOpenChange={onOpenChange}>
			<DialogContent className="max-h-[calc(100vh-4rem)] overflow-y-auto sm:w-[min(640px,calc(100vw-32px))]">
				<DialogHeader>
					<DialogTitle>{form.rule ? t("rules.update") : t("rules.new")}</DialogTitle>
					<DialogDescription>{t("rules.matchAll")}</DialogDescription>
				</DialogHeader>
				{/* Mounted only while the dialog is open, so every opening starts from the props. */}
				<FilterForm {...form} onClose={() => onOpenChange(false)} />
			</DialogContent>
		</Dialog>
	);
}

function FilterForm({ mailboxId, rule, senderAddress, onClose }: Omit<FilterDialogProps, "open" | "onOpenChange"> & { onClose: () => void }) {
	const { t } = useLanguage();
	const { showNotice } = useCompose();
	const queryClient = useQueryClient();
	const folders = useMailboxFolders(mailboxId);
	const [conditions, setConditions] = useState(() => getInitialConditions(rule, senderAddress));
	const [destination, setDestination] = useState(rule ? getInboxRuleDestination(rule) : "");
	const [forwardTo, setForwardTo] = useState(rule?.forwardTo ?? "");
	const [keepCopy, setKeepCopy] = useState(rule?.keepCopy ?? false);
	const [markRead, setMarkRead] = useState(rule?.markRead ?? false);
	const [star, setStar] = useState(rule?.star ?? false);
	const [applyExisting, setApplyExisting] = useState(false);
	const [creatingFolder, setCreatingFolder] = useState(false);
	const [saving, setSaving] = useState(false);
	const [error, setError] = useState<string | null>(null);

	const [createdFolder, setCreatedFolder] = useState<CustomFolder | null>(null);

	// Radix clears a select whose value has no option, which a folder lacks until the list (re)loads.
	const pendingFolder = destination.startsWith("folder:") && !folders.some((folder) => `folder:${folder.id}` === destination)
		? destination
		: null;
	const isForward = destination === "forward";
	const canFlag = destination === "inbox" || destination.startsWith("folder:");
	const matchesContent = conditions.some((condition) => condition.field === "content");
	const split = splitConditions(conditions);
	const complete = conditions.every((condition) => condition.value.trim())
		&& !!split
		&& !!destination
		&& (!isForward || !!forwardTo.trim())
		&& (destination !== "inbox" || markRead || star);

	function updateCondition(index: number, change: Partial<RuleCondition>) {
		setConditions((current) => current.map((condition, position) => position === index ? { ...condition, ...change } : condition));
		// Forwarding happens before the body is read, so it cannot match on content.
		if (change.field === "content" && isForward) setDestination("");
	}

	async function onSubmit(event: FormEvent<HTMLFormElement>) {
		event.preventDefault();
		if (!split) return;
		setSaving(true);
		setError(null);
		let ruleId = rule?.id;
		try {
			const input = {
				mailboxId,
				...split,
				destination,
				...(isForward ? { forwardTo: forwardTo.trim(), keepCopy } : {}),
				markRead: canFlag && markRead,
				star: canFlag && star,
				priority: rule?.priority ?? 10,
			};
			if (ruleId) await updateInboxRule(ruleId, input);
			else ruleId = (await createInboxRule(input)).id;
		} catch (saveError) {
			setError(saveError instanceof Error ? saveError.message : t("actions.error.update"));
			setSaving(false);
			return;
		}
		void queryClient.invalidateQueries({ queryKey: ["routing-rules", mailboxId] });
		// The filter is saved from here on, so a failure below must not invite saving it again.
		if (applyExisting && !isForward) {
			try {
				const count = await applyFilterToInbox(ruleId);
				showNotice(t("rules.applied", { count }));
			} catch {
				showNotice(t("rules.applyFailed"), { tone: "error" });
			}
			onClose();
			dispatchMessagesChanged();
			return;
		}
		showNotice(t("rules.saved"));
		onClose();
	}

	return (
		<>
			<form onSubmit={onSubmit} className="space-y-4">
				<div className="space-y-3">
					{conditions.map((condition, index) => (
						<div key={index} className="grid grid-cols-2 items-center gap-2 sm:grid-cols-[9.5rem_10rem_minmax(0,1fr)_2rem]">
							<RoutingRuleSelect
								aria-label={t("rules.fieldLabel")}
								value={condition.field}
								onChange={(event) => updateCondition(index, { field: event.target.value as RuleCondition["field"] })}
							>
								<option value="sender">{t("rules.field.sender")}</option>
								<option value="recipient">{t("rules.field.recipient")}</option>
								<option value="email">{t("rules.field.email")}</option>
								<option value="title">{t("rules.field.title")}</option>
								<option value="content">{t("rules.field.content")}</option>
							</RoutingRuleSelect>
							<RoutingRuleSelect
								aria-label={t("rules.matchLabel")}
								value={condition.operator}
								onChange={(event) => updateCondition(index, { operator: event.target.value as RuleCondition["operator"] })}
							>
								<option value="contains">{t("rules.operatorOption.contains")}</option>
								<option value="exact">{t("rules.operatorOption.exact")}</option>
								<option value="not_contains">{t("rules.operatorOption.notContains")}</option>
							</RoutingRuleSelect>
							<div className="col-span-2 flex items-center gap-2 sm:contents">
								<Input
									aria-label={t("rules.valueLabel")}
									value={condition.value}
									maxLength={500}
									onChange={(event) => updateCondition(index, { value: event.target.value })}
									placeholder={condition.field === "title" || condition.field === "content" ? t("rules.valuePlaceholderOther") : t("rules.valuePlaceholderEmail")}
								/>
								{conditions.length > 1 && (
									<button
										type="button"
										aria-label={t("rules.removeCondition")}
										onClick={() => setConditions((current) => current.filter((_, position) => position !== index))}
										className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-neutral-500 hover:bg-neutral-100"
									>
										<X className="h-4 w-4" />
									</button>
								)}
							</div>
						</div>
					))}
					{!split && <p className="text-xs text-neutral-500">{t("rules.needsPositive")}</p>}
					{conditions.length <= MAX_EXTRA_CONDITIONS && (
						<Button
							type="button"
							variant="ghost"
							size="sm"
							onClick={() => setConditions((current) => [...current, { field: "title", operator: "contains", value: "" }])}
						>
							<Plus className="h-4 w-4" />
							{t("rules.addCondition")}
						</Button>
					)}
				</div>
				<div className="grid min-w-0 gap-2 border-t border-neutral-200 pt-4">
					<Label htmlFor="filterDestination">{t("common.moveTo")}</Label>
					<RoutingRuleSelect
						id="filterDestination"
						value={destination}
						onChange={(event) => {
							if (event.target.value === NEW_FOLDER) setCreatingFolder(true);
							else if (event.target.value) setDestination(event.target.value);
						}}
						placeholder={t("rules.selectDestination")}
					>
						{pendingFolder && (
							<option value={pendingFolder}>
								{pendingFolder === `folder:${createdFolder?.id}` ? createdFolder?.name : t("rules.unknownFolder")}
							</option>
						)}
						{folders.map((folder) => (
							<option key={folder.id} value={`folder:${folder.id}`}>
								{folder.showAsTab ? t("rules.tabOption", { name: folder.name }) : folder.name}
							</option>
						))}
						<option value={NEW_FOLDER}>{t("rules.newFolderOption")}</option>
						<option value="inbox">{t("rules.keepInInbox")}</option>
						<option value="spam">{t("navigation.spam")}</option>
						<option value="trash">{t("navigation.trash")}</option>
						{!matchesContent && <option value="forward">{t("rules.forwardOption")}</option>}
					</RoutingRuleSelect>
				</div>
				{isForward && (
					<div className="grid gap-3">
						<div className="grid min-w-0 gap-2">
							<Label htmlFor="forwardTo">{t("rules.forwardAddress")}</Label>
							<Input
								id="forwardTo"
								type="email"
								autoComplete="email"
								value={forwardTo}
								onChange={(event) => setForwardTo(event.target.value)}
								placeholder="destination@example.com"
							/>
							<p className="text-xs leading-5 text-neutral-500">{t("rules.forwardHint")}</p>
						</div>
						<FilterCheckbox checked={keepCopy} onChange={setKeepCopy} label={t("rules.forwardKeepCopy")} />
					</div>
				)}
				{!isForward && (
					<div className="grid gap-3">
						{canFlag && <FilterCheckbox checked={markRead} onChange={setMarkRead} label={t("common.markRead")} />}
						{canFlag && <FilterCheckbox checked={star} onChange={setStar} label={t("rules.star")} />}
						<FilterCheckbox checked={applyExisting} onChange={setApplyExisting} label={t("rules.applyExisting")} />
					</div>
				)}
				{error && <p role="alert" className="text-sm text-red-600">{error}</p>}
				<div className="flex justify-end gap-2 border-t border-neutral-200 pt-4">
					<Button type="button" variant="outline" onClick={onClose}>{t("common.cancel")}</Button>
					<Button type="submit" disabled={!complete || saving}>
						{saving ? t("common.saving") : rule ? t("rules.saveChanges") : t("rules.create")}
					</Button>
				</div>
			</form>
			<FolderDialog
				open={creatingFolder}
				onOpenChange={setCreatingFolder}
				mailboxId={mailboxId}
				onSaved={(folder) => {
					setCreatedFolder(folder);
					setDestination(`folder:${folder.id}`);
				}}
			/>
		</>
	);
}

function FilterCheckbox({ checked, onChange, label }: { checked: boolean; onChange: (checked: boolean) => void; label: string }) {
	return (
		<label className="flex items-center gap-2 text-sm text-neutral-700">
			<Checkbox checked={checked} onChange={(event) => onChange(event.target.checked)} />
			{label}
		</label>
	);
}
