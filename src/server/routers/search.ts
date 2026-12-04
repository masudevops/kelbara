import { router, protectedProcedure } from "../trpc";
import { searchSchema } from "@/schemas/search.schema";

const CARD_LIMIT = 8;
const BOARD_LIMIT = 5;

export const searchRouter = router({
  query: protectedProcedure.input(searchSchema).query(async ({ ctx, input }) => {
    const { organizationId, query } = input;
    // "CON-12", "con-012" → that task's ID (roadmap 2.2).
    const id = /^([A-Za-z][A-Za-z0-9]{0,4})-0*(\d{1,7})$/.exec(query.trim());

    const [cards, boards] = await Promise.all([
      ctx.db.card.findMany({
        where: {
          organizationId,
          archivedAt: null,
          board: { archivedAt: null },
          OR: [
            { title: { contains: query, mode: "insensitive" } },
            { description: { contains: query, mode: "insensitive" } },
            { key: { contains: query.trim(), mode: "insensitive" } },
            // Normalised to the stored key, so IDs issued under an earlier
            // prefix are found too.
            ...(id ? [{ key: `${id[1].toUpperCase()}-${Number(id[2]) < 1000 ? id[2].padStart(3, "0").slice(-3) : Number(id[2])}` }] : []),
          ],
        },
        select: {
          id: true,
          title: true,
          key: true,
          boardId: true,
          board: { select: { name: true } },
          cardType: { select: { name: true, color: true } },
        },
        take: CARD_LIMIT,
        orderBy: { updatedAt: "desc" },
      }),
      ctx.db.board.findMany({
        where: {
          organizationId,
          archivedAt: null,
          name: { contains: query, mode: "insensitive" },
        },
        select: { id: true, name: true },
        take: BOARD_LIMIT,
        orderBy: { updatedAt: "desc" },
      }),
    ]);

    return { cards, boards };
  }),
});
