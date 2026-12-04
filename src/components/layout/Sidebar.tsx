"use client";

import { useEffect, useRef, useState, type ComponentType } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  ChevronsLeft,
  ChevronsRight,
  Kanban,
  LayoutDashboard,
  Lock,
  Menu,
  Plus,
  Settings,
  Star,
  UserCheck,
  Users,
  X,
} from "lucide-react";
import { cn } from "@/lib/utils";
import { trpc } from "@/trpc/client";
import { parseIdList, prefKey, toggleId, usePref } from "@/lib/prefs";
import { SignOutButton } from "@/components/auth/SignOutButton";
import { SearchTrigger } from "@/components/search/SearchTrigger";
import { NewTaskDialog } from "@/components/dashboard/NewTaskDialog";
import { NotificationBell } from "./NotificationBell";
import { ThemeToggle } from "./ThemeToggle";
import { WorkspaceSwitcher } from "./WorkspaceSwitcher";

const RECENT_LIMIT = 5;

/// Visual tooltip for the collapsed rail. The link's accessible name comes
/// from aria-label, so this is presentation only; it shows on hover and on
/// keyboard focus.
function RailTooltip({ label }: { label: string }) {
  return (
    <span
      aria-hidden
      className="pointer-events-none absolute top-1/2 left-full z-50 ml-2 hidden -translate-y-1/2 rounded bg-ink px-2 py-1 text-xs whitespace-nowrap text-surface shadow group-hover:block group-focus-visible:block"
    >
      {label}
    </span>
  );
}

function NavLink({
  href,
  label,
  icon: Icon,
  active,
  collapsed,
  badge,
  onNavigate,
}: {
  href: string;
  label: string;
  icon: ComponentType<{ className?: string }>;
  active: boolean;
  collapsed: boolean;
  badge?: number;
  onNavigate?: () => void;
}) {
  return (
    <Link
      href={href}
      onClick={onNavigate}
      aria-label={collapsed ? (badge ? `${label} (${badge})` : label) : undefined}
      aria-current={active ? "page" : undefined}
      className={cn(
        "group relative flex items-center gap-2.5 rounded-md text-sm font-medium transition-colors",
        collapsed ? "justify-center p-2" : "px-2.5 py-2",
        active
          ? "bg-[#1D5C8A]/10 text-accent dark:bg-[#5FB4E0]/22"
          : "text-ink-muted hover:bg-subtle hover:text-ink",
      )}
    >
      <Icon className="h-4 w-4 shrink-0" />
      {!collapsed && <span className="min-w-0 flex-1 truncate">{label}</span>}
      {!!badge && !collapsed && (
        <span className="rounded-full bg-subtle px-1.5 font-[family-name:var(--font-plex-mono)] text-[11px] text-ink-muted tabular-nums">
          {badge}
        </span>
      )}
      {!!badge && collapsed && <span className="absolute top-1 right-1 h-1.5 w-1.5 rounded-full bg-accent" />}
      {collapsed && <RailTooltip label={badge ? `${label} (${badge})` : label} />}
    </Link>
  );
}

