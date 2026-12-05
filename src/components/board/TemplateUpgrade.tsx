"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { LayoutTemplate } from "lucide-react";
import { trpc } from "@/trpc/client";
import { Button } from "@/components/ui/button";
import { CATEGORY_LABEL } from "@/lib/workflow";
import { useToast } from "@/components/ui/toast";

/// Roadmap 3.7: the system template this board came from, and an explicit,
/// additive upgrade to its current version. Nothing changes until someone
/// reviews the list and applies it; existing setup is never renamed,
/// removed or changed.
export function TemplateUpgrade({ boardId }: { boardId: string }) {
  const router = useRouter();
  const toast = useToast();
  const utils = trpc.useUtils();
  const { data: preview } = trpc.workflowTemplate.upgradePreview.useQuery({ boardId });
  const [open, setOpen] = useState(false);
  const apply = trpc.workflowTemplate.upgradeApply.useMutation({
    onSuccess: (result) => {
      setOpen(false);
      toast(`Updated to ${result.label} v${result.latestVersion}.`, "success");
      void utils.workflowTemplate.upgradePreview.invalidate({ boardId });
      void utils.workstream.list.invalidate({ boardId });
      void utils.cardType.list.invalidate({ boardId });
      router.refresh();
    },
    onError: (err) => toast(err.message, "error"),
  });

  if (!preview) return null;
  const { plan } = preview;
  const additions = [
    plan.cardTypes.length && `${plan.cardTypes.length} task type${plan.cardTypes.length === 1 ? "" : "s"}`,
    plan.workstreams.length && `${plan.workstreams.length} workstream${plan.workstreams.length === 1 ? "" : "s"}`,
    plan.fields.length && `${plan.fields.length} custom field${plan.fields.length === 1 ? "" : "s"}`,
    plan.labels.length && `${plan.labels.length} label${plan.labels.length === 1 ? "" : "s"}`,
    plan.categories.length && `${plan.categories.length} column categor${plan.categories.length === 1 ? "y" : "ies"}`,
  ].filter(Boolean) as string[];
  const upToDate = additions.length === 0;

  return (
    <div className="mb-10">
      <h2 className="mb-1 flex items-center gap-1.5 text-sm font-semibold text-ink">
        <LayoutTemplate className="h-4 w-4 text-ink-muted" />
        Template
      </h2>
      <p className="mb-3 text-sm text-ink-muted">
        Created from <span className="font-medium text-ink">{preview.label}</span> (version {preview.boardVersion}).{" "}
        {upToDate
          ? "It has everything the current version includes."
          : `Version ${preview.latestVersion} can add ${additions.join(", ")}. Nothing on this board is changed or removed.`}
      </p>

      {!upToDate && !open && (
        <Button type="button" variant="secondary" onClick={() => setOpen(true)}>
          Review update
        </Button>
      )}

      {!upToDate && open && (
        <div className="space-y-3 rounded-md border border-line p-4 text-sm" aria-label="Template update preview">
          <PreviewList title="Task types to add" items={plan.cardTypes.map((t) => t.name)} />
          <PreviewList title="Workstreams to add" items={plan.workstreams.map((w) => w.name)} />
          <PreviewList title="Custom fields to add" items={plan.fields.map((f) => `${f.field.name} (${f.cardType})`)} />
          <PreviewList title="Workspace labels to add" items={plan.labels.map((l) => l.name)} />
          <PreviewList
            title="Column categories to set (currently unset)"
            items={plan.categories.map((c) => `${c.column} → ${CATEGORY_LABEL[c.category]}`)}
          />
          {plan.workflowDifferences.length > 0 && (
            <p className="text-xs text-ink-muted">
              The current template also has {plan.workflowDifferences.join(", ")} column
              {plan.workflowDifferences.length === 1 ? "" : "s"}. Your workflow stays as it is; add columns yourself if you
              want them.
            </p>
          )}
          <div className="flex gap-2">
            <Button type="button" onClick={() => apply.mutate({ boardId })} disabled={apply.isPending}>
              {apply.isPending ? "Updating…" : "Apply update"}
            </Button>
            <Button type="button" variant="secondary" onClick={() => setOpen(false)}>
              Cancel
            </Button>
          </div>
        </div>
      )}
    </div>
  );
}

function PreviewList({ title, items }: { title: string; items: string[] }) {
  if (items.length === 0) return null;
  return (
    <div>
      <p className="mb-1 text-[11px] font-semibold tracking-wide text-ink-muted uppercase">{title}</p>
      <ul className="flex flex-wrap gap-1">
        {items.map((item) => (
          <li key={item} className="rounded border border-line px-1.5 py-0.5 text-xs text-ink">
            {item}
          </li>
        ))}
      </ul>
    </div>
  );
}
