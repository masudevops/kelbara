import { TRPCError } from "@trpc/server";
import { router, protectedProcedure } from "../trpc";
import {
  listCommentsSchema,
  createCommentSchema,
  updateCommentSchema,
  deleteCommentSchema,
} from "@/schemas/comment.schema";
import { createComment, updateComment, deleteComment } from "../services/comment.service";
import { notifyMentions, notifyNewComment } from "../services/notification.service";
import { extractMentionIds } from "@/lib/mentions";
import { assertAdmin } from "../permissions";
import { checkRateLimit, RateLimitExceededError } from "@/lib/ratelimit";
import { loadWritableCard } from "../services/card.service";

export const commentRouter = router({
  list: protectedProcedure.input(listCommentsSchema).query(({ ctx, input }) =>
    ctx.db.comment.findMany({
      where: { cardId: input.cardId },
      include: { author: true },
      orderBy: { createdAt: "asc" },
    }),
  ),

  create: protectedProcedure.input(createCommentSchema).mutation(async ({ ctx, input }) => {
    try {
      await checkRateLimit("comment", ctx.userId);
    } catch (err) {
      if (err instanceof RateLimitExceededError) {
        throw new TRPCError({ code: "TOO_MANY_REQUESTS", message: err.message });
      }
      throw err;
    }

    const card = await loadWritableCard(ctx.db, input.cardId, ctx.userId);

    const comment = await createComment(ctx.db, {
      organizationId: card.organizationId,
      authorId: ctx.userId,
      cardId: input.cardId,
      body: input.body,
    });

    const mentioned = await notifyMentions(ctx.db, {
      cardId: input.cardId,
      authorId: ctx.userId,
      body: input.body,
      userIds: extractMentionIds(input.body),
    });
    await notifyNewComment(ctx.db, {
      cardId: input.cardId,
      authorId: ctx.userId,
      body: input.body,
      skipUserIds: mentioned,
    });

    return comment;
  }),

  /// Editing is author-only, deliberately narrower than delete — an
  /// admin moderating content is a legitimate org concern (same
  /// reasoning as board deletion/member removal), but rewriting someone
  /// else's words is a different, trust-eroding thing this app doesn't
  /// do even for admins.
  update: protectedProcedure.input(updateCommentSchema).mutation(async ({ ctx, input }) => {
    const comment = await ctx.db.comment.findUnique({ where: { id: input.commentId } });
    if (!comment) {
      throw new TRPCError({ code: "NOT_FOUND" });
    }
    if (comment.authorId !== ctx.userId) {
      throw new TRPCError({ code: "FORBIDDEN", message: "You can only edit your own comments." });
    }
    await loadWritableCard(ctx.db, comment.cardId, ctx.userId);

    const updated = await updateComment(ctx.db, { commentId: input.commentId, body: input.body });

    // Only people newly mentioned by this edit hear about it — fixing a
    // typo shouldn't re-notify everyone already mentioned.
    const before = new Set(extractMentionIds(comment.body));
    const added = extractMentionIds(input.body).filter((id) => !before.has(id));
    if (added.length > 0) {
      await notifyMentions(ctx.db, { cardId: comment.cardId, authorId: ctx.userId, body: input.body, userIds: added });
    }

    return updated;
  }),

  /// Author can always delete their own comment; an admin can delete
  /// anyone's, for moderation.
  delete: protectedProcedure.input(deleteCommentSchema).mutation(async ({ ctx, input }) => {
    const comment = await ctx.db.comment.findUnique({ where: { id: input.commentId } });
    if (!comment) {
      throw new TRPCError({ code: "NOT_FOUND" });
    }
    if (comment.authorId !== ctx.userId) {
      await assertAdmin(ctx.db, comment.organizationId, ctx.userId);
    }
    await loadWritableCard(ctx.db, comment.cardId, ctx.userId);

    await deleteComment(ctx.db, { commentId: input.commentId });
    return { ok: true };
  }),
});
