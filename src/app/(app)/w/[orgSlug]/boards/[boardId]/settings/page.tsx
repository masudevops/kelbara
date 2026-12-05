import { notFound } from "next/navigation";
import { requireServerCaller, callOrNotFound } from "@/server/caller";
import { ColumnsManager } from "./ColumnsManager";
import { CardTypesManager } from "@/components/board/CardTypesManager";
import { WorkstreamsManager } from "@/components/board/WorkstreamsManager";
import { TemplateUpgrade } from "@/components/board/TemplateUpgrade";
import { CustomFieldsManager } from "@/components/board/CustomFieldsManager";
import { AutomationsManager } from "@/components/board/AutomationsManager";
import { SaveAsTemplateButton } from "@/components/board/SaveAsTemplateButton";
import { DeleteBoardButton } from "@/components/board/DeleteBoardButton";
import { ArchivedCardsManager } from "@/components/board/ArchivedCardsManager";
import { BoardAccessManager } from "@/components/board/BoardAccessManager";
import { TaskIdPrefix } from "@/components/board/TaskIdPrefix";
import { BoardHeader } from "@/components/board/BoardHeader";

export default async function BoardSettingsPage({
  params,
}: {
  params: Promise<{ orgSlug: string; boardId: string }>;
}) {
  const { orgSlug, boardId } = await params;
  const caller = await requireServerCaller();
  const { organization, role } = await callOrNotFound(() => caller.organization.bySlug({ slug: orgSlug }));
  const board = await callOrNotFound(() => caller.board.byId({ boardId }));

  if (board.organizationId !== organization.id) {
    notFound();
  }

  const [cardTypes, workstreams, automations, labels, members] = await Promise.all([
    caller.cardType.list({ boardId }),
    caller.workstream.list({ boardId }),
    caller.automation.list({ boardId }),
    caller.label.list({ organizationId: organization.id }),
    caller.membership.list({ organizationId: organization.id }),
  ]);

  return (
    <div className="mx-auto w-full max-w-3xl flex-1 px-6 py-10">
      <BoardHeader
        orgSlug={orgSlug}
        board={board}
        view="settings"
        actions={<SaveAsTemplateButton organizationId={organization.id} boardId={boardId} boardName={board.name} />}
      />
      <div id="access" className="mb-10 scroll-mt-6">
        <BoardAccessManager boardId={boardId} members={members} />
      </div>

      <div id="task-ids" className="mb-10 scroll-mt-6">
        <TaskIdPrefix
          boardId={boardId}
          prefix={board.keyPrefix}
          nextNumber={board.nextCardNumber}
          canManage={board.access.canManage}
        />
      </div>

      {!board.access.canConfigure && (
        <p className="mb-6 rounded-md border border-line bg-subtle px-3 py-2 text-sm text-ink-muted">
          {board.access.canEdit
            ? "You can work on this board's tasks. Its setup (columns, card types, workstreams, fields, automations) is managed by board managers."
            : "You have view-only access to this board."}
        </p>
      )}

      {board.access.canConfigure && (
      <>
      <div id="template" className="scroll-mt-6">
        <TemplateUpgrade boardId={boardId} />
      </div>

      <div id="columns" className="scroll-mt-6">
        <h2 className="mb-1 text-sm font-semibold text-ink">Columns</h2>
        <p className="mb-3 text-sm text-ink-muted">Rename, reorder, add, or delete columns.</p>
        <ColumnsManager boardId={boardId} initialColumns={board.columns} isAdmin={board.access.canManage} />
      </div>

      <div id="card-types" className="mt-10 scroll-mt-6">
        <CardTypesManager
          organizationId={organization.id}
          boardId={boardId}
          initialCardTypes={cardTypes}
        />
      </div>

      <div id="workstreams" className="mt-10 scroll-mt-6">
        <WorkstreamsManager boardId={boardId} initialWorkstreams={workstreams} />
      </div>

      <div id="custom-fields" className="mt-10 scroll-mt-6">
        <CustomFieldsManager organizationId={organization.id} boardId={boardId} initialCardTypes={cardTypes} />
      </div>

      <div id="automations" className="mt-10 scroll-mt-6">
        <AutomationsManager
          organizationId={organization.id}
          boardId={boardId}
          isAdmin={board.access.canManage}
          initialAutomations={automations}
          columns={board.columns.map((c) => ({ id: c.id, name: c.name }))}
          labels={labels}
          members={members}
        />
      </div>

      </>
      )}

      <div id="archived" className="mt-10 scroll-mt-6">
        <ArchivedCardsManager boardId={boardId} isAdmin={role === "ADMIN"} />
      </div>

      {role === "ADMIN" && (
        <DeleteBoardButton boardId={boardId} boardName={board.name} orgSlug={orgSlug} />
      )}
    </div>
  );
}
