"use client";

import { useLanguage } from "./language-provider";
import type { TranslationKey } from "@/lib/i18n/types";
import { useState, useSyncExternalStore } from "react";
import { usePathname, useRouter } from "next/navigation";
import {
  Archive,
  Activity,
  CalendarClock,
  ChevronDown,
  Clock,
  FileText,
  Inbox,
  Plus,
  Send,
  ShieldAlert,
  Star,
  Trash2,
} from "@/components/icons";
import { useSelectedMailbox } from "@/components/mailbox-provider";
import { FolderDialog } from "@/components/folders/folder-dialog";
import { FolderOptionsMenu } from "@/components/folders/folder-options-menu";
import { useMailboxFolders } from "@/components/messages/use-mailbox-folders";
import { useMessageCounts } from "@/hooks/use-message-counts";
import { NavItem } from "./components-nav";
import type { NavLink } from "./components-nav-types";
import {
  getFolderNavCount,
  moveMessagesToCustomFolder,
  moveMessagesToSystemFolder,
} from "./dashboard-nav-utils";
import { NavSectionHeader, useSectionOpen } from "./nav-section-header";
import { ReorderableList } from "./reorderable-list";
import { readStorage, writeStorage } from "./reorderable-list-utils";
import { SidebarFooter } from "./sidebar-footer";
import { SidebarHeader } from "./sidebar-header";
import { SidebarScaffold } from "./sidebar-scaffold";
import { MaterialEdit, MaterialLabel } from "./material-icons";
import { useSidebar } from "./sidebar-state";

const links = [
  { href: "/compose", labelKey: "navigation.compose", icon: MaterialEdit, primary: true },
  { href: "/inbox", labelKey: "navigation.inbox", icon: Inbox, preloadMessages: true },
  { href: "/starred", labelKey: "navigation.starred", icon: Star, preloadMessages: true },
  { href: "/snoozed", labelKey: "navigation.snoozed", icon: Clock, preloadMessages: true },
  { href: "/sent", labelKey: "navigation.sent", icon: Send, preloadMessages: true },
  { href: "/scheduled", labelKey: "navigation.scheduled", icon: CalendarClock, preloadMessages: true },
  { href: "/tracking", labelKey: "navigation.tracking", icon: Activity },
  { href: "/drafts", labelKey: "navigation.drafts", icon: FileText, preloadMessages: true },
  {
    href: "/archived",
    labelKey: "navigation.archived",
    icon: Archive,
    preloadMessages: true,
  },
  { href: "/spam", labelKey: "navigation.spam", icon: ShieldAlert, preloadMessages: true },
  { href: "/trash", labelKey: "navigation.trash", icon: Trash2, preloadMessages: true },
] satisfies (Omit<NavLink, "label"> & { labelKey: TranslationKey })[];


// Drafts, Archived, Spam and Trash can be tucked under "Less"; they start shown, as in Gmail.
const MORE_LINK_HREFS = ["/drafts", "/archived", "/spam", "/trash"];
const MAX_VISIBLE_FOLDERS = 3;
const MORE_OPEN_KEY = "mailflare:nav:more-open";
const FOLDERS_OPEN_KEY = "mailflare:nav:folders-open";

const subscribeNothing = () => () => {};
const hydratedOnClient = () => true;
const hydratedOnServer = () => false;

function NavToggle({ expanded, onClick, collapsedLabel, expandedLabel }: { expanded: boolean; onClick: () => void; collapsedLabel?: string; expandedLabel?: string }) {
  const { t } = useLanguage();
  return (
    <button
      type="button"
      onClick={onClick}
      aria-expanded={expanded}
      className="flex h-8 w-full items-center gap-4 rounded-r-full pl-[26px] text-left text-sm text-[#202124] transition-colors hover:bg-[#e3e5e8] max-md:min-h-11 max-md:text-base"
    >
      <ChevronDown size={20} strokeWidth={1.75} className={expanded ? "rotate-180 transition-transform" : "transition-transform"} />
      {expanded ? (expandedLabel ?? t("navigation.less")) : (collapsedLabel ?? t("navigation.more"))}
    </button>
  );
}

