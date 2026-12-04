import { notFound } from "next/navigation";
import { requireServerCaller, callOrNotFound } from "@/server/caller";
import { ColumnsManager } from "./ColumnsManager";
import { CardTypesManager } from "@/components/board/CardTypesManager";
import { CustomFieldsManager } from "@/components/board/CustomFieldsManager";
import { AutomationsManager } from "@/components/board/AutomationsManager";
import { SaveAsTemplateButton } from "@/components/board/SaveAsTemplateButton";
import { DeleteBoardButton } from "@/components/board/DeleteBoardButton";
import { ArchivedCardsManager } from "@/components/board/ArchivedCardsManager";
import { PageHeader } from "@/components/ui/page-header";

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

  const [cardTypes, automations, labels, members] = await Promise.all([
    caller.cardType.list({ boardId }),
    caller.automation.list({ boardId }),
    caller.label.list({ organizationId: organization.id }),
    caller.membership.list({ organizationId: organization.id }),
  ]);

  return (
    <div className="mx-auto w-full max-w-3xl flex-1 px-6 py-10">
      <PageHeader
        title={`${board.name} — Columns`}
        description="Rename, reorder, add, or delete columns."
        actions={
          <SaveAsTemplateButton organizationId={organization.id} boardId={boardId} boardName={board.name} />
        }
      />
      <ColumnsManager boardId={boardId} initialColumns={board.columns} isAdmin={role === "ADMIN"} />

      <div className="mt-10">
        <CardTypesManager
          organizationId={organization.id}
          boardId={boardId}
          initialCardTypes={cardTypes}
        />
      </div>

      <div className="mt-10">
        <CustomFieldsManager organizationId={organization.id} boardId={boardId} initialCardTypes={cardTypes} />
      </div>

      <div className="mt-10">
        <AutomationsManager
          organizationId={organization.id}
          boardId={boardId}
          isAdmin={role === "ADMIN"}
          initialAutomations={automations}
          columns={board.columns.map((c) => ({ id: c.id, name: c.name }))}
          labels={labels}
          members={members}
        />
      </div>

      <div id="archived" className="mt-10 scroll-mt-6">
        <ArchivedCardsManager boardId={boardId} isAdmin={role === "ADMIN"} />
      </div>

      {role === "ADMIN" && (
        <DeleteBoardButton boardId={boardId} boardName={board.name} orgSlug={orgSlug} />
      )}
    </div>
  );
}
