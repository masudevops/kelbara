"use client";

import { useCallback, useSyncExternalStore } from "react";

/// Per-viewer UI preferences in localStorage (column collapse, density,
/// later sidebar state). Keys always include the signed-in user's id, plus
/// the workspace or board they belong to, so two people sharing a browser,
/// or one person in two workspaces, don't inherit each other's settings.
///
/// Best effort by design: storage can be unavailable (private mode,
/// blocked site data), and then preferences silently fall back to defaults.

const listeners = new Set<() => void>();

export function prefKey(userId: string, ...scope: string[]): string {
  return ["kelbara", "v1", userId, ...scope].join(":");
}

function subscribe(callback: () => void) {
  listeners.add(callback);
  // Another tab changed a preference.
  const onStorage = (e: StorageEvent) => {
    if (e.key?.startsWith("kelbara:")) callback();
  };
  window.addEventListener("storage", onStorage);
  return () => {
    listeners.delete(callback);
    window.removeEventListener("storage", onStorage);
  };
}

function read(key: string | null): string | null {
  if (!key) return null;
  try {
    return window.localStorage.getItem(key);
  } catch {
    return null;
  }
}

function write(key: string | null, value: string | null) {
  if (!key) return;
  try {
    if (value === null) window.localStorage.removeItem(key);
    else window.localStorage.setItem(key, value);
  } catch {
    // Storage unavailable: the preference just won't stick.
  }
  for (const listener of listeners) listener();
}

/// A raw string preference. `key` is null until the user is known; reads
/// then return null and writes are ignored.
export function usePref(key: string | null): [string | null, (value: string | null) => void] {
  const value = useSyncExternalStore(
    subscribe,
    () => read(key),
    () => null,
  );
  const set = useCallback((next: string | null) => write(key, next), [key]);
  return [value, set];
}

/// Parses a stored JSON array of ids, tolerating anything malformed.
export function parseIdList(raw: string | null): string[] {
  if (!raw) return [];
  try {
    const parsed: unknown = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed.filter((v): v is string => typeof v === "string") : [];
  } catch {
    return [];
  }
}

export function toggleId(list: string[], id: string): string[] {
  return list.includes(id) ? list.filter((v) => v !== id) : [...list, id];
}