export function DashboardNav({ className }: { className?: string }) {
  const { t } = useLanguage();
  const { minimal, mobile } = useSidebar();
  const pathname = usePathname();
  const router = useRouter();
  // Storage is read after hydration so the server and first client render agree.
  const hydrated = useSyncExternalStore(subscribeNothing, hydratedOnClient, hydratedOnServer);
  const [moreOpenChoice, setMoreOpen] = useState<boolean | null>(null);
  const [foldersOpenChoice, setFoldersOpen] = useState<boolean | null>(null);
  const moreOpen = moreOpenChoice ?? (!hydrated || readStorage(MORE_OPEN_KEY, true));
  const foldersOpen = foldersOpenChoice ?? (hydrated && readStorage(FOLDERS_OPEN_KEY, false));
  const [foldersSectionOpen, toggleFoldersSection] = useSectionOpen("mailflare:nav:folders-section-open");
  const { selectedMailbox, isLoading } = useSelectedMailbox();
  const { counts } = useMessageCounts(selectedMailbox?.id, !isLoading);
  const folders = useMailboxFolders(selectedMailbox?.id);
  const [folderDialogOpen, setFolderDialogOpen] = useState(false);
  const linksWithCounts: NavLink[] = links.filter((link) => link.href !== "/scheduled" || counts.folders.scheduled.total > 0).map(({ labelKey, ...rest }): NavLink => {
    const link = { ...rest, label: t(labelKey) };
    if (link.href === "/inbox") {
      return { ...link, count: getFolderNavCount("inbox", counts.folders) };
    }
    if (link.href === "/starred") {
      return { ...link, count: getFolderNavCount("starred", counts.folders) };
    }
    if (link.href === "/snoozed") {
      return { ...link, count: getFolderNavCount("snoozed", counts.folders) };
    }
    if (link.href === "/sent") {
      return { ...link, count: getFolderNavCount("sent", counts.folders) };
    }
    if (link.href === "/scheduled") {
      return { ...link, count: counts.folders.scheduled.total };
    }
    if (link.href === "/drafts") {
      return { ...link, count: getFolderNavCount("drafts", counts.folders) };
    }
    if (link.href === "/archived") {
      return {
        ...link,
        count: getFolderNavCount("archived", counts.folders),
        onMessageDrop: (messageIds: string[]) =>
          void moveMessagesToSystemFolder(messageIds, "archive"),
      };
    }
    if (link.href === "/spam") {
      return {
        ...link,
        count: getFolderNavCount("spam", counts.folders),
        onMessageDrop: (messageIds: string[]) =>
          void moveMessagesToSystemFolder(messageIds, "spam"),
      };
    }
    if (link.href === "/trash") {
      return {
        ...link,
        count: getFolderNavCount("trash", counts.folders),
        onMessageDrop: (messageIds: string[]) =>
          void moveMessagesToSystemFolder(messageIds, "trash"),
      };
    }
    return link;
  });

  function toggleMore() {
    writeStorage(MORE_OPEN_KEY, !moreOpen);
    setMoreOpen(!moreOpen);
  }

  function toggleFolders() {
    writeStorage(FOLDERS_OPEN_KEY, !foldersOpen);
    setFoldersOpen(!foldersOpen);
  }

  const isActiveHref = (href: string) => pathname === href || pathname.startsWith(`${href}/`);
  const composeLink = linksWithCounts.find((link) => link.href === "/compose");
  const mainLinks = linksWithCounts.filter((link) => link.href !== "/compose" && !MORE_LINK_HREFS.includes(link.href!));
  const moreLinks = linksWithCounts.filter((link) => MORE_LINK_HREFS.includes(link.href!));
  // The icon rail has no room for text toggles. When collapsed, the page you are on stays listed on its own.
  const showAllMoreLinks = minimal || moreOpen;
  const foldersOverflow = !minimal && folders.length > MAX_VISIBLE_FOLDERS;

  return (
    <SidebarScaffold className={className} header={mobile ? <SidebarHeader href="/inbox" /> : undefined} footer={<SidebarFooter />}>
      {composeLink && !mobile && <NavItem labelClassName="font-medium" link={composeLink} />}
      {minimal && <hr className="mx-6 my-2 border-neutral-200/70" />}
      <ReorderableList
        storageKey="mailflare:nav:layout"
        enabled={!minimal}
        lists={[
          { id: "main", items: mainLinks.map((link) => ({ id: link.href!, node: <NavItem link={link} /> })) },
          {
            id: "more",
            // Collapsed, "More" sits where the hidden items start; expanded, "Less" follows them, as in Gmail.
            before: minimal || moreOpen ? undefined : <NavToggle expanded={false} onClick={toggleMore} />,
            visibleIds: (ordered) => showAllMoreLinks ? ordered : ordered.filter((id) => isActiveHref(id)),
            items: moreLinks.map((link) => ({ id: link.href!, node: <NavItem link={link} /> })),
          },
        ]}
      />
      {!minimal && moreOpen && <NavToggle expanded onClick={toggleMore} />}
      {minimal && <hr className="mx-6 my-2 border-neutral-200/70" />}
      {!minimal && (
        <NavSectionHeader variant="title" label={t("navigation.folders")} open={foldersSectionOpen} onToggle={toggleFoldersSection}>
          {selectedMailbox && (
            <>
              <button
                type="button"
                className="flex h-9 w-9 items-center justify-center rounded-full text-[#444746] hover:bg-[#e3e5e8]"
                aria-label={t("navigation.createFolder")}
                onClick={() => setFolderDialogOpen(true)}
              >
                <Plus className="h-5 w-5" strokeWidth={1.75} />
              </button>
              <FolderDialog open={folderDialogOpen} onOpenChange={setFolderDialogOpen} mailboxId={selectedMailbox.id} />
            </>
          )}
        </NavSectionHeader>
      )}
      
      {!minimal && foldersSectionOpen && folders.length === 0 && (
        <div className="pl-[26px] py-1.5 text-xs text-[#5f6368]">
          {t("navigation.noFolders")}
        </div>
      )}
      {(minimal || foldersSectionOpen) && <ReorderableList
        storageKey="mailflare:nav:layout:folders"
        enabled={!minimal}
        lists={[{
          id: "folders",
          visibleIds: (ordered) => {
            if (!foldersOverflow || foldersOpen) return ordered;
            const first = ordered.slice(0, MAX_VISIBLE_FOLDERS);
            const active = ordered.slice(MAX_VISIBLE_FOLDERS).find((id) => isActiveHref(`/folders/${id}`));
            return active ? [...first, active] : first;
          },
          items: folders.map((folder) => ({
            id: folder.id,
            node: (
              <div className="group/folder flex items-start">
                <div className="min-w-0 flex-1">
                  <NavItem
                    wrap
                    link={{
                      href: `/folders/${folder.id}`,
                      label: folder.name,
                      icon: MaterialLabel,
                      preloadMessages: true,
                      iconColor: folder.color,
                      count: counts.customFolders[folder.id]?.unread,
                      onMessageDrop: (messageIds: string[]) =>
                        void moveMessagesToCustomFolder(messageIds, folder.id),
                    }}
                  />
                </div>
                {!minimal && selectedMailbox && (
                  <FolderOptionsMenu
                    folder={folder}
                    mailboxId={selectedMailbox.id}
                    onDeleted={() => {
                      if (isActiveHref(`/folders/${folder.id}`)) router.push("/inbox");
                    }}
                  />
                )}
              </div>
            ),
          })),
        }]}
      />}
      {foldersSectionOpen && foldersOverflow && <NavToggle expanded={foldersOpen} onClick={toggleFolders} />}
    </SidebarScaffold>
  );
}
