import Link from "next/link";
import { notFound } from "next/navigation";
import { Columns3 } from "lucide-react";
import { requireServerCaller, getOrgBySlugOrNotFound, callOrNotFound } from "@/server/caller";
import { Board } from "@/components/board/Board";
import { BoardHeader } from "@/components/board/BoardHeader";
import { Panel } from "@/components/ui/panel";

export default async function BoardPage({
  params,
}: {
  params: Promise<{ orgSlug: string; boardId: string }>;
}) {
  const { orgSlug, boardId } = await params;
  const caller = await requireServerCaller();
  const organization = await getOrgBySlugOrNotFound(caller, orgSlug);
  const board = await callOrNotFound(() => caller.board.byId({ boardId }));

  // Board exists and the caller is a member of *an* org that owns it (RLS
  // already guarantees that much) — but not necessarily the org named in
  // this URL, if the caller belongs to more than one. Keep URLs honest.
  if (board.organizationId !== organization.id) {
    notFound();
  }

  const [cards, cardTypes, members, labels, contacts] = await Promise.all([
    caller.card.listByBoard({ boardId }),
    caller.cardType.list({ boardId }),
    caller.membership.list({ organizationId: organization.id }),
    caller.label.list({ organizationId: organization.id }),
    caller.contact.list({ organizationId: organization.id }),
  ]);

  const columns = board.columns.map((column) => ({
    ...column,
    cards: cards.filter((card) => card.columnId === column.id),
  }));

  return (
    <div className="flex w-full flex-1 flex-col px-4 py-8 sm:px-6 sm:py-10">
      <BoardHeader orgSlug={orgSlug} board={board} view="board" />

      {columns.length === 0 ? (
        <Panel className="flex flex-col items-center gap-3 border-dashed px-6 py-14 text-center">
          <Columns3 className="h-8 w-8 text-ink-muted" />
          <div>
            <p className="text-sm font-medium text-ink">No columns yet</p>
            <p className="mt-1 text-sm text-ink-muted">
              Add a column to start moving work through this board.
            </p>
          </div>
          <Link
            href={`/w/${orgSlug}/boards/${boardId}/settings`}
            className="rounded-md bg-accent px-3 py-2 text-sm font-medium text-white dark:text-[#0B1F2E]"
          >
            Add your first column
          </Link>
        </Panel>
      ) : (
        <Board
          boardId={boardId}
          organizationId={organization.id}
          canEdit={board.access.canEdit}
          initialColumns={columns}
          cardTypes={cardTypes}
          members={members}
          labels={labels}
          contacts={contacts}
        />
      )}
    </div>
  );
}
