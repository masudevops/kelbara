"use client";

import { useState } from "react";
import { Lock, Users, X } from "lucide-react";
import { trpc } from "@/trpc/client";
import { Select } from "@/components/ui/select";
import { useConfirm } from "@/components/ui/confirm-dialog";
import { useToast } from "@/components/ui/toast";
import { AssigneePicker } from "@/components/card-detail/AssigneePicker";
import type { MemberOption } from "./types";

type Role = "VIEWER" | "EDITOR" | "MANAGER";
const ROLE_HELP: Record<Role, string> = {
  VIEWER: "Can see the board and its tasks. Can't change anything.",
  EDITOR: "Can create and edit tasks, comment, and move cards.",
  MANAGER: "Editor, plus columns, card types, automations and who has access.",
};

/// Board settings → Access (roadmap S3/M8). Everyone who can see the board
/// sees who has access; only board managers and workspace admins change it.
export function BoardAccessManager({ boardId, members }: { boardId: string; members: MemberOption[] }) {
  const confirm = useConfirm();
  const toast = useToast();
  const utils = trpc.useUtils();
  const { data } = trpc.boardAccess.get.useQuery({ boardId });
  const [role, setRole] = useState<Role>("EDITOR");
  const refresh = () => {
    utils.boardAccess.get.invalidate({ boardId });
    utils.board.byId.invalidate({ boardId });
  };
  const onError = (err: { message: string }) => toast(err.message, "error");
  const setVisibility = trpc.boardAccess.setVisibility.useMutation({ onSuccess: refresh, onError });
  const setMember = trpc.boardAccess.setMember.useMutation({ onSuccess: refresh, onError });
  const removeMember = trpc.boardAccess.removeMember.useMutation({ onSuccess: refresh, onError });

  if (!data) return null;
  const restricted = data.visibility === "RESTRICTED";
  const adminIds = new Set(data.admins.map((a) => a.userId));
  const memberIds = new Set(data.members.map((m) => m.userId));
  const addable = members.filter((m) => !adminIds.has(m.userId) && !memberIds.has(m.userId));
  const name = (u: { email: string; fullName: string | null }) => u.fullName ?? u.email;

  return (
    <section>
      <h2 className="mb-1 flex items-center gap-1.5 text-sm font-semibold text-ink">
        {restricted ? <Lock className="h-4 w-4" /> : <Users className="h-4 w-4" />}
        Access
      </h2>
      <p className="mb-3 text-sm text-ink-muted">
        {restricted
          ? "Restricted: only the people below and workspace admins can see this board."
          : "Workspace: every member of this workspace can see and edit this board."}
      </p>

      {data.canManage && (
        <div className="mb-4 flex flex-wrap gap-2">
          {(["WORKSPACE", "RESTRICTED"] as const).map((v) => (
            <button
              key={v}
              type="button"
              aria-pressed={data.visibility === v}
              disabled={setVisibility.isPending || data.visibility === v}
              onClick={async () => {
                const toRestricted = v === "RESTRICTED";
                if (
                  await confirm({
                    title: toRestricted ? "Restrict this board?" : "Open this board to the workspace?",
                    description: toRestricted
                      ? "Only the people listed under Access (and workspace admins) will see it. Everyone else loses access immediately, including to its tasks, comments and files."
                      : "Every member of this workspace will be able to see and edit this board.",
                    confirmLabel: toRestricted ? "Restrict" : "Open to workspace",
                    tone: toRestricted ? "danger" : "default",
                  })
                ) {
                  setVisibility.mutate({ boardId, visibility: v });
                }
              }}
              className={
                data.visibility === v
                  ? "rounded-md border border-accent bg-[#1D5C8A]/10 px-3 py-1.5 text-sm font-medium text-accent dark:bg-[#5FB4E0]/22"
                  : "rounded-md border border-line px-3 py-1.5 text-sm text-ink-muted hover:border-accent/50 hover:text-ink"
              }
            >
              {v === "WORKSPACE" ? "Workspace" : "Restricted"}
            </button>
          ))}
        </div>
      )}

      <ul className="divide-y divide-line rounded-md border border-line">
        {data.admins.map((a) => (
          <li key={a.userId} className="flex items-center justify-between gap-3 px-3 py-2 text-sm">
            <span className="truncate text-ink">{name(a.user)}</span>
            <span className="shrink-0 text-xs text-ink-muted">Workspace admin · manages every board</span>
          </li>
        ))}
        {data.members.map((m) => (
          <li key={m.userId} className="flex items-center justify-between gap-3 px-3 py-2 text-sm">
            <span className="truncate text-ink">{name(m.user)}</span>
            {data.canManage ? (
              <span className="flex shrink-0 items-center gap-1">
                <Select
                  aria-label={`Role for ${name(m.user)}`}
                  value={m.role}
                  onChange={(e) => setMember.mutate({ boardId, userId: m.userId, role: e.target.value as Role })}
                  className="w-auto"
                >
                  <option value="VIEWER">Viewer</option>
                  <option value="EDITOR">Editor</option>
                  <option value="MANAGER">Manager</option>
                </Select>
                <button
                  type="button"
                  aria-label={`Remove ${name(m.user)} from this board`}
                  onClick={async () => {
                    if (await confirm({ title: `Remove ${name(m.user)}?`, confirmLabel: "Remove" })) {
                      removeMember.mutate({ boardId, userId: m.userId });
                    }
                  }}
                  className="rounded p-1.5 text-ink-muted hover:bg-subtle hover:text-danger"
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              </span>
            ) : (
              <span className="shrink-0 text-xs text-ink-muted">{m.role.charAt(0) + m.role.slice(1).toLowerCase()}</span>
            )}
          </li>
        ))}
        {data.members.length === 0 && (
          <li className="px-3 py-2 text-sm text-ink-muted">
            {restricted ? "No one else has access yet." : "No board-specific roles. Everyone in the workspace has access."}
          </li>
        )}
      </ul>

      {data.canManage && addable.length > 0 && (
        <div className="mt-3 space-y-2">
          <div className="flex flex-wrap items-center gap-2">
            <label className="text-sm text-ink-muted" htmlFor="board-access-role">
              Add as
            </label>
            <Select id="board-access-role" value={role} onChange={(e) => setRole(e.target.value as Role)} className="w-auto">
              <option value="VIEWER">Viewer</option>
              <option value="EDITOR">Editor</option>
              <option value="MANAGER">Manager</option>
            </Select>
            <span className="text-xs text-ink-muted">{ROLE_HELP[role]}</span>
          </div>
          <AssigneePicker
            members={addable}
            contacts={[]}
            value={[]}
            placeholder="Search workspace members…"
            onChange={(next) => {
              const added = next[next.length - 1]?.userId;
              if (added) setMember.mutate({ boardId, userId: added, role });
            }}
          />
          {!restricted && (
            <p className="text-xs text-ink-muted">
              On a workspace board everyone can already edit; roles here only matter once you restrict it (Manager
              applies now).
            </p>
          )}
        </div>
      )}
    </section>
  );
}
