"use client";

import { createContext, useCallback, useContext, useRef, useState, type ReactNode } from "react";
import { AlertTriangle } from "lucide-react";
import { Button } from "./button";

type ConfirmOptions = {
  title: string;
  description?: string;
  confirmLabel?: string;
  /// "danger" (default) for deletes/removals.
  tone?: "danger" | "default";
};

type Pending = ConfirmOptions & { resolve: (ok: boolean) => void };

const ConfirmContext = createContext<((options: ConfirmOptions) => Promise<boolean>) | null>(null);

/// Styled replacement for window.confirm() (Epic 18):
/// `if (await confirm({ title: "Delete this card?" })) …`.
/// Focus starts on Cancel (safe default for destructive actions); Escape
/// or a backdrop click cancels; the Escape keypress doesn't bubble, so a
/// dialog opened from the card panel doesn't also close the panel.
export function ConfirmProvider({ children }: { children: ReactNode }) {
  const [pending, setPending] = useState<Pending | null>(null);
  const returnFocus = useRef<HTMLElement | null>(null);

  const confirm = useCallback(
    (options: ConfirmOptions) =>
      new Promise<boolean>((resolve) => {
        returnFocus.current = document.activeElement as HTMLElement | null;
        setPending({ ...options, resolve });
      }),
    [],
  );

  function close(ok: boolean) {
    pending?.resolve(ok);
    setPending(null);
    returnFocus.current?.focus();
  }

  return (
    <ConfirmContext.Provider value={confirm}>
      {children}
      {pending && (
        <div
          className="fixed inset-0 z-[70] flex items-center justify-center bg-black/40 p-4 motion-safe:animate-fade-in"
          onClick={() => close(false)}
        >
          <div
            role="alertdialog"
            aria-modal="true"
            aria-labelledby="confirm-dialog-title"
            aria-describedby={pending.description ? "confirm-dialog-description" : undefined}
            className="w-full max-w-sm rounded-xl border border-line bg-surface p-5 shadow-2xl motion-safe:animate-fade-up"
            onClick={(e) => e.stopPropagation()}
            onKeyDown={(e) => {
              if (e.key === "Escape") {
                e.stopPropagation();
                close(false);
              }
            }}
          >
            <div className="flex items-start gap-3">
              {(pending.tone ?? "danger") === "danger" && (
                <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-danger/10">
                  <AlertTriangle className="h-4 w-4 text-danger" />
                </span>
              )}
              <div className="min-w-0">
                <h2 id="confirm-dialog-title" className="text-base font-semibold text-ink">
                  {pending.title}
                </h2>
                {pending.description && (
                  <p id="confirm-dialog-description" className="mt-1 text-sm text-ink-muted">
                    {pending.description}
                  </p>
                )}
              </div>
            </div>
            <div className="mt-5 flex justify-end gap-2">
              <Button variant="secondary" autoFocus onClick={() => close(false)}>
                Cancel
              </Button>
              <Button variant={(pending.tone ?? "danger") === "danger" ? "danger" : "primary"} onClick={() => close(true)}>
                {pending.confirmLabel ?? "Delete"}
              </Button>
            </div>
          </div>
        </div>
      )}
    </ConfirmContext.Provider>
  );
}

export function useConfirm() {
  const confirm = useContext(ConfirmContext);
  if (!confirm) throw new Error("useConfirm must be used inside <ConfirmProvider>");
  return confirm;
}
