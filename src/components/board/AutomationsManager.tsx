"use client";

import { useState } from "react";
import { Zap, Trash2, Plus } from "lucide-react";
import type { inferRouterOutputs } from "@trpc/server";
import type { AppRouter } from "@/server/routers/_app";
import { trpc } from "@/trpc/client";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { Select } from "@/components/ui/select";
import { Checkbox } from "@/components/ui/checkbox";
import {
  ACTION_LABELS,
  TRIGGERS,
  TRIGGER_LABELS,
  allowedActions,
  describeAutomation,
  validateAutomationShape,
  type Action,
  type Trigger,
} from "@/lib/automation-rules";
import type { LabelOption, MemberOption } from "./types";

type Automation = inferRouterOutputs<AppRouter>["automation"]["list"][number];
type ColumnOption = { id: string; name: string };

export function AutomationsManager({
  organizationId,
  boardId,
  isAdmin,
  initialAutomations,
  columns,
  labels,
  members,
}: {
  organizationId: string;
  boardId: string;
  isAdmin: boolean;
  initialAutomations: Automation[];
  columns: ColumnOption[];
  labels: LabelOption[];
  members: MemberOption[];
}) {
  const utils = trpc.useUtils();
  const { data: automations } = trpc.automation.list.useQuery(
    { boardId },
    { initialData: initialAutomations },
  );

  function refresh() {
    utils.automation.list.invalidate({ boardId });
  }

  const createAutomation = trpc.automation.create.useMutation({
    onSuccess: () => {
      setName("");
      refresh();
    },
  });
  const updateAutomation = trpc.automation.update.useMutation({ onSuccess: refresh });
  const deleteAutomation = trpc.automation.delete.useMutation({ onSuccess: refresh });

  const [name, setName] = useState("");
  const [trigger, setTrigger] = useState<Trigger>("COLUMN_ENTERED");
  const [triggerColumnId, setTriggerColumnId] = useState(columns[0]?.id ?? "");
  const [action, setAction] = useState<Action>("NOTIFY_ASSIGNEE");
  const [actionColumnId, setActionColumnId] = useState(columns[columns.length - 1]?.id ?? "");
  const [actionLabelId, setActionLabelId] = useState(labels[0]?.id ?? "");
  const [actionUserId, setActionUserId] = useState(members[0]?.userId ?? "");

  const draft = { trigger, triggerColumnId, action, actionColumnId, actionLabelId, actionUserId };
  const draftError = validateAutomationShape(draft);

  function changeTrigger(next: Trigger) {
    setTrigger(next);
    // Keep the chosen action only if the new trigger supports it.
    const actions = allowedActions(next);
    if (!actions.includes(action)) setAction(actions[0]);
  }

  return (
    <div>
      <h2 className="mb-1 flex items-center gap-1.5 text-sm font-semibold text-[#14242E] dark:text-[#E7EEF0]">
        <Zap className="h-4 w-4" />
        Automations
      </h2>
      <p className="mb-3 text-sm text-[#55707D] dark:text-[#8FA8B3]">
        One trigger, one action. An automation&apos;s own changes never set off other automations. Overdue
        automations run once a day.
      </p>

      {automations && automations.length > 0 && (
        <div className="divide-y divide-[#D3DBD8] rounded-md border border-[#D3DBD8] dark:divide-[#23414F] dark:border-[#23414F]">
          {automations.map((a) => (
            <div key={a.id} className="flex items-center gap-3 px-4 py-3">
              <div className="min-w-0 flex-1">
                <p className="truncate text-sm font-medium text-[#14242E] dark:text-[#E7EEF0]">{a.name}</p>
                <p className="text-xs text-[#55707D] dark:text-[#8FA8B3]">{describeAutomation(a)}</p>
              </div>
              {isAdmin && (
                <>
                  <label className="flex items-center gap-1.5 text-xs text-[#55707D] dark:text-[#8FA8B3]">
                    <Checkbox
                      checked={a.enabled}
                      onChange={(e) => updateAutomation.mutate({ automationId: a.id, enabled: e.target.checked })}
                    />
                    Enabled
                  </label>
                  <button
                    type="button"
                    onClick={() => {
                      if (confirm(`Delete automation "${a.name}"?`)) {
                        deleteAutomation.mutate({ automationId: a.id });
                      }
                    }}
                    aria-label="Delete automation"
                    className="text-[#55707D] hover:text-[#C1440E] dark:text-[#8FA8B3] dark:hover:text-[#E8703A]"
                  >
                    <Trash2 className="h-4 w-4" />
                  </button>
                </>
              )}
            </div>
          ))}
        </div>
      )}
      {(!automations || automations.length === 0) && !isAdmin && (
        <p className="text-sm text-[#55707D] dark:text-[#8FA8B3]">No automations set up yet.</p>
      )}

      {isAdmin && columns.length > 0 && (
        <form
          className="mt-3 space-y-2 rounded-md border border-dashed border-[#D3DBD8] p-3 dark:border-[#23414F]"
          onSubmit={(e) => {
            e.preventDefault();
            if (!name.trim() || draftError) return;
            createAutomation.mutate({ organizationId, boardId, name: name.trim(), ...draft });
          }}
        >
          <Input
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder="Automation name"
            aria-label="Automation name"
            className="max-w-xs"
          />

          <div className="flex flex-wrap items-center gap-2">
            <Select
              value={trigger}
              onChange={(e) => changeTrigger(e.target.value as Trigger)}
              className="w-auto"
              aria-label="Trigger"
            >
              {TRIGGERS.map((t) => (
                <option key={t} value={t}>
                  {TRIGGER_LABELS[t]}
                </option>
              ))}
            </Select>
            {trigger === "COLUMN_ENTERED" && (
              <Select
                value={triggerColumnId}
                onChange={(e) => setTriggerColumnId(e.target.value)}
                className="w-auto"
                aria-label="Trigger column"
              >
                {columns.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name}
                  </option>
                ))}
              </Select>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <span className="text-sm text-[#55707D] dark:text-[#8FA8B3]">then</span>
            <Select
              value={action}
              onChange={(e) => setAction(e.target.value as Action)}
              className="w-auto"
              aria-label="Action"
            >
              {allowedActions(trigger).map((a) => (
                <option key={a} value={a}>
                  {ACTION_LABELS[a]}
                </option>
              ))}
            </Select>
            {action === "MOVE_TO_COLUMN" && (
              <Select
                value={actionColumnId}
                onChange={(e) => setActionColumnId(e.target.value)}
                className="w-auto"
                aria-label="Destination column"
              >
                {columns.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name}
                  </option>
                ))}
              </Select>
            )}
            {action === "ADD_LABEL" && (
              <Select
                value={actionLabelId}
                onChange={(e) => setActionLabelId(e.target.value)}
                className="w-auto"
                aria-label="Label"
              >
                {labels.length === 0 && <option value="">No labels yet</option>}
                {labels.map((l) => (
                  <option key={l.id} value={l.id}>
                    {l.name}
                  </option>
                ))}
              </Select>
            )}
            {action === "ASSIGN_USER" && (
              <Select
                value={actionUserId}
                onChange={(e) => setActionUserId(e.target.value)}
                className="w-auto"
                aria-label="Assignee"
              >
                {members.map((m) => (
                  <option key={m.userId} value={m.userId}>
                    {m.fullName ?? m.email}
                  </option>
                ))}
              </Select>
            )}
            <Button type="submit" disabled={createAutomation.isPending || !name.trim() || !!draftError}>
              <Plus className="h-4 w-4" />
              Add
            </Button>
          </div>
          {name.trim() && draftError && (
            <p className="text-xs text-[#55707D] dark:text-[#8FA8B3]">{draftError}</p>
          )}
        </form>
      )}
      {createAutomation.error && (
        <p className="mt-2 text-sm text-[#C1440E] dark:text-[#E8703A]">{createAutomation.error.message}</p>
      )}
    </div>
  );
}
