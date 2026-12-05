import { describe, it, expect, beforeAll, afterAll } from "vitest";
import { Client } from "pg";
import { PrismaClient } from "@prisma/client";
import { createBoard, createBoardAsActor } from "../src/server/services/board.service";
import { callerAs } from "./helpers/caller";
import { createTestOrg, createTestUser, addMember, deleteTestOrgs, deleteTestUsers, type TestOrg } from "./helpers/fixtures";

/// Board templates v2 (roadmap 3.1–3.7), end to end through the API.
describe("board templates", () => {
  const db = new Client({ connectionString: process.env.DIRECT_URL });
  const orgIds: string[] = [];
  const userIds: string[] = [];
  let org: TestOrg;
  let adminId: string;
  let memberId: string;

  beforeAll(async () => {
    await db.connect();
    org = await createTestOrg(db, "Template Org");
    orgIds.push(org.id);
    adminId = (await createTestUser(db)).id;
    memberId = (await createTestUser(db)).id;
    userIds.push(adminId, memberId);
    await addMember(db, org.id, adminId, "ADMIN");
    await addMember(db, org.id, memberId, "MEMBER");
  });

  afterAll(async () => {
    await deleteTestOrgs(db, orgIds);
    await deleteTestUsers(db, userIds);
    await db.end();
  });

  const a = () => callerAs(adminId);

  it("the gallery lists the system templates first, with previews", async () => {
    const gallery = await a().workflowTemplate.gallery({ organizationId: org.id });
    expect(gallery.slice(0, 3).map((t) => t.key)).toEqual(["CONSTRUCTION", "IT_DEV", "GENERAL_PM"]);
    const con = gallery[0];
    expect(con.useCase).toBeTruthy();
    expect(con.prefix).toBe("CON");
    expect(con.workstreams.map((w) => w.name)).toContain("Electrical");
    expect(con.fields.find((f) => f.name === "Permit Reference")?.cardTypes).toEqual(["Permit"]);
  });

  for (const [key, prefix, firstColumn, extraType] of [
    ["CONSTRUCTION", "CON", "Backlog", "Punch List"],
    ["IT_DEV", "DEV", "Backlog", "Technical Debt"],
    ["GENERAL_PM", "PRJ", "To Do", "Decision"],
  ] as const) {
    it(`${key}: creates the full setup, with task IDs, fields, ownership, dependencies and My Work`, async () => {
      const board = await a().board.create({ organizationId: org.id, name: `${key} board`, templateKey: key });
      expect(board.keyPrefix).toMatch(new RegExp(`^${prefix}\\d*$`));
      expect(board.templateKey).toBe(key);
      expect(board.templateVersion).toBe(2);
      const full = await a().board.byId({ boardId: board.id });
      expect(full.columns[0].name).toBe(firstColumn);
      expect(full.columns.every((c) => c.category)).toBe(true);
      expect(full.columns.at(-1)!.isDoneColumn).toBe(true);
      const types = await a().cardType.list({ boardId: board.id });
      expect(types.map((t) => t.name)).toContain(extraType);
      expect(types.filter((t) => t.isDefault).map((t) => t.name)).toEqual(["Task"]);
      expect((await a().workstream.list({ boardId: board.id })).length).toBeGreaterThan(0);

      // A task: ID from the template prefix, default type with its fields.
      const card = await a().card.create({ boardId: board.id, columnId: full.columns[0].id, title: "First" });
      expect(card.key).toBe(`${board.keyPrefix}-001`);
      const task = types.find((t) => t.name === "Task")!;
      const defs = await a().customField.listDefinitions({ cardTypeId: task.id });
      expect(defs.length).toBeGreaterThan(0);
      await a().customField.setValue({ cardId: card.id, fieldDefinitionId: defs[0].id, value: "42" });

      // Owner + collaborator, a dependency, My Work.
      await a().card.setAssignees({ cardId: card.id, assignees: [{ userId: memberId }] });
      await a().card.setOwner({ cardId: card.id, ownerId: adminId });
      const second = await a().card.create({ boardId: board.id, columnId: full.columns[0].id, title: "Second" });
      await a().dependency.add({ cardId: second.id, otherKey: card.key, relation: "waitsOn" });
      expect((await a().dependency.list({ cardId: second.id })).waitingOn.map((d) => d.card.key)).toEqual([card.key]);
      const mine = await a().card.listAssignedToMe({ organizationId: org.id });
      expect(mine.find((c) => c.id === card.id)?.isOwner).toBe(true);
      const theirs = await callerAs(memberId).card.listAssignedToMe({ organizationId: org.id });
      expect(theirs.find((c) => c.id === card.id)?.isOwner).toBe(false);
    });
  }

  it("Construction: Complete needs sign-off; the option can turn it off", async () => {
    const gated = await a().board.create({ organizationId: org.id, name: "Gated site", templateKey: "CONSTRUCTION" });
    const cols = (await a().board.byId({ boardId: gated.id })).columns;
    expect(cols.filter((c) => c.requiresApproval).map((c) => c.name)).toEqual(["Complete"]);
    const card = await a().card.create({ boardId: gated.id, columnId: cols[0].id, title: "Pour slab" });
    await expect(
      a().card.move({ cardId: card.id, columnId: cols.at(-1)!.id, beforePosition: null, afterPosition: null }),
    ).rejects.toThrow(/sign-off|approv/i);

    const open = await a().board.create({
      organizationId: org.id,
      name: "Open site",
      templateKey: "CONSTRUCTION",
      choices: { signOff: false, workstreams: false, fields: false, labels: false },
    });
    expect((await a().board.byId({ boardId: open.id })).columns.some((c) => c.requiresApproval)).toBe(false);
    expect(await a().workstream.list({ boardId: open.id })).toEqual([]);
    const types = await a().cardType.list({ boardId: open.id });
    expect(types).toHaveLength(9);
    expect(await a().customField.listDefinitions({ cardTypeId: types[0].id })).toEqual([]);
  });

  it("prefixes: templates get a unique one, typed ones must be free, blank boards derive from the name", async () => {
    const first = await a().board.create({ organizationId: org.id, name: "Second dev", templateKey: "IT_DEV" });
    expect(first.keyPrefix).not.toBe("DEV"); // DEV was taken above
    expect(first.keyPrefix).toMatch(/^DEV\d$/);
    await expect(
      a().board.create({ organizationId: org.id, name: "Clash", templateKey: "IT_DEV", keyPrefix: "dev" }),
    ).rejects.toThrow(/DEV is already used in this workspace\. Try DEV\d/);
    const custom = await a().board.create({ organizationId: org.id, name: "Custom", keyPrefix: "mkt" });
    expect(custom.keyPrefix).toBe("MKT");
    const blank = await a().board.create({ organizationId: org.id, name: "Facilities rota" });
    expect(blank.keyPrefix).toBe("FAC");
    expect((await a().board.byId({ boardId: blank.id })).columns).toEqual([]);
    expect(await a().cardType.list({ boardId: blank.id })).toEqual([]);
    expect(await a().workstream.list({ boardId: blank.id })).toEqual([]);
    expect((await a().board.suggestPrefix({ organizationId: org.id, hint: "MKT" })).prefix).toBe("MKT2");
  });

  it("labels are added only if missing, never duplicated", async () => {
    const labels = await a().label.list({ organizationId: org.id });
    expect(labels.filter((l) => l.name.toLowerCase() === "safety")).toHaveLength(1);
    expect(labels.map((l) => l.name)).toEqual(expect.arrayContaining(["Regression", "Risk"]));
  });

  it("CSV import and the dashboard work on a template board", async () => {
    const board = await a().board.create({ organizationId: org.id, name: "Import target", templateKey: "CONSTRUCTION" });
    const res = await a().card.importCsv({
      boardId: board.id,
      dryRun: false,
      rows: [{ title: "Order switchgear", type: "Procurement", workstream: "Electrical", status: "Scheduled" }],
    });
    expect(res.errors).toEqual([]);
    const card = await a().card.byId({ cardId: res.created[0].id });
    expect([card.cardType?.name, card.workstream?.name, card.column.name]).toEqual(["Procurement", "Electrical", "Scheduled"]);
    const overview = await a().dashboard.overview({ organizationId: org.id, today: "2026-12-05" });
    const row = overview.boards.find((b) => b.id === board.id)!;
    expect(row.notStarted).toBe(1);
  });

  it("a template saved from a board carries categories, workstreams and fields", async () => {
    const source = await a().board.create({ organizationId: org.id, name: "Source", templateKey: "GENERAL_PM" });
    const saved = await a().workflowTemplate.saveFromBoard({ organizationId: org.id, boardId: source.id, name: "Our PM" });
    const entry = (await a().workflowTemplate.gallery({ organizationId: org.id })).find((t) => t.id === saved.id)!;
    expect(entry.kind).toBe("workspace");
    expect(entry.workstreams.map((w) => w.name)).toEqual(["Planning", "Execution", "Operations"]);
    expect(entry.fields.find((f) => f.name === "Deliverable Reference")?.cardTypes).toEqual(["Deliverable"]);
    const copy = await a().board.create({ organizationId: org.id, name: "Copy", templateId: saved.id });
    const cols = (await a().board.byId({ boardId: copy.id })).columns;
    expect(cols.map((c) => c.category)).toEqual(["NOT_STARTED", "IN_PROGRESS", "IN_REVIEW", "COMPLETED"]);
    expect(copy.templateKey).toBeNull(); // a workspace template, not a system one
    expect((await a().workstream.list({ boardId: copy.id })).length).toBe(3);
  });

  describe("upgrades (roadmap 3.7)", () => {
    let legacy: string;
    beforeAll(async () => {
      // A board as v1 Construction made it: no categories, fewer types.
      legacy = (await a().board.create({ organizationId: org.id, name: "Legacy site" })).id;
      const backlog = await a().column.create({ boardId: legacy, name: "Backlog" });
      const punch = await a().column.create({ boardId: legacy, name: "Punch List" });
      const done = await a().column.create({ boardId: legacy, name: "Complete" });
      await a().column.update({ columnId: done.id, isDoneColumn: true });
      await db.query("update columns set category = null where id = any($1)", [[backlog.id, punch.id, done.id]]);
      await a().cardType.create({ organizationId: org.id, boardId: legacy, name: "Task", color: "#6B7280" });
      await a().cardType.create({ organizationId: org.id, boardId: legacy, name: "Punch Item", color: "#F59E0B" });
      await db.query("update boards set template_key = 'CONSTRUCTION', template_version = null where id = $1", [legacy]);
      await a().card.create({ boardId: legacy, columnId: punch.id, title: "Existing work" });
    });

    it("previews additive changes without applying anything", async () => {
      const before = await a().cardType.list({ boardId: legacy });
      const preview = (await a().workflowTemplate.upgradePreview({ boardId: legacy }))!;
      expect(preview).toMatchObject({ key: "CONSTRUCTION", boardVersion: 1, latestVersion: 2 });
      expect(preview.plan.cardTypes.map((t) => t.name)).toContain("RFI");
      expect(preview.plan.categories.map((c) => [c.column, c.category])).toEqual([
        ["Backlog", "NOT_STARTED"],
        ["Complete", "COMPLETED"],
      ]);
      expect(preview.plan.workflowDifferences).toEqual(["Scheduled", "In Progress", "Inspection / Review"]);
      expect(await a().cardType.list({ boardId: legacy })).toEqual(before);
    });

    it("needs configure access", async () => {
      await a().boardAccess.setMember({ boardId: legacy, userId: memberId, role: "EDITOR" });
      await a().boardAccess.setVisibility({ boardId: legacy, visibility: "RESTRICTED" });
      await expect(callerAs(memberId).workflowTemplate.upgradeApply({ boardId: legacy })).rejects.toThrow(/board managers/);
      await expect(callerAs(memberId).workflowTemplate.upgradePreview({ boardId: legacy })).rejects.toThrow(/board managers/);
    });

    it("applies once, keeps everything existing, and is idempotent", async () => {
      const cardsBefore = await a().card.listByBoard({ boardId: legacy });
      const colsBefore = (await a().board.byId({ boardId: legacy })).columns;
      await a().workflowTemplate.upgradeApply({ boardId: legacy });
      await a().workflowTemplate.upgradeApply({ boardId: legacy });

      const types = (await a().cardType.list({ boardId: legacy })).map((t) => t.name);
      expect(types.filter((n) => n === "Task")).toHaveLength(1);
      expect(types).toEqual(expect.arrayContaining(["Punch Item", "Punch List", "RFI", "Change Order"]));
      const streams = await a().workstream.list({ boardId: legacy });
      expect(new Set(streams.map((w) => w.name)).size).toBe(streams.length);
      const cols = (await a().board.byId({ boardId: legacy })).columns;
      expect(cols.map((c) => [c.id, c.name, c.isDoneColumn, c.requiresApproval])).toEqual(
        colsBefore.map((c) => [c.id, c.name, c.isDoneColumn, c.requiresApproval]),
      );
      expect(cols.map((c) => c.category)).toEqual(["NOT_STARTED", null, "COMPLETED"]);
      const cardsAfter = await a().card.listByBoard({ boardId: legacy });
      expect(cardsAfter.map((c) => [c.id, c.key, c.columnId])).toEqual(cardsBefore.map((c) => [c.id, c.key, c.columnId]));
      const preview = (await a().workflowTemplate.upgradePreview({ boardId: legacy }))!;
      expect(preview.boardVersion).toBe(2);
      expect(preview.plan.cardTypes).toEqual([]);
    });

    it("boards not from a system template have nothing to upgrade", async () => {
      const blank = await a().board.create({ organizationId: org.id, name: "Plain" });
      expect(await a().workflowTemplate.upgradePreview({ boardId: blank.id })).toBeNull();
    });
  });
  // Seed and QA provisioning connect without a request; the prefix
  // function still needs to know who is asking.
  it("privileged scripts create template boards as the acting member", async () => {
    const owner = new PrismaClient({ datasourceUrl: process.env.DIRECT_URL });
    try {
      const params = { organizationId: org.id, actorId: adminId, name: "Seeded site", templateKey: "CONSTRUCTION" as const };
      await expect(createBoard(owner, params)).rejects.toThrow(/not a member/);
      const board = await createBoardAsActor(owner, params);
      expect(board.keyPrefix).toMatch(/^CON/);
    } finally {
      await owner.$disconnect();
    }
  });
});
