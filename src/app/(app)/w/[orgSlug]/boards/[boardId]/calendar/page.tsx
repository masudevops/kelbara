import { notFound } from "next/navigation";
import { requireServerCaller, getOrgBySlugOrNotFound, callOrNotFound } from "@/server/caller";
import { CalendarView } from "@/components/board/CalendarView";
import { BoardHeader } from "@/components/board/BoardHeader";

export default async function CalendarPage({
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
    <div className="mx-auto w-full max-w-5xl flex-1 px-6 py-10">
      <BoardHeader orgSlug={orgSlug} board={board} view="calendar" />

      <CalendarView
        canEdit={board.access.canEdit}
        boardId={boardId}
        cardTypes={cardTypes}
        members={members}
        labels={labels}
        contacts={contacts}
      />
    </div>
  );
}
