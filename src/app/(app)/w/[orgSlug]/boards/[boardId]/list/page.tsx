import { notFound } from "next/navigation";
import { requireServerCaller, getOrgBySlugOrNotFound, callOrNotFound } from "@/server/caller";
import { ListView } from "@/components/board/ListView";
import { BoardHeader } from "@/components/board/BoardHeader";

export default async function ListPage({
  params,
}: {
  params: Promise<{ orgSlug: string; boardId: string }>;
}) {
  const { orgSlug, boardId } = await params;
  const caller = await requireServerCaller();
  const organization = await getOrgBySlugOrNotFound(caller, orgSlug);
  const board = await callOrNotFound(() => caller.board.byId({ boardId }));

  if (board.organizationId !== organization.id) {
    notFound();
  }

  const [cardTypes, members, labels, contacts] = await Promise.all([
    caller.cardType.list({ boardId }),
    caller.membership.list({ organizationId: organization.id }),
    caller.label.list({ organizationId: organization.id }),
    caller.contact.list({ organizationId: organization.id }),
  ]);

  return (
    <div className="w-full flex-1 px-4 py-10 sm:px-6">
      <div className="mx-auto max-w-[1600px]">
        <BoardHeader orgSlug={orgSlug} board={board} view="list" />
        <ListView
          canEdit={board.access.canEdit}
          boardId={boardId}
          boardName={board.name}
          statuses={board.columns.map((c) => ({ id: c.id, name: c.name, requiresApproval: c.requiresApproval }))}
          cardTypes={cardTypes}
          members={members}
          labels={labels}
          contacts={contacts}
        />
      </div>
    </div>
  );
}
