import type { Prisma } from "@prisma/client";
import { TRPCError } from "@trpc/server";
import { generateKeyBetween, generateNKeysBetween } from "fractional-indexing";
import { BUILT_IN_TEMPLATES, SYSTEM_TEMPLATES, type BuiltInTemplateKey } from "../templates";
import {
  fieldPlacements,
  planUpgrade,
  resolveColumn,
  specFromTemplate,
  templateSpecSchema,
  type BoardState,
  type TemplateSpec,
  type UpgradePlan,
} from "../templates/plan";

/// Seeds each org with its own copy of the built-in templates at
/// org-creation time (see organization.service.ts). Since roadmap 3.1 the
/// board picker offers the current system templates straight from code
/// (src/server/templates), so these rows only back API callers that still
/// pass a built-in templateId. Idempotent (skips a key that's already
/// seeded). Existing rows are never rewritten.
export async function seedBuiltInTemplates(db: Prisma.TransactionClient, organizationId: string) {
  for (const [key, template] of Object.entries(BUILT_IN_TEMPLATES)) {
    const existing = await db.workflowTemplate.findFirst({ where: { organizationId, key } });
    if (existing) continue;

    await db.workflowTemplate.create({
      data: {
        organizationId,
        key,
        name: template.label,
        description: template.description,
        isBuiltIn: true,
        spec: specFromTemplate(template),
        columns: {
          create: template.columns.map((col, i) => {
            const c = resolveColumn(col);
            return {
              organizationId,
              name: c.name,
              position: i,
              isDoneColumn: c.isDoneColumn,
              isBlockedColumn: c.isBlockedColumn,
              requiresApproval: c.requiresApproval,
            };
          }),
        },
        cardTypes: {
          create: template.cardTypes.map((cardType, i) => ({
            organizationId,
            name: cardType.name,
            color: cardType.color,
            isDefault: cardType.isDefault ?? false,
            position: i,
          })),
        },
      },
    });
  }
}

type TemplateRow = Prisma.WorkflowTemplateGetPayload<{ include: { columns: true; cardTypes: true } }>;

/// A stored template as a spec: its JSON when it has one, otherwise the
/// columns and card types tables (templates saved before roadmap 3.1).
export function specForRow(row: TemplateRow): TemplateSpec {
  const parsed = row.spec ? templateSpecSchema.safeParse(row.spec) : null;
  if (parsed?.success) return parsed.data;
  return {
    columns: [...row.columns]
      .sort((a, b) => a.position - b.position)
      .map((c) => ({
        name: c.name,
        isDoneColumn: c.isDoneColumn,
        isBlockedColumn: c.isBlockedColumn,
        requiresApproval: c.requiresApproval,
      })),
    cardTypes: [...row.cardTypes]
      .sort((a, b) => a.position - b.position)
      .map((t) => ({ name: t.name, color: t.color, isDefault: t.isDefault })),
  };
}

/// Creates a new board's setup from a spec: columns (with categories),
/// task types, workstreams, custom fields and missing workspace labels.
export async function applyTemplateSpec(
  db: Prisma.TransactionClient,
  params: { organizationId: string; boardId: string; spec: TemplateSpec },
) {
  const { organizationId, boardId, spec } = params;
  if (spec.columns.length > 0) {
    const positions = generateNKeysBetween(null, null, spec.columns.length);
    await db.column.createMany({
      data: spec.columns.map((col, i) => {
        const c = resolveColumn(col);
        return {
          organizationId,
          boardId,
          name: c.name,
          position: positions[i],
          category: c.category,
          isDoneColumn: c.isDoneColumn,
          isBlockedColumn: c.isBlockedColumn,
          requiresApproval: c.requiresApproval,
        };
      }),
    });
  }
  await addSetup(db, {
    organizationId,
    boardId,
    cardTypes: spec.cardTypes,
    workstreams: spec.workstreams ?? [],
    fields: fieldPlacements(spec),
    labels: spec.labels ?? [],
  });
}

