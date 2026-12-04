import type { ReactNode } from "react";
import { Panel } from "./panel";

/// Centered message panel shared by the error/not-found boundaries.
export function ErrorState({
  code,
  title,
  description,
  actions,
}: {
  code: string;
  title: string;
  description: ReactNode;
  actions?: ReactNode;
}) {
  return (
    <div className="flex flex-1 items-center justify-center px-6 py-16">
      <Panel className="w-full max-w-md p-6">
        <p className="font-mono text-xs font-semibold tracking-wider text-accent uppercase">
          {code}
        </p>
        <h1 className="mt-2 text-lg font-semibold text-ink">{title}</h1>
        <p className="mt-1.5 text-sm text-ink-muted">{description}</p>
        {actions && <div className="mt-5 flex flex-wrap items-center gap-2">{actions}</div>}
      </Panel>
    </div>
  );
}
