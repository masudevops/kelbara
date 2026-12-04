import { TRPCError } from "@trpc/server";
import { router, protectedProcedure } from "../trpc";
import {
  createChecklistItemSchema,
  toggleChecklistItemSchema,
  deleteChecklistItemSchema,
} from "@/schemas/checklist.schema";
import {
  createChecklistItem,
  toggleChecklistItem,
  deleteChecklistItem,
} from "../services/checklist.service";
import { loadWritableCard } from "../services/card.service";

async function loadWritableItem(db: Parameters<typeof loadWritableCard>[0], itemId: string, userId: string) {
  const item = await db.checklistItem.findUnique({ where: { id: itemId }, select: { cardId: true } });
  if (!item) {
    throw new TRPCError({ code: "NOT_FOUND" });
  }
  await loadWritableCard(db, item.cardId, userId);
}

export const checklistRouter = router({
  create: protectedProcedure.input(createChecklistItemSchema).mutation(async ({ ctx, input }) => {
    const card = await loadWritableCard(ctx.db, input.cardId, ctx.userId);

    return createChecklistItem(ctx.db, {
      organizationId: card.organizationId,
      cardId: input.cardId,
      text: input.text,
    });
  }),

  toggle: protectedProcedure.input(toggleChecklistItemSchema).mutation(async ({ ctx, input }) => {
    await loadWritableItem(ctx.db, input.itemId, ctx.userId);
    return toggleChecklistItem(ctx.db, {
      itemId: input.itemId,
      isDone: input.isDone,
      completedById: ctx.userId,
    });
  }),

  delete: protectedProcedure.input(deleteChecklistItemSchema).mutation(async ({ ctx, input }) => {
    await loadWritableItem(ctx.db, input.itemId, ctx.userId);
    await deleteChecklistItem(ctx.db, input.itemId);
    return { success: true };
  }),
});
