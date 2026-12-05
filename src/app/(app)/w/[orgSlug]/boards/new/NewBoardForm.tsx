"use client";

import { useDeferredValue, useState } from "react";
import { useRouter } from "next/navigation";
import { LayoutTemplate, Code2, HardHat, ClipboardList, Sparkles, Plus, X, ArrowRight, BadgeCheck } from "lucide-react";
import type { inferRouterOutputs } from "@trpc/server";
import type { AppRouter } from "@/server/routers/_app";
import { trpc } from "@/trpc/client";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { cn } from "@/lib/utils";
import { CATEGORY_LABEL } from "@/lib/workflow";
import { useConfirm } from "@/components/ui/confirm-dialog";

type Template = inferRouterOutputs<AppRouter>["workflowTemplate"]["gallery"][number];

const ICONS: Record<string, typeof Code2> = {
  IT_DEV: Code2,
  CONSTRUCTION: HardHat,
  GENERAL_PM: ClipboardList,
};

const BLANK = "blank";

/// Roadmap 3.6: pick a template, see what it sets up, adjust the few
/// defaults that matter, create. Everything stays editable afterwards in
/// board settings.
export function NewBoardForm({
  organizationId,
  orgSlug,
  initialTemplates,
}: {
  organizationId: string;
  orgSlug: string;
  initialTemplates: Template[];
}) {
  const confirm = useConfirm();
  const router = useRouter();
  const utils = trpc.useUtils();
  const { data: templates } = trpc.workflowTemplate.gallery.useQuery({ organizationId }, { initialData: initialTemplates });

  const [name, setName] = useState("");
  const [selectedId, setSelectedId] = useState<string>(templates.find((t) => t.kind === "system")?.id ?? BLANK);
  const [includeWorkstreams, setIncludeWorkstreams] = useState(true);
  const [includeFields, setIncludeFields] = useState(true);
  const [includeLabels, setIncludeLabels] = useState(true);
  const [signOff, setSignOff] = useState<boolean | null>(null);
  const [prefix, setPrefix] = useState("");

  const selected = templates.find((t) => t.id === selectedId) ?? null;
  const closedColumns = selected?.columns.filter((c) => c.isDoneColumn) ?? [];
  const templateSignOff = closedColumns.some((c) => c.requiresApproval);
  const effectiveSignOff = signOff ?? templateSignOff;

  // The prefix the board will get unless someone types their own.
  const hint = useDeferredValue(selected?.prefix ?? name.trim());
  const { data: suggestion } = trpc.board.suggestPrefix.useQuery(
    { organizationId, hint },
    { enabled: hint.length > 0, staleTime: 30_000 },
  );

  function select(id: string) {
    setSelectedId(id);
    setSignOff(null);
    setIncludeWorkstreams(true);
    setIncludeFields(true);
    setIncludeLabels(true);
  }

  const createBoard = trpc.board.create.useMutation({
    onSuccess: (board) => {
      router.push(`/w/${orgSlug}/boards/${board.id}${board.defaultView === "list" ? "/list" : ""}`);
      router.refresh();
    },
  });
  const deleteTemplate = trpc.workflowTemplate.delete.useMutation({
    onSuccess: (_data, input) => {
      void utils.workflowTemplate.gallery.invalidate({ organizationId });
      if (input.templateId === selectedId) select(BLANK);
    },
  });

  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        createBoard.mutate({
          organizationId,
          name,
          templateKey: selected?.kind === "system" ? selected.key : undefined,
          templateId: selected?.kind === "workspace" ? selected.id : undefined,
          choices: selected
            ? {
                workstreams: includeWorkstreams,
                fields: includeFields,
                labels: includeLabels,
                ...(signOff !== null ? { signOff } : {}),
              }
            : undefined,
          keyPrefix: prefix.trim() ? prefix.trim().toUpperCase() : undefined,
        });
      }}
      className="space-y-6"
    >
      <div>
        <label htmlFor="board-name" className="mb-1 block text-sm font-medium text-ink-muted">
          Board name
        </label>
        <Input
          id="board-name"
          value={name}
          onChange={(e) => setName(e.target.value)}
          placeholder="Sprint Board"
          required
          minLength={2}
          maxLength={80}
          autoFocus
        />
      </div>

      <fieldset>
        <legend className="mb-2 block text-sm font-medium text-ink-muted">Template</legend>
        <div className="grid gap-3 sm:grid-cols-2">
          {templates.map((template) => {
            const Icon = (template.key && ICONS[template.key]) || Sparkles;
            return (
              <div key={template.id} className="group relative">
                <TemplateCard
                  selected={selectedId === template.id}
                  onSelect={() => select(template.id)}
                  icon={<Icon className="h-5 w-5 text-accent" />}
                  title={template.name}
                  subtitle={template.useCase ?? template.description ?? `${template.columns.length} columns`}
                />
                {template.kind === "workspace" && (
                  <button
                    type="button"
                    onClick={async () => {
                      if (
                        await confirm({
                          title: `Delete the "${template.name}" template?`,
                          description: "Boards already created from it aren't affected.",
                        })
                      ) {
                        deleteTemplate.mutate({ templateId: template.id });
                      }
                    }}
                    aria-label={`Delete ${template.name} template`}
                    className="absolute top-2 right-2 rounded p-1 text-ink-muted opacity-0 group-focus-within:opacity-100 group-hover:opacity-100 hover:bg-subtle hover:text-danger"
                  >
                    <X className="h-3.5 w-3.5" />
                  </button>
                )}
              </div>
            );
          })}
          <TemplateCard
            selected={selectedId === BLANK}
            onSelect={() => select(BLANK)}
            icon={<LayoutTemplate className="h-5 w-5 text-accent" />}
            title="Blank"
            subtitle="Nothing set up. Add your own columns, task types and fields."
          />
        </div>
      </fieldset>

      {selected ? (
        <section aria-label={`${selected.name} template details`} className="space-y-4 rounded-md border border-line p-4">
          {selected.description && <p className="text-sm text-ink">{selected.description}</p>}

          <Detail label="Workflow">
            <ol className="flex flex-wrap items-center gap-1.5">
              {selected.columns.map((c, i) => (
                <li key={c.name} className="flex items-center gap-1.5">
                  {i > 0 && <ArrowRight className="h-3 w-3 text-ink-muted" aria-hidden />}
                  <span
                    className="flex items-center gap-1 rounded border border-line bg-subtle px-1.5 py-0.5 text-xs text-ink"
                    title={c.category ? CATEGORY_LABEL[c.category] : undefined}
                  >
                    {c.name}
                    {c.isDoneColumn && c.requiresApproval && effectiveSignOff && (
                      <BadgeCheck className="h-3 w-3 text-violet" aria-label="needs sign-off" />
                    )}
                  </span>
                </li>
              ))}
            </ol>
          </Detail>

          <Detail label="Task types">
            <Chips items={selected.cardTypes.map((t) => ({ name: t.name, color: t.color }))} />
          </Detail>
          {selected.workstreams.length > 0 && (
            <Detail label="Workstreams">
              <Chips items={selected.workstreams} muted={!includeWorkstreams} />
            </Detail>
          )}
          {selected.fields.length > 0 && (
            <Detail label="Custom fields">
              <ul className={cn("space-y-0.5 text-xs", includeFields ? "text-ink" : "text-ink-muted line-through")}>
                {selected.fields.map((f) => (
                  <li key={f.name}>
                    {f.name}
                    <span className="text-ink-muted">
                      {" "}
                      · {f.cardTypes.length === selected.cardTypes.length ? "all task types" : f.cardTypes.join(", ")}
                    </span>
                  </li>
                ))}
              </ul>
            </Detail>
          )}

          <div className="space-y-2 border-t border-line pt-3">
            <p className="text-xs font-medium text-ink-muted">Options (you can change all of this later)</p>
            {selected.workstreams.length > 0 && (
              <Option checked={includeWorkstreams} onChange={setIncludeWorkstreams} label="Add these workstreams" />
            )}
            {selected.fields.length > 0 && (
              <Option checked={includeFields} onChange={setIncludeFields} label="Add these custom fields" />
            )}
            {selected.labels.length > 0 && (
              <Option
                checked={includeLabels}
                onChange={setIncludeLabels}
                label={`Add labels if missing: ${selected.labels.map((l) => l.name).join(", ")}`}
              />
            )}
            {closedColumns.length > 0 && (
              <Option
                checked={effectiveSignOff}
                onChange={(v) => setSignOff(v)}
                label={`Require sign-off before ${closedColumns.map((c) => c.name).join(" / ")}`}
              />
            )}
          </div>
        </section>
      ) : (
        <p className="rounded-md border border-dashed border-line p-4 text-sm text-ink-muted">
          A blank board starts empty. Add columns, task types, workstreams and fields in board settings.
        </p>
      )}

      <div>
        <label htmlFor="board-prefix" className="mb-1 block text-sm font-medium text-ink-muted">
          Task ID prefix
        </label>
        <div className="flex items-center gap-2">
          <Input
            id="board-prefix"
            value={prefix}
            onChange={(e) => setPrefix(e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, "").slice(0, 5))}
            placeholder={suggestion?.prefix ?? "Auto"}
            className="w-28 font-[family-name:var(--font-plex-mono)]"
            aria-describedby="board-prefix-help"
          />
          <span id="board-prefix-help" className="text-xs text-ink-muted">
            Tasks will be numbered {(prefix || suggestion?.prefix || "ABC").toUpperCase()}-001,{" "}
            {(prefix || suggestion?.prefix || "ABC").toUpperCase()}-002… Leave empty to use the suggestion.
          </span>
        </div>
      </div>

      {createBoard.error && <p className="text-sm text-danger">{createBoard.error.message}</p>}

      <Button
        type="submit"
        disabled={createBoard.isPending || name.trim().length < 2 || (prefix.length > 0 && prefix.length < 2)}
        className="flex items-center justify-center gap-1.5"
      >
        <Plus className="h-4 w-4" />
        {createBoard.isPending ? "Creating..." : "Create board"}
      </Button>
    </form>
  );
}

