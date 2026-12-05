import { Prisma, type PrismaClient } from "@prisma/client";
import { TRPCError } from "@trpc/server";
import { applyTemplateSpec, loadTemplateRow, specForRow } from "./workflowTemplate.service";
import { writeAuditLog } from "./audit.service";
import { BUILT_IN_TEMPLATES, type BuiltInTemplateKey } from "../templates";
import { applyChoices, specFromTemplate, type TemplateChoices, type TemplateSpec } from "../templates/plan";

/// The prefix a new board would get from `hint` (a template prefix or a
/// name): unique across the workspace, including boards the caller can't
/// see (app.suggest_board_prefix, RLS 018).
export async function suggestBoardPrefix(db: Prisma.TransactionClient, organizationId: string, hint: string) {
  const [row] = await db.$queryRaw<{ prefix: string }[]>`select app.suggest_board_prefix(${organizationId}, ${hint}) as prefix`;
  return row.prefix;
}

export async function createBoard(
  db: Prisma.TransactionClient,
  params: {
    organizationId: string;
    actorId: string;
    name: string;
    description?: string;
    /// A workspace template row.
    templateId?: string;
    /// A system template, at its current version (roadmap 3.1).
    templateKey?: BuiltInTemplateKey;
    choices?: TemplateChoices;
    keyPrefix?: string;
  },
) {
  if (params.templateId && params.templateKey) {
    throw new TRPCError({ code: "BAD_REQUEST", message: "Pick one template." });
  }
  let spec: TemplateSpec | null = null;
  let origin: { templateKey?: string; templateVersion?: number; sourceTemplateId?: string } = {};
  if (params.templateKey) {
    const template = BUILT_IN_TEMPLATES[params.templateKey];
    spec = specFromTemplate(template);
    origin = { templateKey: template.key, templateVersion: template.version };
  } else if (params.templateId) {
    const row = await loadTemplateRow(db, params.templateId);
    if (row.organizationId !== params.organizationId) throw new TRPCError({ code: "NOT_FOUND", message: "Template not found." });
    spec = specForRow(row);
    origin = { sourceTemplateId: row.id };
    // A workspace's seeded built-in row with the full spec is that template's current version.
    if (row.isBuiltIn && row.key && row.spec && row.key in BUILT_IN_TEMPLATES) {
      origin = { ...origin, templateKey: row.key, templateVersion: BUILT_IN_TEMPLATES[row.key as BuiltInTemplateKey].version };
    }
  }
  if (spec) spec = applyChoices(spec, params.choices);

  // An explicit prefix must be free as typed; a template's is made unique;
  // otherwise the database derives one from the name.
  let keyPrefix: string | undefined;
  if (params.keyPrefix) {
    const free = await suggestBoardPrefix(db, params.organizationId, params.keyPrefix);
    if (free !== params.keyPrefix) {
      throw new TRPCError({
        code: "BAD_REQUEST",
        message: `${params.keyPrefix} is already used in this workspace. Try ${free}.`,
      });
    }
    keyPrefix = free;
  } else if (spec?.prefix) {
    keyPrefix = await suggestBoardPrefix(db, params.organizationId, spec.prefix);
  }

  let board;
  try {
    board = await db.board.create({
      data: {
        organizationId: params.organizationId,
        name: params.name,
        description: params.description,
        keyPrefix,
        ...origin,
      },
    });
  } catch (err) {
    if (err instanceof Prisma.PrismaClientKnownRequestError && err.code === "P2002") {
      throw new TRPCError({ code: "CONFLICT", message: "That task ID prefix was just taken. Try again." });
    }
    throw err;
  }

  if (spec) {
    await applyTemplateSpec(db, { organizationId: params.organizationId, boardId: board.id, spec });
  }

  await writeAuditLog(db, {
    organizationId: params.organizationId,
    actorId: params.actorId,
    action: "BOARD_CREATED",
    entityType: "board",
    entityId: board.id,
    boardId: board.id,
    ...(origin.templateKey ? { metadata: { template: origin.templateKey, version: origin.templateVersion } } : {}),
  });

  return { ...board, defaultView: spec?.defaultView ?? "board" };
}

/// createBoard for privileged scripts (prisma/seed.ts, QA provisioning)
/// that connect without a request: runs it with the actor as the RLS user,
/// so app.suggest_board_prefix's membership check sees a real member.
export async function createBoardAsActor(db: PrismaClient, params: Parameters<typeof createBoard>[1]) {
  return db.$transaction(
    async (tx) => {
      await tx.$executeRaw`select set_config('request.jwt.claim.sub', ${params.actorId}, true)`;
      return createBoard(tx, params);
    },
    { timeout: 20_000 },
  );
}

export async function archiveBoard(
  db: Prisma.TransactionClient,
  params: { organizationId: string; actorId: string; boardId: string },
) {
  const board = await db.board.update({
    where: { id: params.boardId },
    data: { archivedAt: new Date() },
  });

  await writeAuditLog(db, {
    organizationId: params.organizationId,
    actorId: params.actorId,
    action: "BOARD_DELETED",
    entityType: "board",
    entityId: board.id,
    boardId: board.id,
  });

  return board;
}
