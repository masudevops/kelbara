"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { Check, ChevronsUpDown, Plus } from "lucide-react";
import { trpc } from "@/trpc/client";
import { cn } from "@/lib/utils";

/// Workspace name + switcher. Collapsed: just the initial, still a button.
export function WorkspaceSwitcher({
  orgSlug,
  organizationName,
  collapsed,
  onNavigate,
}: {
  orgSlug: string;
  organizationName: string;
  collapsed: boolean;
  onNavigate?: () => void;
}) {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  const { data: orgs } = trpc.organization.listMine.useQuery(undefined, { staleTime: 5 * 60_000 });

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
    <div ref={ref} className="relative min-w-0 flex-1">
      <button
        type="button"
        aria-haspopup="menu"
        aria-expanded={open}
        aria-label={`Workspace: ${organizationName}. Switch workspace`}
        onClick={() => setOpen((v) => !v)}
        className={cn(
          "group flex w-full min-w-0 items-center gap-2 rounded-md text-left hover:bg-subtle",
          collapsed ? "justify-center p-1.5" : "px-1.5 py-1",
        )}
      >
        {collapsed ? (
          <span className="flex h-7 w-7 items-center justify-center rounded-md bg-accent text-xs font-semibold text-white dark:text-[#0B1F2E]">
            {organizationName.charAt(0).toUpperCase()}
          </span>
        ) : (
          <>
            <span className="min-w-0 flex-1">
              <span className="block font-[family-name:var(--font-plex-mono)] text-xs font-semibold tracking-[0.15em] text-accent uppercase">
                Kelbara
              </span>
              <span className="block truncate text-sm font-medium text-ink" title={organizationName}>
                {organizationName}
              </span>
            </span>
            <ChevronsUpDown className="h-3.5 w-3.5 shrink-0 text-ink-muted" />
          </>
        )}
      </button>
      {open && (
        <div
          role="menu"
          className="absolute top-full left-0 z-50 mt-1 w-60 rounded-md border border-line bg-surface p-1 shadow-lg motion-safe:animate-fade-in"
        >
          <p className="px-2.5 pt-1.5 pb-1 font-[family-name:var(--font-plex-mono)] text-[10px] tracking-wider text-ink-muted uppercase">
            Workspaces
          </p>
          {(orgs ?? []).map((org) => (
            <Link
              key={org.id}
              role="menuitem"
              href={`/w/${org.slug}`}
              onClick={() => {
                setOpen(false);
                onNavigate?.();
              }}
              aria-current={org.slug === orgSlug ? "true" : undefined}
              className="flex items-center gap-2 rounded px-2.5 py-1.5 text-sm text-ink hover:bg-subtle"
            >
              <span className="flex h-5 w-5 shrink-0 items-center justify-center rounded bg-subtle text-[11px] font-semibold text-ink-muted">
                {org.name.charAt(0).toUpperCase()}
              </span>
              <span className="min-w-0 flex-1 truncate">{org.name}</span>
              {org.slug === orgSlug && <Check className="h-3.5 w-3.5 text-accent" aria-label="current" />}
            </Link>
          ))}
          <div className="my-1 border-t border-line" />
          <Link
            role="menuitem"
            href="/onboarding?new=1"
            onClick={() => setOpen(false)}
            className="flex items-center gap-2 rounded px-2.5 py-1.5 text-sm text-ink-muted hover:bg-subtle hover:text-ink"
          >
            <Plus className="h-3.5 w-3.5" />
            New workspace
          </Link>
        </div>
      )}
    </div>
  );
}