function QuickCreate({
  orgSlug,
  organizationId,
  collapsed,
  onNavigate,
}: {
  orgSlug: string;
  organizationId: string;
  collapsed: boolean;
  onNavigate?: () => void;
}) {
  const [open, setOpen] = useState(false);
  const [creatingTask, setCreatingTask] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  const { data: boards } = trpc.board.list.useQuery({ organizationId }, { enabled: creatingTask });

  useEffect(() => {
    if (!open) return;
    const onDown = (e: PointerEvent) => {
      if (!ref.current?.contains(e.target as Node)) setOpen(false);
    };
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && setOpen(false);
    document.addEventListener("pointerdown", onDown);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("pointerdown", onDown);
      document.removeEventListener("keydown", onKey);
    };
  }, [open]);

  return (
    <div ref={ref} className="relative">
      <button
        type="button"
        aria-haspopup="menu"
        aria-expanded={open}
        aria-label="Create new"
        onClick={() => setOpen((v) => !v)}
        className={cn(
          "group relative flex w-full items-center gap-2 rounded-md bg-accent text-sm font-medium text-white hover:bg-accent-strong dark:text-[#0B1F2E]",
          collapsed ? "justify-center p-2" : "px-2.5 py-1.5",
        )}
      >
        <Plus className="h-4 w-4 shrink-0" />
        {!collapsed && "New"}
        {collapsed && <RailTooltip label="New task or board" />}
      </button>
      {open && (
        <div
          role="menu"
          className={cn(
            "absolute z-50 mt-1 w-44 rounded-md border border-line bg-surface p-1 shadow-lg motion-safe:animate-fade-in",
            collapsed ? "top-0 left-full ml-2" : "top-full left-0",
          )}
        >
          <button
            type="button"
            role="menuitem"
            onClick={() => {
              setOpen(false);
              setCreatingTask(true);
            }}
            className="flex w-full items-center gap-2 rounded px-2.5 py-1.5 text-left text-sm text-ink hover:bg-subtle"
          >
            <UserCheck className="h-3.5 w-3.5 text-ink-muted" /> Task
          </button>
          <Link
            role="menuitem"
            href={`/w/${orgSlug}/boards/new`}
            onClick={() => {
              setOpen(false);
              onNavigate?.();
            }}
            className="flex items-center gap-2 rounded px-2.5 py-1.5 text-sm text-ink hover:bg-subtle"
          >
            <Kanban className="h-3.5 w-3.5 text-ink-muted" /> Board
          </Link>
        </div>
      )}
      {creatingTask && boards && (
        <NewTaskDialog
          orgSlug={orgSlug}
          boards={boards}
          onClose={() => setCreatingTask(false)}
          onCreated={onNavigate}
        />
      )}
    </div>
  );
}

/// Pinned and recently opened boards (per user and workspace, saved in
/// this browser). Hidden in the collapsed rail.
function BoardShortcuts({
  orgSlug,
  organizationId,
  userId,
  pathname,
  onNavigate,
}: {
  orgSlug: string;
  organizationId: string;
  userId: string;
  pathname: string;
  onNavigate?: () => void;
}) {
  const { data: boards } = trpc.board.list.useQuery({ organizationId }, { staleTime: 60_000 });
  const [pinnedRaw, setPinnedRaw] = usePref(prefKey(userId, "org", organizationId, "pinned-boards"));
  const [recentRaw, setRecentRaw] = usePref(prefKey(userId, "org", organizationId, "recent-boards"));
  const pinned = parseIdList(pinnedRaw);
  const recent = parseIdList(recentRaw);

  // Remember board visits (most recent first).
  const currentBoardId = pathname.match(new RegExp(`^/w/${orgSlug}/boards/([^/]+)`))?.[1];
  useEffect(() => {
    if (!currentBoardId || currentBoardId === "new") return;
    const next = [currentBoardId, ...recent.filter((id) => id !== currentBoardId)].slice(0, RECENT_LIMIT + 5);
    if (next.join() !== recent.join()) setRecentRaw(JSON.stringify(next));
  }, [currentBoardId, recent, setRecentRaw]);

  if (!boards || boards.length === 0) return null;
  const byId = new Map(boards.map((b) => [b.id, b]));
  const pinnedBoards = pinned.map((id) => byId.get(id)).filter((b) => !!b);
  const recentBoards = recent
    .filter((id) => !pinned.includes(id))
    .map((id) => byId.get(id))
    .filter((b) => !!b)
    .slice(0, RECENT_LIMIT);

  const item = (board: { id: string; name: string; visibility?: string }, isPinned: boolean) => {
    const active = currentBoardId === board.id;
    return (
      <li key={board.id} className="group/item relative">
        <Link
          href={`/w/${orgSlug}/boards/${board.id}`}
          onClick={onNavigate}
          aria-current={active ? "page" : undefined}
          className={cn(
            "flex items-center gap-2 rounded-md py-1.5 pr-7 pl-2.5 text-[13px] transition-colors",
            active ? "bg-[#1D5C8A]/10 font-medium text-accent dark:bg-[#5FB4E0]/22" : "text-ink-muted hover:bg-subtle hover:text-ink",
          )}
        >
          <span className="h-3 w-px shrink-0 bg-current opacity-60" />
          <span className="min-w-0 flex-1 truncate" title={board.name}>
            {board.name}
          </span>
          {board.visibility === "RESTRICTED" && <Lock className="h-3 w-3 shrink-0 opacity-70" aria-label="Restricted" />}
        </Link>
        <button
          type="button"
          onClick={() => setPinnedRaw(JSON.stringify(toggleId(pinned, board.id)))}
          aria-label={isPinned ? `Unpin ${board.name}` : `Pin ${board.name}`}
          aria-pressed={isPinned}
          className={cn(
            "absolute top-1/2 right-1 -translate-y-1/2 rounded p-1 text-ink-muted hover:text-accent focus-visible:opacity-100",
            isPinned ? "opacity-100" : "opacity-100 md:opacity-0 md:group-hover/item:opacity-100",
          )}
        >
          <Star className={cn("h-3.5 w-3.5", isPinned && "fill-current text-accent")} />
        </button>
      </li>
    );
  };

  const heading = (text: string) => (
    <p className="px-2.5 pt-3 pb-1 font-[family-name:var(--font-plex-mono)] text-[10px] tracking-wider text-ink-muted uppercase">
      {text}
    </p>
  );

  return (
    <div className="mt-1">
      {pinnedBoards.length > 0 && (
        <>
          {heading("Pinned")}
          <ul className="space-y-0.5">{pinnedBoards.map((b) => item(b, true))}</ul>
        </>
      )}
      {heading(recentBoards.length > 0 ? "Recent" : "Boards")}
      <ul className="space-y-0.5">
        {(recentBoards.length > 0 ? recentBoards : boards.filter((b) => !pinned.includes(b.id)).slice(0, RECENT_LIMIT)).map(
          (b) => item(b, false),
        )}
      </ul>
      <Link
        href={`/w/${orgSlug}/boards`}
        onClick={onNavigate}
        className="mt-0.5 block rounded-md px-2.5 py-1.5 text-[12px] text-ink-muted hover:bg-subtle hover:text-ink"
      >
        All boards ({boards.length}) →
      </Link>
    </div>
  );
}

