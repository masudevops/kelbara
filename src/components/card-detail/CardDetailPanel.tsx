"use client";

import { useEffect, useState } from "react";
import { X, Tag, Flag, User, Calendar, MapPin, Ban, ListChecks, MessageSquare, Archive, ArchiveRestore, Layers, ChevronDown, CornerLeftUp, Copy, CheckCircle2, Circle, Paperclip, History, BadgeCheck, UserCheck, Waypoints } from "lucide-react";
import ReactMarkdown from "react-markdown";
import remarkGfm from "remark-gfm";
import type { Components } from "react-markdown";
import type { inferRouterOutputs } from "@trpc/server";
import type { AppRouter } from "@/server/routers/_app";
import { trpc } from "@/trpc/client";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Select } from "@/components/ui/select";
import { Checkbox } from "@/components/ui/checkbox";
import { Skeleton } from "@/components/ui/skeleton";
import { Label } from "@/components/ui/field";
import { PRIORITY_META } from "@/components/board/types";
import type { CardTypeOption, MemberOption, LabelOption, ContactOption } from "@/components/board/types";
import { describeAuditLog } from "@/lib/auditLog";
import { timeAgo } from "@/lib/time";
import {
  applyBlockedPatch,
  applyCardPatch,
  isTempId,
  removeById,
  setChecklistItemDone,
  tempId,
} from "@/lib/optimistic";
import { AttachmentsSection } from "./AttachmentsSection";
import { AssigneePicker } from "./AssigneePicker";
import { DependenciesSection } from "./DependenciesSection";
import { LabelPicker } from "./LabelPicker";
import { parseIdList, prefKey, toggleId, usePref } from "@/lib/prefs";
import { CustomFieldsSection } from "./CustomFieldsSection";
import { MentionInput } from "./MentionInput";
import { decodeMentions, encodeMentions, splitMentions, type MentionTarget } from "@/lib/mentions";
import { useConfirm } from "@/components/ui/confirm-dialog";
import { useToast } from "@/components/ui/toast";

const PRIORITIES = ["LOW", "MEDIUM", "HIGH", "URGENT"] as const;

type RouterOutputs = inferRouterOutputs<AppRouter>;
type CardData = RouterOutputs["card"]["byId"];
type CommentRow = RouterOutputs["comment"]["list"][number];

// card.dueDate is a real Date instance (superjson-hydrated), not a string
// — Date.toString() gives a human-readable format like "Wed Aug 12 2026
// ...", not ISO, so slicing that never produced a valid "YYYY-MM-DD" for
// <input type="date"> to display. The browser silently rejects an
// invalid value and shows the field blank, which is what made it look
// like picking a date "didn't work": the write succeeded, the redisplay
// just never showed it.
function formatDateInput(date: Date | null): string {
  if (!date) return "";
  return date.toISOString().slice(0, 10);
}

function memberLabel(m: { fullName: string | null; email: string }): string {
  return m.fullName ?? m.email;
}

const markdownComponents: Components = {
  h1: (props) => <h1 className="mt-1 mb-1 text-base font-semibold text-ink" {...props} />,
  h2: (props) => <h2 className="mt-1 mb-1 text-sm font-semibold text-ink" {...props} />,
  h3: (props) => <h3 className="mt-1 mb-1 text-sm font-semibold text-ink" {...props} />,
  p: (props) => <p className="mb-2 text-sm text-ink last:mb-0" {...props} />,
  ul: (props) => <ul className="mb-2 ml-4 list-disc text-sm text-ink" {...props} />,
  ol: (props) => <ol className="mb-2 ml-4 list-decimal text-sm text-ink" {...props} />,
  li: (props) => <li className="mb-0.5" {...props} />,
  a: (props) => (
    <a className="text-accent underline" target="_blank" rel="noreferrer" {...props} />
  ),
  code: (props) => (
    <code className="rounded bg-subtle px-1 py-0.5 text-xs" {...props} />
  ),
  pre: (props) => (
    <pre className="mb-2 overflow-x-auto rounded-md bg-subtle p-2 text-xs" {...props} />
  ),
  strong: (props) => <strong className="font-semibold" {...props} />,
  blockquote: (props) => (
    <blockquote
      className="border-l-2 border-line pl-2 text-ink-muted"
      {...props}
    />
  ),
};

/// Small uppercase mono divider label — the same "section eyebrow"
/// convention used throughout the rest of the product (column headers,
/// card-type tags) — used here to separate the panel's three tiers
/// (primary content / metadata / collaboration) without adding boxes.
function SectionLabel({ children }: { children: React.ReactNode }) {
  return (
    <p className="font-[family-name:var(--font-plex-mono)] text-[11px] font-medium tracking-[0.1em] text-ink-muted uppercase">
      {children}
    </p>
  );
}

/// Header of a collapsible secondary section. The section element carries
/// `data-collapsed`; everything after this header is hidden by CSS, so
/// section bodies don't need restructuring.
function SectionToggle({
  icon: Icon,
  label,
  collapsed,
  onToggle,
}: {
  icon: React.ComponentType<{ className?: string }>;
  label: React.ReactNode;
  collapsed: boolean;
  onToggle: () => void;
}) {
  return (
    <button
      type="button"
      onClick={onToggle}
      aria-expanded={!collapsed}
      className="mb-2 flex w-full items-center gap-1.5 border-b border-line pb-1.5 text-left hover:text-ink"
    >
      <Icon className="h-3.5 w-3.5 text-ink-muted" />
      <SectionLabel>{label}</SectionLabel>
      <ChevronDown
        className={cn("ml-auto h-3.5 w-3.5 text-ink-muted transition-transform", collapsed && "-rotate-90")}
      />
    </button>
  );
}

const COLLAPSIBLE_BODY = "data-[collapsed=true]:[&>*:not(:first-child)]:hidden";
const DEFAULT_COLLAPSED = ["activity"];