function TemplateCard({
  selected,
  onSelect,
  icon,
  title,
  subtitle,
}: {
  selected: boolean;
  onSelect: () => void;
  icon: React.ReactNode;
  title: string;
  subtitle: string;
}) {
  return (
    <button
      type="button"
      onClick={onSelect}
      aria-pressed={selected}
      className={cn(
        "h-full w-full rounded-md border p-3 text-left text-sm transition-colors",
        selected ? "border-accent bg-[#1D5C8A]/5 dark:bg-[#5FB4E0]/10" : "border-line hover:border-accent/50",
      )}
    >
      {icon}
      <div className="mt-2 font-medium text-ink">{title}</div>
      <div className="mt-1 text-xs text-ink-muted">{subtitle}</div>
    </button>
  );
}

function Detail({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div>
      <p className="mb-1 text-[11px] font-semibold tracking-wide text-ink-muted uppercase">{label}</p>
      {children}
    </div>
  );
}

function Chips({ items, muted }: { items: { name: string; color: string }[]; muted?: boolean }) {
  return (
    <ul className={cn("flex flex-wrap gap-1", muted && "opacity-50")}>
      {items.map((item) => (
        <li key={item.name} className="flex items-center gap-1 rounded border border-line px-1.5 py-0.5 text-xs text-ink">
          <span className="h-1.5 w-1.5 shrink-0 rounded-full" style={{ backgroundColor: item.color }} />
          {item.name}
        </li>
      ))}
    </ul>
  );
}

function Option({ checked, onChange, label }: { checked: boolean; onChange: (v: boolean) => void; label: string }) {
  return (
    <label className="flex items-start gap-2 text-sm text-ink">
      <Checkbox checked={checked} onChange={(e) => onChange(e.target.checked)} className="mt-0.5" />
      {label}
    </label>
  );
}