/// Adds task types, workstreams, fields and labels that don't exist yet
/// (matched by name, ignoring case). Shared by board creation and upgrades,
/// so neither can duplicate anything.
async function addSetup(
  db: Prisma.TransactionClient,
  params: {
    organizationId: string;
    boardId: string;
    cardTypes: TemplateSpec["cardTypes"];
    workstreams: NonNullable<TemplateSpec["workstreams"]>;
    fields: UpgradePlan["fields"];
    labels: NonNullable<TemplateSpec["labels"]>;
  },
) {
  const { organizationId, boardId } = params;
  const types = await db.cardType.findMany({ where: { boardId }, select: { id: true, name: true, isDefault: true } });
  const typeId = (n: string) => types.find((t) => t.name.toLowerCase() === n.toLowerCase())?.id;
  const hasDefault = types.some((t) => t.isDefault);
  for (const cardType of params.cardTypes) {
    if (typeId(cardType.name)) continue;
    const created = await db.cardType.create({
      data: {
        organizationId,
        boardId,
        name: cardType.name,
        color: cardType.color,
        // Never a second default on a board that already has one.
        isDefault: !hasDefault && !!cardType.isDefault,
      },
      select: { id: true, name: true, isDefault: true },
    });
    types.push(created);
  }

  const streams = await db.workstream.findMany({ where: { boardId }, select: { name: true, position: true } });
  let position = Math.max(-1, ...streams.map((w) => w.position));
  for (const w of params.workstreams) {
    if (streams.some((s) => s.name.toLowerCase() === w.name.toLowerCase())) continue;
    position += 1;
    await db.workstream.create({ data: { organizationId, boardId, name: w.name, color: w.color, position } });
    streams.push({ name: w.name, position });
  }

  for (const { cardType, field } of params.fields) {
    const id = typeId(cardType);
    if (!id) continue;
    const existing = await db.customFieldDefinition.findMany({
      where: { cardTypeId: id },
      select: { name: true, position: true },
      orderBy: { position: "asc" },
    });
    if (existing.some((f) => f.name.toLowerCase() === field.name.toLowerCase())) continue;
    await db.customFieldDefinition.create({
      data: {
        organizationId,
        boardId,
        cardTypeId: id,
        name: field.name,
        fieldType: field.type,
        options: field.type === "SELECT" ? (field.options ?? []) : undefined,
        position: generateKeyBetween(existing.at(-1)?.position ?? null, null),
      },
    });
  }

  for (const label of params.labels) {
    const existing = await db.label.findFirst({
      where: { organizationId, name: { equals: label.name, mode: "insensitive" } },
      select: { id: true },
    });
    if (!existing) await db.label.create({ data: { organizationId, name: label.name, color: label.color } });
  }
}

/// Applies a stored template (built-in row or one saved from a board) to a
/// new board. Kept for API callers that pass a templateId.
export async function applyWorkflowTemplate(
  db: Prisma.TransactionClient,
  params: { organizationId: string; boardId: string; templateId: string },
) {
  const template = await loadTemplateRow(db, params.templateId);
  await applyTemplateSpec(db, { organizationId: params.organizationId, boardId: params.boardId, spec: specForRow(template) });
  return template;
}

export async function loadTemplateRow(db: Prisma.TransactionClient, templateId: string) {
  const template = await db.workflowTemplate.findUnique({
    where: { id: templateId },
    include: { columns: { orderBy: { position: "asc" } }, cardTypes: { orderBy: { position: "asc" } } },
  });
  if (!template) throw new TRPCError({ code: "NOT_FOUND", message: "Template not found." });
  return template;
}

/// "Save this board as a template" — a one-time snapshot of the board's
/// columns (with categories and sign-off), task types, workstreams and
/// text/number/select fields. Later changes to either never affect the
/// other. The columns/cardTypes tables are written too, for older readers.
export async function saveBoardAsTemplate(
  db: Prisma.TransactionClient,
  params: {
    organizationId: string;
    boardId: string;
    actorId: string;
    name: string;
    description?: string;
  },
) {
  const [columns, cardTypes, workstreams, fields] = await Promise.all([
    db.column.findMany({ where: { boardId: params.boardId }, orderBy: { position: "asc" } }),
    db.cardType.findMany({ where: { boardId: params.boardId }, orderBy: { createdAt: "asc" } }),
    db.workstream.findMany({ where: { boardId: params.boardId }, orderBy: [{ position: "asc" }, { createdAt: "asc" }] }),
    db.customFieldDefinition.findMany({ where: { boardId: params.boardId }, orderBy: { position: "asc" } }),
  ]);

  // One field entry per (name, type, options), listing the task types that
  // have it. Formula and rollup fields reference other fields by id, so
  // they aren't carried over.
  const typeName = new Map(cardTypes.map((t) => [t.id, t.name]));
  const grouped = new Map<string, NonNullable<TemplateSpec["fields"]>[number]>();
  for (const f of fields) {
    if (f.fieldType !== "TEXT" && f.fieldType !== "NUMBER" && f.fieldType !== "SELECT") continue;
    const options = f.fieldType === "SELECT" && Array.isArray(f.options) ? (f.options as string[]) : undefined;
    const k = JSON.stringify([f.name, f.fieldType, options ?? null]);
    const entry = grouped.get(k) ?? { name: f.name, type: f.fieldType, options, cardTypes: [] };
    const t = typeName.get(f.cardTypeId);
    if (t && !entry.cardTypes!.includes(t)) entry.cardTypes!.push(t);
    grouped.set(k, entry);
  }

  const spec: TemplateSpec = {
    columns: columns.map((c) => ({
      name: c.name,
      category: c.category,
      isDoneColumn: c.isDoneColumn,
      isBlockedColumn: c.isBlockedColumn,
      requiresApproval: c.requiresApproval,
    })),
    cardTypes: cardTypes.map((t) => ({ name: t.name, color: t.color, isDefault: t.isDefault })),
    workstreams: workstreams.map((w) => ({ name: w.name, color: w.color })),
    fields: [...grouped.values()],
  };

  return db.workflowTemplate.create({
    data: {
      organizationId: params.organizationId,
      name: params.name,
      description: params.description,
      isBuiltIn: false,
      createdById: params.actorId,
      spec,
      columns: {
        create: columns.map((col, i) => ({
          organizationId: params.organizationId,
          name: col.name,
          position: i,
          isDoneColumn: col.isDoneColumn,
          isBlockedColumn: col.isBlockedColumn,
          requiresApproval: col.requiresApproval,
        })),
      },
      cardTypes: {
        create: cardTypes.map((cardType, i) => ({
          organizationId: params.organizationId,
          name: cardType.name,
          color: cardType.color,
          isDefault: cardType.isDefault,
          position: i,
        })),
      },
    },
  });
}

