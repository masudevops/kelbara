import { describe, it, expect, beforeAll, afterAll } from "vitest";
import { Client } from "pg";
import { callerAs } from "./helpers/caller";
import { createTestUser, deleteTestOrgs, deleteTestUsers } from "./helpers/fixtures";

/// New cards get the board's default card type ("Task" on the built-in
/// templates) when none is chosen.
describe("default card type", () => {
  const db = new Client({ connectionString: process.env.DIRECT_URL });
  const orgIds: string[] = [];
  const userIds: string[] = [];
  let userId: string;
  let organizationId: string;

  beforeAll(async () => {
    await db.connect();
    const user = await createTestUser(db);
    userId = user.id;
    userIds.push(userId);
    // organization.create (not the raw fixture) so built-in templates are seeded.
    const org = await callerAs(userId).organization.create({ name: `Default Type ${Date.now()}` });
    organizationId = org.id;
    orgIds.push(org.id);
  });

  afterAll(async () => {
    await deleteTestOrgs(db, orgIds);
    await deleteTestUsers(db, userIds);
    await db.end();
  });

  it("a card on a template board defaults to Task, but an explicit type wins", async () => {
    const caller = callerAs(userId);
    const templates = await caller.workflowTemplate.list({ organizationId });
    const construction = templates.find((t) => t.key === "CONSTRUCTION")!;
    const board = await caller.board.create({ organizationId, name: "Site", templateId: construction.id });
    const full = await caller.board.byId({ boardId: board.id });
    const columnId = full.columns[0].id;

    const card = await caller.card.create({ boardId: board.id, columnId, title: "No type chosen" });
    expect((await caller.card.byId({ cardId: card.id })).cardType?.name).toBe("Task");

    const types = await caller.cardType.list({ boardId: board.id });
    const inspection = types.find((t) => t.name === "Inspection")!;
    const typed = await caller.card.create({ boardId: board.id, columnId, title: "Typed", cardTypeId: inspection.id });
    expect((await caller.card.byId({ cardId: typed.id })).cardType?.name).toBe("Inspection");
  });

  it("a blank board has no default, unless it has a type named Task", async () => {
    const caller = callerAs(userId);
    const board = await caller.board.create({ organizationId, name: "Blank" });
    const columnId = (await caller.column.create({ boardId: board.id, name: "To Do" })).id;

    const untyped = await caller.card.create({ boardId: board.id, columnId, title: "Nothing to default to" });
    expect((await caller.card.byId({ cardId: untyped.id })).cardTypeId).toBeNull();

    await caller.cardType.create({ organizationId, boardId: board.id, name: "task", color: "#6B7280" });
    const defaulted = await caller.card.create({ boardId: board.id, columnId, title: "Falls back by name" });
    expect((await caller.card.byId({ cardId: defaulted.id })).cardType?.name).toBe("task");
  });
});
