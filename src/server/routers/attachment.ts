import { TRPCError } from "@trpc/server";
import { router, protectedProcedure } from "../trpc";
import {
  listAttachmentsSchema,
  createAttachmentSchema,
  deleteAttachmentSchema,
} from "@/schemas/attachment.schema";
import { createClient } from "@/lib/supabase/server";
import { loadWritableCard } from "../services/card.service";
import { isAttachmentPathFor } from "../services/attachment.service";

export const attachmentRouter = router({
  list: protectedProcedure.input(listAttachmentsSchema).query(({ ctx, input }) =>
    ctx.db.attachment.findMany({
      where: { cardId: input.cardId },
      include: { uploadedBy: true },
      orderBy: { createdAt: "desc" },
    }),
  ),

  create: protectedProcedure.input(createAttachmentSchema).mutation(async ({ ctx, input }) => {
    const card = await loadWritableCard(ctx.db, input.cardId, ctx.userId);
    if (!isAttachmentPathFor(input.storagePath, card.organizationId, card.id)) {
      throw new TRPCError({ code: "BAD_REQUEST", message: "That file doesn't belong to this card." });
    }

    // The file is already in Storage by the time this runs (the browser
    // uploads directly, governed by storage.objects RLS — see
    // prisma/rls/004_storage.sql) — this just records the metadata.
    return ctx.db.attachment.create({
      data: {
        organizationId: card.organizationId,
        boardId: card.boardId,
        cardId: input.cardId,
        uploadedById: ctx.userId,
        fileName: input.fileName,
        storagePath: input.storagePath,
        mimeType: input.mimeType,
        sizeBytes: input.sizeBytes,
      },
    });
  }),

  delete: protectedProcedure.input(deleteAttachmentSchema).mutation(async ({ ctx, input }) => {
    const attachment = await ctx.db.attachment.findUnique({
      where: { id: input.attachmentId },
    });
    if (!attachment) {
      throw new TRPCError({ code: "NOT_FOUND" });
    }
    const card = await loadWritableCard(ctx.db, attachment.cardId, ctx.userId);

    // Uses the caller's own session (cookie-based), so this respects the
    // exact same storage.objects RLS policy as the upload — not a
    // service-role bypass.
    if (isAttachmentPathFor(attachment.storagePath, card.organizationId, card.id)) {
      const supabase = await createClient();
      await supabase.storage.from("attachments").remove([attachment.storagePath]);
    }

    await ctx.db.attachment.delete({ where: { id: input.attachmentId } });

    return { success: true };
  }),
});
