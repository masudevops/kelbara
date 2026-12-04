import type { Prisma } from "@prisma/client";
import { TRPCError } from "@trpc/server";

/// Board-level access (roadmap S3/M8): the API-side mirror of the SQL in
/// prisma/rls/013_board_access.sql. Postgres RLS is the enforcement
/// boundary; these checks turn "the row isn't visible / the write was
/// refused" into clear errors and gate the actions RLS can't express
/// (board configuration, access management).
///
///   workspace ADMIN                → MANAGER on every board
///   WORKSPACE board, member        → EDITOR (+ configure, as before)
///   board_members row              → its role; on a WORKSPACE board a row
///                                    can only raise a member to MANAGER
///   RESTRICTED board, no row       → no access (indistinguishable from
///                                    "doesn't exist")

export type BoardRole = "VIEWER" | "EDITOR" | "MANAGER";
const RANK: Record<BoardRole, number> = { VIEWER: 1, EDITOR: 2, MANAGER: 3 };

export type BoardAccess = {
  boardId: string;
  organizationId: string;
  visibility: "WORKSPACE" | "RESTRICTED";
  role: BoardRole;
  isWorkspaceAdmin: boolean;
  canEdit: boolean;
  /// Columns, card types, custom fields: managers, plus every editor of a
  /// WORKSPACE board (unchanged from before board access existed).
  canConfigure: boolean;
  /// Visibility, board members, automations, sign-off gates.
  canManage: boolean;
};

/// The access `userId` has to `boardId`, as seen through the caller's
/// RLS-scoped connection. Null when the board isn't visible to the caller
/// or `userId` has no access.
export async function getBoardAccess(
  db: Prisma.TransactionClient,
  boardId: string,
  userId: string,
): Promise<BoardAccess | null> {
  const board = await db.board.findUnique({
    where: { id: boardId },
    select: { id: true, organizationId: true, visibility: true },
  });
  if (!board) return null;
  const membership = await db.membership.findFirst({
    where: { organizationId: board.organizationId, userId, status: "ACTIVE" },
    select: { role: true },
  });
  if (!membership) return null;
  const row = await db.boardMember.findUnique({
    where: { boardId_userId: { boardId, userId } },
    select: { role: true },
  });

  const isWorkspaceAdmin = membership.role === "ADMIN";
  let role: BoardRole | null;
  if (isWorkspaceAdmin) role = "MANAGER";
  else if (board.visibility === "WORKSPACE") role = row?.role === "MANAGER" ? "MANAGER" : "EDITOR";
  else role = row?.role ?? null;
  if (!role) return null;

  return {
    boardId: board.id,
    organizationId: board.organizationId,
    visibility: board.visibility,
    role,
    isWorkspaceAdmin,
    canEdit: RANK[role] >= RANK.EDITOR,
    canConfigure: role === "MANAGER" || (board.visibility === "WORKSPACE" && RANK[role] >= RANK.EDITOR),
    canManage: role === "MANAGER",
  };
}

type Need = "read" | "edit" | "configure" | "manage";

/// Throws NOT_FOUND without access (so restricted boards don't reveal they
/// exist) and FORBIDDEN when the role is too low.
export async function requireBoardAccess(
  db: Prisma.TransactionClient,
  boardId: string,
  userId: string,
  need: Need,
): Promise<BoardAccess> {
  const access = await getBoardAccess(db, boardId, userId);
  if (!access) throw new TRPCError({ code: "NOT_FOUND" });
  const ok =
    need === "read" ||
    (need === "edit" && access.canEdit) ||
    (need === "configure" && access.canConfigure) ||
    (need === "manage" && access.canManage);
  if (!ok) {
    const message =
      need === "edit"
        ? "You have view-only access to this board."
        : need === "configure"
          ? "Only board managers can change this board's setup."
          : "Only board managers and workspace admins can do this.";
    throw new TRPCError({ code: "FORBIDDEN", message });
  }
  return access;
}

/// Whether another user can currently read a board. Used before notifying,
/// assigning or naming someone. Backed by app.board_readable_by(), so it
/// answers correctly even for boards the caller's RLS view can't fully see.
export async function canUserReadBoard(db: Prisma.TransactionClient, userId: string, boardId: string) {
  const [row] = await db.$queryRaw<{ ok: boolean }[]>`select app.board_readable_by(${userId}, ${boardId}) as ok`;
  return row?.ok === true;
}
