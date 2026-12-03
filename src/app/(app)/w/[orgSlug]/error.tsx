"use client";

import { useEffect } from "react";
import { Button } from "@/components/ui/button";
import { ErrorState } from "@/components/ui/error-state";

/// Catches errors from any workspace page while keeping the sidebar
/// (rendered by this segment's layout) usable.
export default function WorkspaceError({ error, retry }: { error: unknown; retry: () => void }) {
  useEffect(() => {
    console.error(error);
  }, [error]);

  const digest = error instanceof Error && "digest" in error ? String(error.digest) : null;

  return (
    <ErrorState
      code="Error"
      title="Something went wrong"
      description={
        <>
          This page failed to load. Try again, or pick another page from the sidebar.
          {digest && <span className="mt-2 block font-mono text-xs">Ref: {digest}</span>}
        </>
      }
      actions={<Button onClick={() => retry()}>Try again</Button>}
    />
  );
}