export function CardDetailPanel({
  cardId,
  cardTypes,
  members,
  labels,
  contacts,
  onClose,
  onChanged,
  onOpenCard,
  canEdit = true,
}: {
  cardId: string;
  cardTypes: CardTypeOption[];
  members: MemberOption[];
  labels: LabelOption[];
  contacts: ContactOption[];
  onClose: () => void;
  onChanged: () => void;
  /// Lets "Parent: X" and sub-task rows switch which card this same
  /// panel is showing, instead of only being able to open one card per
  /// panel instance. Optional — callers that don't wire it up just won't
  /// get click-through (the parent/child names still render as text).
  onOpenCard?: (cardId: string) => void;
  /// False for board viewers: the panel is read-only, like an archived card.
  canEdit?: boolean;
}) {
  const confirm = useConfirm();
  const toast = useToast();

  /// A rolled-back optimistic change says why (Epic 18) instead of the
  /// field silently jumping back. Server messages are shown when they're
  /// meant for people (rate limit, permission, sign-off); anything else
  /// gets a generic line.
  function reportFailure(err: { message: string; data?: { code?: string } | null }) {
    const code = err.data?.code;
    const userFacing = code === "TOO_MANY_REQUESTS" || code === "FORBIDDEN" || code === "PRECONDITION_FAILED" || code === "BAD_REQUEST";
    toast(userFacing ? err.message : "Couldn't save — your change was reverted.", "error");
  }
  const utils = trpc.useUtils();
  const { data: card } = trpc.card.byId.useQuery({ cardId });
  const { data: comments } = trpc.comment.list.useQuery({ cardId });
  const { data: auditLog } = trpc.auditLog.listByCard.useQuery({ cardId });
  const { data: me } = trpc.user.me.useQuery();
  // Collapsed secondary sections, per user (this browser).
  const [collapsedRaw, setCollapsedRaw] = usePref(me ? prefKey(me.id, "card-panel", "collapsed") : null);
  const collapsedSections = collapsedRaw === null ? DEFAULT_COLLAPSED : parseIdList(collapsedRaw);
  const sectionProps = (key: string) => ({
    collapsed: collapsedSections.includes(key),
    onToggle: () => setCollapsedRaw(JSON.stringify(toggleId(collapsedSections, key))),
  });
  const { data: boardCards } = trpc.card.listByBoard.useQuery(
    { boardId: card?.boardId ?? "" },
    { enabled: !!card },
  );
  const { data: workstreams = [] } = trpc.workstream.list.useQuery(
    { boardId: card?.boardId ?? "" },
    { enabled: !!card, staleTime: 60_000 },
  );

  const invalidateCard = () => {
    utils.card.byId.invalidate({ cardId });
    utils.auditLog.listByCard.invalidate({ cardId });
    // Changing the card's type changes which FORMULA/ROLLUP definitions
    // apply to it. Neither invalidate() nor refetch() is enough on its
    // own: when the panel has just opened, CustomFieldsSection's very
    // first listValues fetch (queried before this mutation committed)
    // can still be in flight, and React Query's fetch() only cancels an
    // in-flight request when it already has prior data to fall back on —
    // on a first-ever fetch it just hands back the same stale in-flight
    // promise. cancel() first forces refetch() to actually issue a new
    // request instead of reusing that stale one.
    utils.customField.listValues.cancel({ cardId }).then(() => utils.customField.listValues.refetch({ cardId }));
    onChanged();
  };

  // Optimistic updates (Epic 13): write the expected result into the
  // card.byId cache immediately, roll back to the snapshot on error, and
  // refetch on settle either way so the server stays the source of truth.
  async function patchCachedCard(update: (card: CardData) => CardData) {
    await utils.card.byId.cancel({ cardId });
    const previous = utils.card.byId.getData({ cardId });
    if (previous) utils.card.byId.setData({ cardId }, update(previous));
    return { previous };
  }
  function restoreCachedCard(context: { previous?: CardData } | undefined) {
    if (context?.previous) utils.card.byId.setData({ cardId }, context.previous);
  }

  async function patchCachedComments(update: (rows: CommentRow[]) => CommentRow[]) {
    await utils.comment.list.cancel({ cardId });
    const previous = utils.comment.list.getData({ cardId });
    if (previous) utils.comment.list.setData({ cardId }, update(previous));
    return { previous };
  }
  function restoreCachedComments(context: { previous?: CommentRow[] } | undefined) {
    if (context?.previous) utils.comment.list.setData({ cardId }, context.previous);
  }

  const updateCard = trpc.card.update.useMutation({
    onMutate: (input) => patchCachedCard((c) => applyCardPatch(c, input)),
    onError: (err, _input, context) => {
      restoreCachedCard(context);
      reportFailure(err);
    },
    onSettled: invalidateCard,
  });
  const toggleBlocked = trpc.card.toggleBlocked.useMutation({
    onMutate: (input) => patchCachedCard((c) => applyBlockedPatch(c, input)),
    onError: (err, _input, context) => {
      restoreCachedCard(context);
      reportFailure(err);
    },
    onSettled: invalidateCard,
  });
  // Labels/assignees already update their drafts synchronously on click
  // (see labelsDraft/assigneesDraft below); on failure, put the drafts
  // back to whatever the server last said.
  const setLabels = trpc.card.setLabels.useMutation({
    onError: (err) => {
      reportFailure(err);
      const current = utils.card.byId.getData({ cardId });
      if (current) setLabelsDraft(current.labels.map((l) => l.label.id));
    },
    onSettled: invalidateCard,
  });
  const setAssignees = trpc.card.setAssignees.useMutation({
    onError: (err) => {
      reportFailure(err);
      const current = utils.card.byId.getData({ cardId });
      if (current) {
        setAssigneesDraft(
          current.assignees.map((a) => (a.user ? { userId: a.user.id } : { contactId: a.contact!.id })),
        );
      }
    },
    onSettled: invalidateCard,
  });
  // Responsible owner (roadmap 2.4). The server also assigns the owner, so
  // the assignee draft gains them straight away.
  const setOwner = trpc.card.setOwner.useMutation({
    onMutate: (input) => {
      if (input.ownerId && !assigneesDraft.some((a) => a.userId === input.ownerId)) {
        setAssigneesDraft((prev) => [...prev, { userId: input.ownerId! }]);
      }
      const member = members.find((m) => m.userId === input.ownerId);
      return patchCachedCard((c) => ({
        ...c,
        ownerId: input.ownerId,
        owner: member ? { id: member.userId, fullName: member.fullName, email: member.email } : null,
      }));
    },
    onError: (err, _input, context) => {
      restoreCachedCard(context);
      reportFailure(err);
      const current = utils.card.byId.getData({ cardId });
      if (current) {
        setAssigneesDraft(
          current.assignees.map((a) => (a.user ? { userId: a.user.id } : { contactId: a.contact!.id })),
        );
      }
    },
    onSettled: invalidateCard,
  });
  // Sign-off workflow (Epic 16). Server enforces who may do what (admins
  // name the approver, only the approver signs off); the UI just hides
  // controls the viewer can't use.
  const setApprover = trpc.card.setApprover.useMutation({
    onMutate: (input) => patchCachedCard((c) => ({ ...c, approverId: input.approverId, approvedAt: null })),
    onError: (err, _input, context) => {
      restoreCachedCard(context);
      reportFailure(err);
    },
    onSettled: invalidateCard,
  });
  const approve = trpc.card.approve.useMutation({
    onMutate: (input) => patchCachedCard((c) => ({ ...c, approvedAt: input.approved ? new Date() : null })),
    onError: (err, _input, context) => {
      restoreCachedCard(context);
      reportFailure(err);
    },
    onSettled: invalidateCard,
  });
  const setArchived = trpc.card.setArchived.useMutation({
    onSuccess: (_data, input) => {
      utils.card.listArchived.invalidate();
      if (input.archived) {
        onChanged();
        onClose();
        toast("Card archived. Restore it from board settings → Archived cards.", "success");
      } else {
        invalidateCard();
      }
    },
    onError: reportFailure,
  });
  const createComment = trpc.comment.create.useMutation({
    onMutate: (input) =>
      patchCachedComments((rows) => {
        if (!me) return rows;
        const now = new Date();
        return [
          ...rows,
          {
            id: tempId(),
            organizationId: card?.organizationId ?? "",
            boardId: card?.boardId ?? "",
            cardId,
            authorId: me.id,
            author: me,
            body: input.body,
            createdAt: now,
            updatedAt: now,
            editedAt: null,
          },
        ];
      }),
    // Rate-limited (Epic 8.2) — a rejected comment must disappear, not
    // linger as if it had posted.
    onError: (err, _input, context) => {
      restoreCachedComments(context);
      reportFailure(err);
    },
    onSettled: () => utils.comment.list.invalidate({ cardId }),
  });
  const updateComment = trpc.comment.update.useMutation({
    onMutate: (input) => {
      setEditingCommentId(null);
      return patchCachedComments((rows) =>
        rows.map((row) => (row.id === input.commentId ? { ...row, body: input.body, editedAt: new Date() } : row)),
      );
    },
    onError: (err, _input, context) => {
      restoreCachedComments(context);
      reportFailure(err);
    },
    onSettled: () => utils.comment.list.invalidate({ cardId }),
  });
  const deleteComment = trpc.comment.delete.useMutation({
    onMutate: (input) => patchCachedComments((rows) => removeById(rows, input.commentId)),
    onError: (err, _input, context) => {
      restoreCachedComments(context);
      reportFailure(err);
    },
    onSettled: () => utils.comment.list.invalidate({ cardId }),
  });
  const createChecklistItem = trpc.checklist.create.useMutation({
    onMutate: (input) =>
      patchCachedCard((c) => ({
        ...c,
        checklistItems: [
          ...c.checklistItems,
          {
            id: tempId(),
            organizationId: c.organizationId,
            boardId: c.boardId,
            cardId,
            text: input.text,
            isDone: false,
            // Display-only; the refetch replaces this row with the
            // server's, which carries the real fractional position.
            position: "",
            completedById: null,
            completedAt: null,
            createdAt: new Date(),
          },
        ],
      })),
    onError: (err, _input, context) => {
      restoreCachedCard(context);
      reportFailure(err);
    },
    onSettled: invalidateCard,
  });
  // Roadmap 2.6: the new sub-task is a real task, so the board refreshes too.
  const addSubtask = trpc.card.addSubtask.useMutation({
    onSuccess: () => {
      setSubtaskDraft("");
      invalidateCard();
      if (card) void utils.card.listByBoard.invalidate({ boardId: card.boardId });
      onChanged();
    },
    onError: reportFailure,
  });
  const toggleChecklistItem = trpc.checklist.toggle.useMutation({
    onMutate: (input) => patchCachedCard((c) => setChecklistItemDone(c, input.itemId, input.isDone)),
    onError: (err, _input, context) => {
      restoreCachedCard(context);
      reportFailure(err);
    },
    onSettled: invalidateCard,
  });
  const deleteChecklistItem = trpc.checklist.delete.useMutation({
    onMutate: (input) =>
      patchCachedCard((c) => ({ ...c, checklistItems: removeById(c.checklistItems, input.itemId) })),
    onError: (err, _input, context) => {
      restoreCachedCard(context);
      reportFailure(err);
    },
    onSettled: invalidateCard,
  });

  const [titleDraft, setTitleDraft] = useState("");
  const [descDraft, setDescDraft] = useState("");
  const [locationDraft, setLocationDraft] = useState("");
  const [blockedReasonDraft, setBlockedReasonDraft] = useState("");
  const [blockedByCardIdDraft, setBlockedByCardIdDraft] = useState("");
  // Kept in sync with card.assignees but updated optimistically/
  // synchronously on every toggle click (see below) — deriving "next"
  // straight from `card.assignees` on each click would race two rapid
  // clicks against each other: the second click's mutation would still
  // be computing "next" from the pre-first-click server state if that
  // mutation's own refetch hadn't landed yet, silently dropping the
  // first click's change.
  const [assigneesDraft, setAssigneesDraft] = useState<{ userId?: string; contactId?: string }[]>([]);
  // Same race as assigneesDraft above — Labels had the identical bug
  // (Epic 8.1): deriving `next` straight from `card.labels` on each
  // click lets a second rapid click compute its "next" set from
  // pre-first-click server state, silently dropping the first click.
  const [labelsDraft, setLabelsDraft] = useState<string[]>([]);
  const [commentDraft, setCommentDraft] = useState("");
  const [editingCommentId, setEditingCommentId] = useState<string | null>(null);
  const [editingCommentBody, setEditingCommentBody] = useState("");
  // People picked from the @mention menu, so "@Name" text can be turned
  // into stable <@userId> tokens on submit (Epic 19).
  const [commentPicked, setCommentPicked] = useState<MentionTarget[]>([]);
  const [editingPicked, setEditingPicked] = useState<MentionTarget[]>([]);
  const [checklistDraft, setChecklistDraft] = useState("");
  const [subtaskDraft, setSubtaskDraft] = useState("");
  const [editingDescription, setEditingDescription] = useState(false);

  // Re-sync drafts from server data only when we start looking at a
  // genuinely different card, not on every refetch of the same one —
  // otherwise an in-progress edit in one field gets clobbered by a
  // invalidation triggered by saving a different field. "Adjusting state
  // during render" per React's guidance, not a useEffect: an effect here
  // would fire on every new `card` object reference, including refetches
  // of the same card.
  const [syncedCardId, setSyncedCardId] = useState<string | null>(null);
  if (card && card.id !== syncedCardId) {
    setSyncedCardId(card.id);
    setTitleDraft(card.title);
    setDescDraft(card.description ?? "");
    setLocationDraft(card.location ?? "");
    setBlockedReasonDraft(card.blockedReason ?? "");
    setBlockedByCardIdDraft(card.blockedByCardId ?? "");
    setAssigneesDraft(card.assignees.map((a) => (a.user ? { userId: a.user.id } : { contactId: a.contact!.id })));
    setLabelsDraft(card.labels.map((l) => l.label.id));
    setEditingDescription(false);
    setEditingCommentId(null);
  }

  // Escape closes the panel, same convention as the search palette —
  // but a nested Escape handler (e.g. cancelling a comment edit) calls
  // stopPropagation so it doesn't also close the whole panel.
  useEffect(() => {
    function handleKeyDown(e: KeyboardEvent) {
      if (e.key === "Escape") onClose();
    }
    document.addEventListener("keydown", handleKeyDown);
    return () => document.removeEventListener("keydown", handleKeyDown);
  }, [onClose]);

  if (!card) {
    return (
      <div className="fixed inset-0 z-50 flex justify-end bg-black/20 motion-safe:animate-fade-in" onClick={onClose}>
        <div className="h-full w-full max-w-lg bg-surface" />
      </div>
    );
  }

  const isAdmin = members.find((m) => m.userId === me?.id)?.role === "ADMIN";
  // Archived cards are read-only (the server refuses writes too); the
  // fieldsets below disable every control in the editable sections.
  const isArchived = !!card.archivedAt;
  const readOnly = isArchived || !canEdit;
  const approverMember = members.find((m) => m.userId === card.approverId);
  const mentionTargets: MentionTarget[] = members.map((m) => ({ userId: m.userId, label: memberLabel(m) }));
  const mentionName = (userId: string) =>
    mentionTargets.find((m) => m.userId === userId)?.label ?? "former member";

  return (
    <div className="fixed inset-0 z-50 flex justify-end bg-black/20 motion-safe:animate-fade-in" onClick={onClose}>
      <div
        role="dialog"
        aria-modal="true"
        aria-label={`${card.title} details`}
        className="flex h-full w-full max-w-lg flex-col overflow-y-auto shadow-2xl motion-safe:animate-slide-in-right border-l border-line bg-surface"
        onClick={(e) => e.stopPropagation()}
      >
        {/* ---------- Primary content ---------- */}
        <div className="px-6 pt-6">
          <div className="mb-2 flex items-start justify-between gap-2">
            <textarea
              value={titleDraft}
              onChange={(e) => setTitleDraft(e.target.value)}
              onBlur={() => {
                if (titleDraft.trim() && titleDraft !== card.title) {
                  updateCard.mutate({ cardId, title: titleDraft.trim() });
                }
              }}
              rows={2}
              readOnly={readOnly}
              className="w-full resize-none bg-transparent text-lg font-semibold text-ink outline-none"
            />
            <div className="flex shrink-0 items-center gap-1">
              {!card.archivedAt && canEdit && (
                <button
                  onClick={async () => {
                    if (
                      await confirm({
                        title: "Archive this card?",
                        description:
                          "It leaves the board, counts and reminders. Anyone can restore it from board settings → Archived cards.",
                        confirmLabel: "Archive",
                        tone: "default",
                      })
                    ) {
                      setArchived.mutate({ cardId, archived: true });
                    }
                  }}
                  disabled={setArchived.isPending}
                  className="rounded p-1.5 text-ink-muted hover:bg-line/50 hover:text-ink"
                  aria-label="Archive card"
                  title="Archive card"
                >
                  <Archive className="h-4 w-4" />
                </button>
              )}
              <button
                onClick={onClose}
                className="rounded p-1.5 text-ink-muted hover:bg-line/50"
                aria-label="Close"
              >
                <X className="h-5 w-5" />
              </button>
            </div>
          </div>

          {/* Status line: where the task is and what's holding it. */}
          <div className="mb-3 flex flex-wrap items-center gap-1.5 text-xs">
            <button
              type="button"
              onClick={() => {
                void navigator.clipboard?.writeText(card.key);
                toast(`Copied ${card.key}`, "success");
              }}
              title="Copy task ID"
              aria-label={`Task ID ${card.key}. Copy`}
              className="flex items-center gap-1 rounded border border-line px-1.5 py-0.5 font-[family-name:var(--font-plex-mono)] text-[11px] text-ink-muted hover:border-accent/50 hover:text-ink"
            >
              {card.key}
              <Copy className="h-3 w-3" />
            </button>
            {card.parent && onOpenCard && (
              <button
                type="button"
                onClick={() => onOpenCard(card.parent!.id)}
                className="flex max-w-full items-center gap-1 rounded px-1 text-ink-muted hover:text-accent"
                title="Open the parent task"
              >
                <CornerLeftUp className="h-3 w-3 shrink-0" />
                <span className="truncate">{card.parent.title}</span>
                {card.parent.archivedAt && " (archived)"}
              </button>
            )}
            <span
              className={cn(
                "rounded px-1.5 py-0.5 font-medium",
                card.column.isDoneColumn
                  ? "bg-[#0F7A5C]/10 text-success dark:bg-[#3FBF95]/22"
                  : "bg-subtle text-ink",
              )}
            >
              {card.column.name}
            </span>
            {card.cardType && (
              <span className="flex items-center gap-1 rounded bg-subtle px-1.5 py-0.5 text-ink-muted">
                <span className="h-1.5 w-1.5 rounded-full" style={{ backgroundColor: card.cardType.color }} />
                {card.cardType.name}
              </span>
            )}
            <span className="rounded bg-subtle px-1.5 py-0.5 font-medium" style={{ color: PRIORITY_META[card.priority].text }}>
              {PRIORITY_META[card.priority].label}
            </span>
            {card.isBlocked && (
              <span className="rounded bg-[#C1440E]/10 px-1.5 py-0.5 font-medium text-danger dark:bg-[#E8703A]/22">
                Blocked{card.blockedSince ? ` · ${timeAgo(card.blockedSince)}` : ""}
              </span>
            )}
            {card.approverId && (
              <span
                className={cn(
                  "rounded px-1.5 py-0.5 font-medium",
                  card.approvedAt
                    ? "bg-[#0F7A5C]/10 text-success dark:bg-[#3FBF95]/22"
                    : "bg-[#6554C0]/10 text-violet dark:bg-[#8777D9]/22",
                )}
              >
                {card.approvedAt ? "Signed off" : "Awaiting sign-off"}
              </span>
            )}
          </div>

          {card.archivedAt && (
            <div className="mb-3 flex items-center justify-between gap-3 rounded-md border border-line bg-subtle px-3 py-2 text-sm text-ink-muted">
              <span>Archived {timeAgo(card.archivedAt)}. It&apos;s read-only until restored.</span>
              {canEdit && (
              <Button
                size="sm"
                variant="secondary"
                disabled={setArchived.isPending}
                onClick={() => setArchived.mutate({ cardId, archived: false })}
              >
                <ArchiveRestore className="h-3.5 w-3.5" />
                Restore
              </Button>
              )}
            </div>
          )}

          {editingDescription ? (
            <Textarea
              value={descDraft}
              onChange={(e) => setDescDraft(e.target.value)}
              onBlur={() => {
                if (descDraft !== (card.description ?? "")) {
                  updateCard.mutate({ cardId, description: descDraft || null });
                }
                setEditingDescription(false);
              }}
              placeholder="Markdown supported"
              rows={4}
              autoFocus
            />
          ) : (
            <div
              onClick={() => !readOnly && setEditingDescription(true)}
              className="min-h-[2.5rem] cursor-text rounded-md border border-transparent px-0.5 py-1 hover:border-line"
            >
              {card.description ? (
                <ReactMarkdown remarkPlugins={[remarkGfm]} components={markdownComponents}>
                  {card.description}
                </ReactMarkdown>
              ) : (
                <p className="text-sm text-ink-muted">
                  {readOnly ? "No description." : "Click to add a description (markdown supported)"}
                </p>
              )}
            </div>
          )}
        </div>

        {/* ---------- Metadata ---------- */}
        <fieldset disabled={readOnly} className="contents">
        <div className="mt-5 space-y-4 border-t border-line px-6 pt-4">
          <div className="grid grid-cols-2 gap-3 text-sm">
            <div>
              <Label className="flex items-center gap-1.5">
                <Tag className="h-3.5 w-3.5" />
                Type
              </Label>
              <Select
                value={card.cardTypeId ?? ""}
                onChange={(e) => updateCard.mutate({ cardId, cardTypeId: e.target.value || null })}
              >
                <option value="">None</option>
                {cardTypes.map((t) => (
                  <option key={t.id} value={t.id}>
                    {t.name}
                  </option>
                ))}
              </Select>
            </div>

            <div>
              <Label className="flex items-center gap-1.5">
                <Flag className="h-3.5 w-3.5" />
                Priority
              </Label>
              <Select
                value={card.priority}
                onChange={(e) =>
                  updateCard.mutate({
                    cardId,
                    priority: e.target.value as (typeof PRIORITIES)[number],
                  })
                }
                style={{ color: PRIORITY_META[card.priority].text }}
              >
                {PRIORITIES.map((p) => (
                  <option key={p} value={p}>
                    {PRIORITY_META[p].label}
                  </option>
                ))}
              </Select>
            </div>

            {(workstreams.length > 0 || card.workstreamId) && (
              <div>
                <Label htmlFor="card-workstream" className="flex items-center gap-1.5">
                  <Waypoints className="h-3.5 w-3.5" />
                  Workstream
                </Label>
                <Select
                  id="card-workstream"
                  value={card.workstreamId ?? ""}
                  onChange={(e) => updateCard.mutate({ cardId, workstreamId: e.target.value || null })}
                >
                  <option value="">None</option>
                  {workstreams.map((w) => (
                    <option key={w.id} value={w.id}>
                      {w.name}
                    </option>
                  ))}
                </Select>
              </div>
            )}

            <div>
              <Label className="flex items-center gap-1.5">
                <Calendar className="h-3.5 w-3.5" />
                Start date
              </Label>
              <div className="flex items-center gap-1">
                <Input
                  type="date"
                  value={formatDateInput(card.startDate)}
                  onChange={(e) =>
                    updateCard.mutate({
                      cardId,
                      startDate: e.target.value ? new Date(e.target.value).toISOString() : null,
                    })
                  }
                />
                {card.startDate && (
                  <button
                    type="button"
                    onClick={() => updateCard.mutate({ cardId, startDate: null })}
                    aria-label="Clear start date"
                    className="shrink-0 rounded p-1.5 text-ink-muted hover:bg-subtle hover:text-ink"
                  >
                    <X className="h-3.5 w-3.5" />
                  </button>
                )}
              </div>
            </div>

            <div>
              <Label className="flex items-center gap-1.5">
                <Calendar className="h-3.5 w-3.5" />
                Due date
              </Label>
              <div className="flex items-center gap-1">
                <Input
                  type="date"
                  value={formatDateInput(card.dueDate)}
                  onChange={(e) =>
                    updateCard.mutate({
                      cardId,
                      dueDate: e.target.value ? new Date(e.target.value).toISOString() : null,
                    })
                  }
                />
                {card.dueDate && (
                  <button
                    type="button"
                    onClick={() => updateCard.mutate({ cardId, dueDate: null })}
                    aria-label="Clear due date"
                    className="shrink-0 rounded p-1.5 text-ink-muted hover:bg-subtle hover:text-ink"
                  >
                    <X className="h-3.5 w-3.5" />
                  </button>
                )}
              </div>
            </div>
          </div>

          {/* Owner (roadmap 2.4): primary accountability. */}
          <div>
            <Label className="flex items-center gap-1.5" htmlFor="card-owner">
              <UserCheck className="h-3.5 w-3.5" />
              Owner
            </Label>
            {readOnly ? (
              <p className="text-sm text-ink">{card.owner ? (card.owner.fullName ?? card.owner.email) : "No owner"}</p>
            ) : (
              <Select
                id="card-owner"
                value={card.ownerId ?? ""}
                onChange={(e) => setOwner.mutate({ cardId, ownerId: e.target.value || null })}
              >
                <option value="">No owner</option>
                {members.map((m) => (
                  <option key={m.userId} value={m.userId}>
                    {memberLabel(m)}
                  </option>
                ))}
              </Select>
            )}
          </div>

          {/* Assignees: the owner plus collaborators. */}
          <div>
            <Label className="flex items-center gap-1.5">
              <User className="h-3.5 w-3.5" />
              Owner &amp; collaborators
            </Label>
            <AssigneePicker
              members={members}
              contacts={contacts}
              value={assigneesDraft}
              disabled={readOnly}
              onChange={(next) => {
                setAssigneesDraft(next);
                setAssignees.mutate({ cardId, assignees: next });
              }}
            />
          </div>

          {/* Blocked */}
          <div>
            <label className="flex items-center gap-2 text-sm font-medium text-ink">
              <Checkbox
                checked={card.isBlocked}
                onChange={(e) =>
                  toggleBlocked.mutate({
                    cardId,
                    isBlocked: e.target.checked,
                    blockedReason: e.target.checked ? blockedReasonDraft : null,
                    blockedByCardId: e.target.checked ? blockedByCardIdDraft || null : null,
                  })
                }
              />
              <Ban className="h-3.5 w-3.5 text-danger" />
              Blocked
            </label>
            {card.isBlocked && (
              <div className="mt-2 space-y-2">
                {card.blockedSince && (
                  <p className="text-xs text-ink-muted">Blocked since {timeAgo(card.blockedSince)}</p>
                )}
                <Input
                  value={blockedReasonDraft}
                  onChange={(e) => setBlockedReasonDraft(e.target.value)}
                  onBlur={() => {
                    if (blockedReasonDraft !== (card.blockedReason ?? "")) {
                      toggleBlocked.mutate({
                        cardId,
                        isBlocked: true,
                        blockedReason: blockedReasonDraft || null,
                        blockedByCardId: blockedByCardIdDraft || null,
                      });
                    }
                  }}
                  placeholder="Why is this blocked?"
                />
                <Select
                  value={blockedByCardIdDraft}
                  onChange={(e) => {
                    setBlockedByCardIdDraft(e.target.value);
                    toggleBlocked.mutate({
                      cardId,
                      isBlocked: true,
                      blockedReason: blockedReasonDraft || null,
                      blockedByCardId: e.target.value || null,
                    });
                  }}
                >
                  <option value="">Not blocked by a specific card</option>
                  {card.blockedByCard?.archivedAt && (
                    <option value={card.blockedByCard.id}>{card.blockedByCard.title} (archived)</option>
                  )}
                  {boardCards
                    ?.filter((c) => c.id !== cardId)
                    .map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.title}
                      </option>
                    ))}
                </Select>
                {card.blockedByCard && onOpenCard && (
                  <button
                    type="button"
                    onClick={() => onOpenCard(card.blockedByCard!.id)}
                    className="text-xs font-medium text-accent hover:underline"
                  >
                    Open &quot;{card.blockedByCard.title}&quot;
                  </button>
                )}
              </div>
            )}
          </div>

          {/* Sign-off */}
          <div>
            <Label className="flex items-center gap-1.5">
              <BadgeCheck className="h-3.5 w-3.5" />
              Sign-off
            </Label>
            {isAdmin ? (
              <Select
                value={card.approverId ?? ""}
                onChange={(e) => setApprover.mutate({ cardId, approverId: e.target.value || null })}
                aria-label="Approver"
              >
                <option value="">No approver</option>
                {members.map((m) => (
                  <option key={m.userId} value={m.userId}>
                    {memberLabel(m)}
                  </option>
                ))}
              </Select>
            ) : (
              <p className="text-sm text-ink">
                {approverMember ? memberLabel(approverMember) : "No approver"}
              </p>
            )}
            {card.approverId && (
              <div className="mt-2 flex items-center justify-between gap-2">
                <span
                  className={cn(
                    "text-sm",
                    card.approvedAt ? "text-success" : "text-violet",
                  )}
                >
                  {card.approvedAt
                    ? `Signed off ${timeAgo(new Date(card.approvedAt))}`
                    : `Awaiting sign-off${approverMember ? ` from ${memberLabel(approverMember)}` : ""}`}
                </span>
                {me?.id === card.approverId && (
                  <Button
                    size="sm"
                    variant={card.approvedAt ? "secondary" : "primary"}
                    onClick={() => approve.mutate({ cardId, approved: !card.approvedAt })}
                  >
                    {card.approvedAt ? "Revoke sign-off" : "Sign off"}
                  </Button>
                )}
              </div>
            )}
          </div>

          {/* Labels */}
          <div>
            <Label className="flex items-center gap-1.5">
              <Tag className="h-3.5 w-3.5" />
              Labels
            </Label>
            <LabelPicker
              organizationId={card.organizationId}
              boardId={card.boardId}
              initialLabels={labels}
              value={labelsDraft}
              readOnly={readOnly}
              isAdmin={isAdmin}
              onChange={(next) => {
                setLabelsDraft(next);
                setLabels.mutate({ cardId, labelIds: next });
              }}
            />
          </div>

          <div className="grid grid-cols-2 gap-3 text-sm">
            <div className="col-span-2">
              <Label className="flex items-center gap-1.5">
                <MapPin className="h-3.5 w-3.5" />
                Location / zone
              </Label>
              <Input
                value={locationDraft}
                onChange={(e) => setLocationDraft(e.target.value)}
                onBlur={() => {
                  if (locationDraft !== (card.location ?? "")) {
                    updateCard.mutate({ cardId, location: locationDraft || null });
                  }
                }}
                placeholder="e.g. Building A / Floor 3"
              />
            </div>

            <div className="col-span-2">
              <Label className="flex items-center gap-1.5">
                <Layers className="h-3.5 w-3.5" />
                Parent task
              </Label>
              <Select
                value={card.parentCardId ?? ""}
                onChange={(e) => updateCard.mutate({ cardId, parentCardId: e.target.value || null })}
              >
                <option value="">No parent</option>
                {card.parent?.archivedAt && <option value={card.parent.id}>{card.parent.title} (archived)</option>}
                {boardCards
                  ?.filter((c) => c.id !== cardId && !card.children.some((child) => child.id === c.id))
                  .map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.title}
                    </option>
                  ))}
              </Select>
              {card.parent && onOpenCard && (
                <button
                  type="button"
                  onClick={() => onOpenCard(card.parent!.id)}
                  className="mt-1 text-xs font-medium text-accent hover:underline"
                >
                  Open &quot;{card.parent.title}&quot;
                </button>
              )}
            </div>
          </div>

          <CustomFieldsSection cardId={cardId} cardTypeId={card.cardTypeId} />
        </div>
        </fieldset>

        {/* ---------- Collaboration ---------- */}
        <div className="mt-5 space-y-5 border-t border-line px-6 py-5">
          <fieldset
            disabled={readOnly}
            data-collapsed={collapsedSections.includes("attachments")}
            className={COLLAPSIBLE_BODY}
          >
            <SectionToggle icon={Paperclip} label="Attachments" {...sectionProps("attachments")} />
            <AttachmentsSection cardId={cardId} organizationId={card.organizationId} />
          </fieldset>

          <DependenciesSection
            cardId={cardId}
            boardId={card.boardId}
            readOnly={readOnly}
            onOpenCard={onOpenCard}
          />

          {/* Sub-tasks (roadmap 2.6): tasks of their own, with a status, that
              roll up into this one. Checklist items (below) are steps inside
              this task. */}
          <div>
            <div className="mb-1 flex items-center gap-1.5 border-b border-line pb-1.5">
              <Layers className="h-3.5 w-3.5 text-ink-muted" />
              <SectionLabel>
                Sub-tasks
                {card.children.length > 0 &&
                  ` (${card.children.filter((c) => c.column.isDoneColumn).length}/${card.children.length} done)`}
              </SectionLabel>
            </div>
            <p className="mb-2 text-xs text-ink-muted">
              Separate tasks with their own status, owner and dates that roll up into this one.
            </p>
            {card.children.length > 0 && (
              <ul className="space-y-1">
                {card.children.map((child) => (
                  <li key={child.id}>
                    <button
                      type="button"
                      onClick={() => onOpenCard?.(child.id)}
                      disabled={!onOpenCard}
                      className="flex w-full items-center gap-2 rounded-md px-1.5 py-1 text-left text-sm text-ink hover:bg-subtle disabled:cursor-default disabled:hover:bg-transparent"
                    >
                      {child.column.isDoneColumn ? (
                        <CheckCircle2 className="h-3.5 w-3.5 shrink-0 text-success" aria-label="Done" />
                      ) : (
                        <Circle className="h-3.5 w-3.5 shrink-0 text-ink-muted" aria-label="Open" />
                      )}
                      <span className="shrink-0 font-[family-name:var(--font-plex-mono)] text-[12px] text-ink-muted">
                        {child.key}
                      </span>
                      <span className={cn("min-w-0 truncate", child.column.isDoneColumn && "text-ink-muted line-through")}>
                        {child.title}
                      </span>
                      {child.isBlocked && <Ban className="h-3 w-3 shrink-0 text-danger" aria-label="Blocked" />}
                      <span className="ml-auto shrink-0 text-[11px] text-ink-muted">{child.column.name}</span>
                    </button>
                  </li>
                ))}
              </ul>
            )}
            {!readOnly && (
              <form
                className="mt-2 flex gap-2"
                onSubmit={(e) => {
                  e.preventDefault();
                  if (!subtaskDraft.trim() || addSubtask.isPending) return;
                  addSubtask.mutate({ parentCardId: cardId, title: subtaskDraft.trim() });
                }}
              >
                <Input
                  value={subtaskDraft}
                  onChange={(e) => setSubtaskDraft(e.target.value)}
                  placeholder="Add a sub-task"
                  aria-label="Add a sub-task"
                  maxLength={200}
                />
                <Button type="submit" variant="secondary" disabled={!subtaskDraft.trim() || addSubtask.isPending}>
                  Add
                </Button>
              </form>
            )}
          </div>

          <fieldset disabled={readOnly} className="space-y-5">
          {/* Checklist */}
          <div data-collapsed={collapsedSections.includes("checklist")} className={COLLAPSIBLE_BODY}>
            <SectionToggle
              icon={ListChecks}
              label={`Checklist${card.checklistItems.length ? ` (${card.checklistItems.filter((i) => i.isDone).length}/${card.checklistItems.length})` : ""}`}
              {...sectionProps("checklist")}
            />
            {card.checklistItems.length === 0 && (
              <p className="mb-1 text-xs text-ink-muted">Quick steps inside this task, ticked off as you go.</p>
            )}
            <div className="space-y-1">
              {card.checklistItems.map((item) => (
                <div key={item.id} className={cn("group flex items-center gap-2", isTempId(item.id) && "opacity-60")}>
                  <Checkbox
                    checked={item.isDone}
                    disabled={isTempId(item.id)}
                    onChange={(e) =>
                      toggleChecklistItem.mutate({ itemId: item.id, isDone: e.target.checked })
                    }
                  />
                  <span
                    className={`flex-1 text-sm ${item.isDone ? "text-ink-muted line-through" : "text-ink"}`}
                  >
                    {item.text}
                  </span>
                  <button
                    onClick={() => deleteChecklistItem.mutate({ itemId: item.id })}
                    disabled={isTempId(item.id)}
                    aria-label="Delete checklist item"
                    className="text-ink-muted opacity-0 transition-opacity group-hover:opacity-100 group-focus-within:opacity-100 hover:text-danger focus-visible:opacity-100"
                  >
                    <X className="h-3.5 w-3.5" />
                  </button>
                </div>
              ))}
            </div>
            <form
              className="mt-2 flex gap-2"
              onSubmit={(e) => {
                e.preventDefault();
                if (!checklistDraft.trim()) return;
                createChecklistItem.mutate({ cardId, text: checklistDraft.trim() });
                setChecklistDraft("");
              }}
            >
              <Input
                value={checklistDraft}
                onChange={(e) => setChecklistDraft(e.target.value)}
                placeholder="Add a checklist step"
                aria-label="Add checklist item"
              />
            </form>
          </div>

          {/* Comments */}
          <div data-collapsed={collapsedSections.includes("comments")} className={COLLAPSIBLE_BODY}>
            <SectionToggle
              icon={MessageSquare}
              label={`Comments${comments?.length ? ` (${comments.length})` : ""}`}
              {...sectionProps("comments")}
            />
            <div className="space-y-3">
              {comments?.map((comment) => {
                const isPending = isTempId(comment.id);
                const isOwn = comment.authorId === me?.id && !isPending;
                const canDelete = (isOwn || isAdmin) && !isPending;
                const isEditing = editingCommentId === comment.id;

                return (
                  <div
                    key={comment.id}
                    className={cn("group rounded-md bg-subtle p-2", isPending && "opacity-60")}
                  >
                    <div className="flex items-center justify-between">
                      <span className="text-xs font-medium text-ink">
                        {comment.author.fullName ?? comment.author.email}
                      </span>
                      <div className="flex items-center gap-2">
                        <span className="text-[11px] text-ink-muted">
                          {new Date(comment.createdAt).toLocaleString()}
                          {comment.editedAt && " (edited)"}
                        </span>
                        {isOwn && !isEditing && (
                          <button
                            type="button"
                            onClick={() => {
                              const decoded = decodeMentions(comment.body, mentionTargets);
                              setEditingCommentId(comment.id);
                              setEditingCommentBody(decoded.text);
                              setEditingPicked(decoded.picked);
                            }}
                            className="text-[11px] font-medium text-ink-muted opacity-0 transition-opacity group-hover:opacity-100 group-focus-within:opacity-100 hover:text-ink focus-visible:opacity-100"
                          >
                            Edit
                          </button>
                        )}
                        {canDelete && !isEditing && (
                          <button
                            type="button"
                            onClick={async () => {
                              if (await confirm({ title: "Delete this comment?" })) {
                                deleteComment.mutate({ commentId: comment.id });
                              }
                            }}
                            className="text-[11px] font-medium text-ink-muted opacity-0 transition-opacity group-hover:opacity-100 group-focus-within:opacity-100 hover:text-danger focus-visible:opacity-100"
                          >
                            Delete
                          </button>
                        )}
                      </div>
                    </div>

                    {isEditing ? (
                      <form
                        className="mt-1 flex gap-2"
                        onSubmit={(e) => {
                          e.preventDefault();
                          if (!editingCommentBody.trim()) return;
                          updateComment.mutate({
                            commentId: comment.id,
                            body: encodeMentions(editingCommentBody.trim(), editingPicked),
                          });
                        }}
                      >
                        <MentionInput
                          value={editingCommentBody}
                          onChange={setEditingCommentBody}
                          picked={editingPicked}
                          onPickedChange={setEditingPicked}
                          members={mentionTargets}
                          aria-label="Edit comment"
                          autoFocus
                          onKeyDown={(e) => {
                            if (e.key === "Escape") {
                              e.stopPropagation();
                              setEditingCommentId(null);
                            }
                          }}
                          className="bg-surface"
                        />
                        <Button type="submit" size="sm" className="shrink-0" disabled={updateComment.isPending}>
                          Save
                        </Button>
                      </form>
                    ) : (
                      <p className="mt-1 text-sm whitespace-pre-wrap text-ink">
                        {splitMentions(comment.body).map((segment, i) =>
                          segment.type === "text" ? (
                            segment.text
                          ) : (
                            <span key={i} className="rounded bg-accent/10 px-0.5 font-medium text-accent">
                              @{mentionName(segment.userId)}
                            </span>
                          ),
                        )}
                      </p>
                    )}
                  </div>
                );
              })}
              {comments?.length === 0 && (
                <p className="text-sm text-ink-muted">No comments yet.</p>
              )}
            </div>
            <form
              className="mt-2 flex gap-2"
              onSubmit={(e) => {
                e.preventDefault();
                if (!commentDraft.trim()) return;
                createComment.mutate({ cardId, body: encodeMentions(commentDraft.trim(), commentPicked) });
                setCommentDraft("");
                setCommentPicked([]);
              }}
            >
              <MentionInput
                value={commentDraft}
                onChange={setCommentDraft}
                picked={commentPicked}
                onPickedChange={setCommentPicked}
                members={mentionTargets}
                placeholder="Write a comment — type @ to mention someone"
                aria-label="Write a comment"
              />
            </form>
          </div>
          </fieldset>

          {/* Activity */}
          <div data-collapsed={collapsedSections.includes("activity")} className={COLLAPSIBLE_BODY}>
            <SectionToggle icon={History} label="Activity" {...sectionProps("activity")} />
            {auditLog ? (
              <div className="space-y-2">
                {auditLog.map((entry) => (
                  <p key={entry.id} className="text-sm text-ink">
                    <span className="font-medium">
                      {entry.actor?.fullName ?? entry.actor?.email ?? "Someone"}
                    </span>{" "}
                    <span className="text-ink-muted">
                      {describeAuditLog(entry)}
                    </span>{" "}
                    <span className="text-xs text-ink-muted">
                      · {timeAgo(new Date(entry.createdAt))}
                    </span>
                  </p>
                ))}
                {auditLog.length === 0 && (
                  <p className="text-sm text-ink-muted">No activity yet.</p>
                )}
              </div>
            ) : (
              <div className="space-y-2">
                <Skeleton className="h-4 w-3/4" />
                <Skeleton className="h-4 w-1/2" />
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
