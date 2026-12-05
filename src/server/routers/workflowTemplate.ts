import { TRPCError } from "@trpc/server";
import { router, protectedProcedure } from "../trpc";
import {
  listWorkflowTemplatesSchema,
  saveBoardAsTemplateSchema,
  deleteWorkflowTemplateSchema,
  templateUpgradeSchema,
} from "@/schemas/workflowTemplate.schema";
import {
  saveBoardAsTemplate,
  deleteWorkflowTemplate,
  specForRow,
  previewTemplateUpgrade,
  applyTemplateUpgrade,
  SYSTEM_TEMPLATES,
} from "../services/workflowTemplate.service";
import { fieldPlacements, resolveColumn, specFromTemplate, type TemplateSpec } from "../templates/plan";

/// What the board picker shows for a template (roadmap 3.6).
function galleryEntry(spec: TemplateSpec) {
  return {
    columns: spec.columns.map(resolveColumn),
    cardTypes: spec.cardTypes,
    workstreams: spec.workstreams ?? [],
    // Field name → the task types that get it.
    fields: (spec.fields ?? []).map((f) => ({
      name: f.name,
      type: f.type,
      cardTypes: fieldPlacements({ ...spec, fields: [f] }).map((p) => p.cardType),
    })),
    labels: spec.labels ?? [],
    prefix: spec.prefix ?? null,
    defaultView: spec.defaultView ?? "board",
  };
}
import { requireBoardAccess } from "../board-access";

export const workflowTemplateRouter = router({
  list: protectedProcedure.input(listWorkflowTemplatesSchema).query(({ ctx, input }) =>
    ctx.db.workflowTemplate.findMany({
      where: { organizationId: input.organizationId },
      include: {
        columns: { orderBy: { position: "asc" } },
        cardTypes: { orderBy: { position: "asc" } },
      },
      orderBy: [{ isBuiltIn: "desc" }, { createdAt: "asc" }],
    }),
  ),

  /// The board picker: current system templates, then this workspace's own
  /// (saved from boards). The workspace's seeded built-in rows are
  /// superseded by the system templates and not listed.
  gallery: protectedProcedure.input(listWorkflowTemplatesSchema).query(async ({ ctx, input }) => {
    const rows = await ctx.db.workflowTemplate.findMany({
      where: { organizationId: input.organizationId, isBuiltIn: false },
      include: { columns: { orderBy: { position: "asc" } }, cardTypes: { orderBy: { position: "asc" } } },
      orderBy: { createdAt: "asc" },
    });
    return [
      ...SYSTEM_TEMPLATES.map((t) => ({
        id: `system:${t.key}`,
        kind: "system" as const,
        key: t.key as "CONSTRUCTION" | "IT_DEV" | "GENERAL_PM",
        name: t.label,
        useCase: t.useCase ?? null,
        description: t.description,
        version: t.version,
        ...galleryEntry(specFromTemplate(t)),
      })),
      ...rows.map((row) => ({
        id: row.id,
        kind: "workspace" as const,
        key: null,
        name: row.name,
        useCase: null,
        description: row.description,
        version: null,
        ...galleryEntry(specForRow(row)),
      })),
    ];
  }),

  /// What an upgrade to the current system template would add (roadmap
  /// 3.7). Null when the board didn't come from a system template.
  upgradePreview: protectedProcedure.input(templateUpgradeSchema).query(async ({ ctx, input }) => {
    await requireBoardAccess(ctx.db, input.boardId, ctx.userId, "configure");
    return previewTemplateUpgrade(ctx.db, input.boardId);
  }),

  /// Explicit, additive upgrade: adds missing task types, workstreams,
  /// fields and labels and fills unset column categories. Nothing existing
  /// is renamed, removed or changed.
  upgradeApply: protectedProcedure.input(templateUpgradeSchema).mutation(async ({ ctx, input }) => {
    const access = await requireBoardAccess(ctx.db, input.boardId, ctx.userId, "configure");
    return applyTemplateUpgrade(ctx.db, { organizationId: access.organizationId, boardId: input.boardId, actorId: ctx.userId });
  }),

  saveFromBoard: protectedProcedure.input(saveBoardAsTemplateSchema).mutation(async ({ ctx, input }) => {
    const board = await ctx.db.board.findUnique({ where: { id: input.boardId } });
    if (!board) {
      throw new TRPCError({ code: "NOT_FOUND" });
    }
    // Saving a template copies the board's structure workspace-wide.
    await requireBoardAccess(ctx.db, board.id, ctx.userId, "configure");
    if (board.organizationId !== input.organizationId) {
      throw new TRPCError({ code: "BAD_REQUEST", message: "Templates are saved in the board's own workspace." });
    }

    return saveBoardAsTemplate(ctx.db, {
      organizationId: input.organizationId,
      boardId: input.boardId,
      actorId: ctx.userId,
      name: input.name,
      description: input.description,
    });
  }),

  delete: protectedProcedure.input(deleteWorkflowTemplateSchema).mutation(async ({ ctx, input }) => {
    const template = await ctx.db.workflowTemplate.findUnique({ where: { id: input.templateId } });
    if (!template) {
      throw new TRPCError({ code: "NOT_FOUND" });
    }

    await deleteWorkflowTemplate(ctx.db, input.templateId);
    return { ok: true };
  }),
});