export async function deleteWorkflowTemplate(db: Prisma.TransactionClient, templateId: string) {
  await db.workflowTemplate.delete({ where: { id: templateId } });
}

// ── Upgrades (roadmap 3.7) ──────────────────────────────────────────────

/// The system template a board started from, and from which version.
/// Boards made from a workspace's built-in row count as that template's
/// v1 unless they recorded a version.
export async function boardTemplateOrigin(db: Prisma.TransactionClient, boardId: string) {
  const board = await db.board.findUnique({
    where: { id: boardId },
    select: { templateKey: true, templateVersion: true, sourceTemplate: { select: { key: true, isBuiltIn: true } } },
  });
  if (!board) throw new TRPCError({ code: "NOT_FOUND" });
  const key = board.templateKey ?? (board.sourceTemplate?.isBuiltIn ? board.sourceTemplate.key : null);
  const template = key && key in BUILT_IN_TEMPLATES ? BUILT_IN_TEMPLATES[key as BuiltInTemplateKey] : null;
  return template ? { template, version: board.templateVersion ?? 1 } : null;
}

export async function loadBoardState(db: Prisma.TransactionClient, boardId: string): Promise<BoardState> {
  const board = await db.board.findUniqueOrThrow({ where: { id: boardId }, select: { organizationId: true } });
  const [columns, cardTypes, workstreams, fields, labels] = await Promise.all([
    db.column.findMany({
      where: { boardId },
      orderBy: { position: "asc" },
      select: { id: true, name: true, category: true, isDoneColumn: true },
    }),
    db.cardType.findMany({ where: { boardId }, select: { id: true, name: true } }),
    db.workstream.findMany({ where: { boardId }, select: { name: true } }),
    db.customFieldDefinition.findMany({ where: { boardId }, select: { cardTypeId: true, name: true } }),
    db.label.findMany({ where: { organizationId: board.organizationId }, select: { name: true } }),
  ]);
  return { columns, cardTypes, workstreams, fields, labels };
}

export async function previewTemplateUpgrade(db: Prisma.TransactionClient, boardId: string) {
  const origin = await boardTemplateOrigin(db, boardId);
  if (!origin) return null;
  const plan = planUpgrade(specFromTemplate(origin.template), await loadBoardState(db, boardId));
  return {
    key: origin.template.key,
    label: origin.template.label,
    boardVersion: origin.version,
    latestVersion: origin.template.version,
    plan,
  };
}

/// Applies the additive upgrade, then records the new version. Re-planned
/// inside the transaction, so it only ever adds what's still missing.
export async function applyTemplateUpgrade(
  db: Prisma.TransactionClient,
  params: { organizationId: string; boardId: string; actorId: string },
) {
  const preview = await previewTemplateUpgrade(db, params.boardId);
  if (!preview) throw new TRPCError({ code: "BAD_REQUEST", message: "This board wasn't created from a system template." });
  const { plan } = preview;
  await addSetup(db, {
    organizationId: params.organizationId,
    boardId: params.boardId,
    cardTypes: plan.cardTypes,
    workstreams: plan.workstreams,
    fields: plan.fields,
    labels: plan.labels,
  });
  for (const c of plan.categories) {
    // Only ever fills an unset category; never changes the done flag.
    await db.column.updateMany({ where: { id: c.columnId, category: null }, data: { category: c.category } });
  }
  await db.board.update({
    where: { id: params.boardId },
    data: { templateKey: preview.key, templateVersion: preview.latestVersion },
  });
  return preview;
}

export { SYSTEM_TEMPLATES };
