"use client";

import type { KeyboardEvent } from "react";
import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Folder, Forward, Plus, ShieldAlert, Trash2 } from "@/components/icons";
import { useLanguage } from "@/components/language-provider";
import { useSelectedMailbox } from "@/components/mailbox-provider";
import { Button } from "@/components/ui/button";
import { FilterDialog } from "@/components/mail-filters/filter-dialog";
import type { InboxRule } from "./inbox-rules-types";
import {
  deleteInboxRule,
  fetchInboxRules,
  fetchRuleFolders,
  getRuleFieldLabel,
  getRuleOperatorLabel,
} from "./inbox-rules-utils";

export function InboxRules() {
  const { t } = useLanguage();
  const queryClient = useQueryClient();
  const { selectedMailbox } = useSelectedMailbox();
  const [dialogOpen, setDialogOpen] = useState(false);
  const [editingRule, setEditingRule] = useState<InboxRule | null>(null);
  const mailboxId = selectedMailbox?.id ?? "";

  const folders = useQuery({
    queryKey: ["folders", mailboxId],
    enabled: !!mailboxId,
    queryFn: () => fetchRuleFolders(mailboxId),
  });
  const rules = useQuery({
    queryKey: ["routing-rules", mailboxId],
    enabled: !!mailboxId,
    queryFn: () => fetchInboxRules(mailboxId),
  });

  const remove = useMutation({
    mutationFn: deleteInboxRule,
    onSuccess: () =>
      queryClient.invalidateQueries({ queryKey: ["routing-rules", mailboxId] }),
  });

  const folderMap = new Map(
    (folders.data?.folders ?? []).map((folder) => [folder.id, folder.name]),
  );

  function getRuleDestinationLabel(rule: InboxRule) {
    if (rule.action === "forward") {
      return t(rule.keepCopy ? "rules.forwardCopyTo" : "rules.forwardTo", { to: rule.forwardTo ?? "—" });
    }
    if (rule.action === "spam") return t("navigation.spam");
    if (rule.action === "trash") return t("navigation.trash");
    const kept = !rule.folderId && (rule.markRead || rule.star);
    return [
      kept ? t("rules.keepInInbox") : folderMap.get(rule.folderId ?? "") ?? t("rules.unknownFolder"),
      rule.markRead && t("common.markRead"),
      rule.star && t("rules.star"),
    ].filter(Boolean).join(" · ");
  }

  function openCreateDialog() {
    setEditingRule(null);
    setDialogOpen(true);
  }

  function openEditDialog(rule: InboxRule) {
    setEditingRule(rule);
    setDialogOpen(true);
  }

  function onRuleKeyDown(
    event: KeyboardEvent<HTMLDivElement>,
    rule: InboxRule,
  ) {
    if (event.key !== "Enter" && event.key !== " ") return;
    event.preventDefault();
    openEditDialog(rule);
  }

  return (
    <section className="space-y-4">
      <div className="flex flex-row items-center">
        <header className="flex-1">
          <h2 className="text-2xl font-semibold text-neutral-900">
            {t("rules.mailboxTitle")}
          </h2>
          <p className="mt-1 text-sm text-neutral-500">
            {t("rules.appliedAfterDelivery")}
          </p>
        </header>

        <Button type="button" onClick={openCreateDialog} disabled={!mailboxId}>
          <Plus className="h-4 w-4" />
          {t("rules.new")}
        </Button>
      </div>
      <div className="rounded-3xl bg-white p-6">
        {(rules.data?.rules ?? []).length === 0 && (
          <p className="text-sm text-neutral-500">{t("rules.none")}</p>
        )}
        <div className="space-y-1">
          {(rules.data?.rules ?? []).map((rule) => (
            <div
              key={rule.id}
              role="button"
              tabIndex={0}
              onClick={() => openEditDialog(rule)}
              onKeyDown={(event) => onRuleKeyDown(event, rule)}
              className="group flex cursor-pointer items-center gap-3 rounded-xl bg-neutral-50 px-3 py-3 outline-none transition-colors hover:bg-neutral-100 focus-visible:ring-2 focus-visible:ring-blue-200"
            >
              <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-blue-50 text-blue-700">
                {rule.action === "forward" ? (
                  <Forward className="h-4 w-4" />
                ) : rule.action === "spam" ? (
                  <ShieldAlert className="h-4 w-4" />
                ) : rule.action === "trash" ? (
                  <Trash2 className="h-4 w-4" />
                ) : (
                  <Folder className="h-4 w-4" />
                )}
              </div>
              <div className="min-w-0 flex-1">
                <p className="truncate text-sm font-medium text-neutral-900">
                  {[
                    { field: rule.matchField, operator: rule.matchOperator, value: rule.matchValue || rule.pattern },
                    ...rule.conditions,
                  ].map((condition) => `${getRuleFieldLabel(condition.field, t)} ${getRuleOperatorLabel(condition.operator, t)} ${condition.value}`).join(" · ")}
                </p>
                <p className="truncate text-xs text-neutral-500">
                  {getRuleDestinationLabel(rule)}
                </p>
              </div>
              <Button
                type="button"
                variant="ghost"
                size="sm"
                disabled={remove.isPending}
                onClick={(event) => {
                  event.stopPropagation();
                  remove.mutate(rule.id);
                }}
                onKeyDown={(event) => event.stopPropagation()}
                className="opacity-0 transition-opacity group-hover:opacity-100 group-focus-within:opacity-100"
                aria-label={t("rules.delete")}
              >
                <Trash2 className="h-4 w-4" />
              </Button>
            </div>
          ))}
        </div>
      </div>

      {mailboxId && <FilterDialog open={dialogOpen} onOpenChange={setDialogOpen} mailboxId={mailboxId} rule={editingRule} />}
    </section>
  );
}