export function Sidebar({
  organizationId,
  organizationName,
  orgSlug,
  currentUser,
}: {
  organizationId: string;
  organizationName: string;
  orgSlug: string;
  currentUser: { id: string; email: string; fullName: string | null };
}) {
  const pathname = usePathname();
  const [mobileOpen, setMobileOpen] = useState(false);
  const [collapsedRaw, setCollapsedRaw] = usePref(prefKey(currentUser.id, "sidebar", "collapsed"));
  const collapsedPref = collapsedRaw === "1";
  const { data: assigned } = trpc.card.listAssignedToMe.useQuery({ organizationId }, { staleTime: 60_000 });
  const openAssigned = assigned?.filter((c) => !c.column.isDoneColumn).length ?? 0;

  const navItems = [
    { href: `/w/${orgSlug}`, label: "Dashboard", icon: LayoutDashboard, exact: true },
    { href: `/w/${orgSlug}/my-work`, label: "My Work", icon: UserCheck, exact: false, badge: openAssigned },
    { href: `/w/${orgSlug}/boards`, label: "Boards", icon: Kanban, exact: true },
    { href: `/w/${orgSlug}/members`, label: "Team", icon: Users, exact: false },
    { href: `/w/${orgSlug}/settings`, label: "Settings", icon: Settings, exact: false },
  ];

  const close = () => setMobileOpen(false);

  // `collapsed` only ever applies to the desktop rail; the mobile drawer is
  // always expanded.
  const content = (collapsed: boolean) => (
    <div
      className={cn(
        "flex h-full shrink-0 flex-col border-r border-line bg-surface transition-[width] duration-200",
        collapsed ? "w-16" : "w-60",
      )}
    >
      <div className={cn("flex items-center gap-1 py-3", collapsed ? "flex-col px-2" : "px-3")}>
        <WorkspaceSwitcher
          orgSlug={orgSlug}
          organizationName={organizationName}
          collapsed={collapsed}
          onNavigate={close}
        />
        <button
          onClick={close}
          className="rounded p-1 text-ink-muted hover:bg-subtle md:hidden"
          aria-label="Close menu"
        >
          <X className="h-5 w-5" />
        </button>
      </div>

      {!collapsed && (
        <div className="flex items-center gap-1.5 px-3 pb-2">
          <div className="min-w-0 flex-1">
            <SearchTrigger organizationId={organizationId} orgSlug={orgSlug} fullWidth />
          </div>
          <NotificationBell organizationId={organizationId} orgSlug={orgSlug} />
          <ThemeToggle className="rounded-md p-1.5 text-ink-muted hover:bg-subtle" />
        </div>
      )}

      <div className={cn("pb-2", collapsed ? "px-2" : "px-3")}>
        <QuickCreate orgSlug={orgSlug} organizationId={organizationId} collapsed={collapsed} onNavigate={close} />
      </div>

      <nav aria-label="Workspace" className={cn("thin-scrollbar flex-1 overflow-y-auto", collapsed ? "px-2" : "px-3")}>
        <div className="space-y-0.5">
          {navItems.map((item) => (
            <NavLink
              key={item.href}
              href={item.href}
              label={item.label}
              icon={item.icon}
              badge={item.badge}
              collapsed={collapsed}
              onNavigate={close}
              active={item.exact ? pathname === item.href : pathname.startsWith(item.href)}
            />
          ))}
        </div>
        {!collapsed && (
          <BoardShortcuts
            orgSlug={orgSlug}
            organizationId={organizationId}
            userId={currentUser.id}
            pathname={pathname}
            onNavigate={close}
          />
        )}
      </nav>

      {collapsed && (
        <div className="flex flex-col items-center gap-1 px-2 pb-2">
          <NotificationBell organizationId={organizationId} orgSlug={orgSlug} />
          <ThemeToggle className="rounded-md p-1.5 text-ink-muted hover:bg-subtle" />
        </div>
      )}

      <div className={cn("border-t border-line py-3", collapsed ? "px-2" : "px-3")}>
        <Link
          href={`/settings?from=${orgSlug}`}
          onClick={close}
          aria-label={collapsed ? `Profile settings (${currentUser.fullName ?? currentUser.email})` : undefined}
          className={cn(
            "group relative mb-2 flex items-center gap-2.5 rounded-md text-sm text-ink-muted hover:bg-subtle hover:text-ink",
            collapsed ? "justify-center p-1.5" : "px-2.5 py-2",
          )}
        >
          <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-accent text-[11px] font-medium text-white dark:text-[#0B1F2E]">
            {(currentUser.fullName ?? currentUser.email).charAt(0).toUpperCase()}
          </span>
          {!collapsed && (
            <>
              <span className="min-w-0 flex-1 truncate font-medium">{currentUser.fullName ?? currentUser.email}</span>
              <Settings className="h-3.5 w-3.5 shrink-0" />
            </>
          )}
          {collapsed && <RailTooltip label="Profile settings" />}
        </Link>
        {!collapsed && (
          <div className="px-1">
            <SignOutButton />
          </div>
        )}
        <button
          type="button"
          onClick={() => setCollapsedRaw(collapsed ? null : "1")}
          aria-label={collapsed ? "Expand sidebar" : "Collapse sidebar"}
          aria-expanded={!collapsed}
          className={cn(
            "group relative mt-1 hidden w-full items-center gap-2 rounded-md text-[12px] text-ink-muted hover:bg-subtle hover:text-ink md:flex",
            collapsed ? "justify-center p-2" : "px-2.5 py-1.5",
          )}
        >
          {collapsed ? <ChevronsRight className="h-4 w-4" /> : <ChevronsLeft className="h-4 w-4" />}
          {!collapsed && "Collapse"}
          {collapsed && <RailTooltip label="Expand sidebar" />}
        </button>
      </div>
    </div>
  );

  return (
    <>
      {/* Mobile top bar */}
      <div className="flex items-center justify-between border-b border-line bg-surface px-4 py-3 md:hidden">
        <button onClick={() => setMobileOpen(true)} className="rounded p-1 text-ink-muted" aria-label="Open menu">
          <Menu className="h-5 w-5" />
        </button>
        <span className="truncate text-sm font-medium text-ink">{organizationName}</span>
        <div className="flex items-center gap-1">
          <NotificationBell organizationId={organizationId} orgSlug={orgSlug} />
          <ThemeToggle className="rounded-md p-1.5 text-ink-muted" />
        </div>
      </div>

      {/* Desktop sidebar: sticky full-height rail */}
      <div className="sticky top-0 hidden h-dvh md:block">{content(collapsedPref)}</div>

      {/* Mobile drawer */}
      {mobileOpen && (
        <div className="fixed inset-0 z-50 flex md:hidden" role="dialog" aria-modal="true" aria-label="Navigation">
          <div className="absolute inset-0 bg-black/30" onClick={close} />
          <div className="relative">{content(false)}</div>
        </div>
      )}
    </>
  );
}
