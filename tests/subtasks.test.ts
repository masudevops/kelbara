import { describe, it, expect, beforeAll, afterAll } from "vitest";
import { Client } from "pg";
import { callerAs } from "./helpers/caller";
import { createTestOrg, createTestUser, addMember, deleteTestOrgs, deleteTestUsers, type TestOrg } from "./helpers/fixtures";

/// Inline "Add sub-task" (roadmap 2.6).
describe("add sub-task", () => {
  const db = new Client({ connectionString: process.env.DIRECT_URL });
  const orgIds: string[] = [];
  const userIds: string[] = [];
  let org: TestOrg;
  let adminId: string;
  let viewerId: string;
  let boardId: string;
  let doneCol: string;
  let todoCol: string;

  beforeAll(async () => {
    await db.connect();
    org = await createTestOrg(db, "Subtask Org");
    orgIds.push(org.id);
    adminId = (await createTestUser(db)).id;
    viewerId = (await createTestUser(db)).id;
    userIds.push(adminId, viewerId);
    await addMember(db, org.id, adminId, "ADMIN");
    await addMember(db, org.id, viewerId, "MEMBER");
    const a = callerAs(adminId);
    boardId = (await a.board.create({ organizationId: org.id, name: "Fit-out" })).id;
    // A done column first: the sub-task must skip it.
    doneCol = (await a.column.create({ boardId, name: "Done" })).id;
    await a.column.update({ columnId: doneCol, category: "COMPLETED" });
    todoCol = (await a.column.create({ boardId, name: "To Do" })).id;
    await a.boardAccess.setMember({ boardId, userId: viewerId, role: "VIEWER" });
    await a.boardAccess.setVisibility({ boardId, visibility: "RESTRICTED" });
  });

  afterAll(async () => {
    await deleteTestOrgs(db, orgIds);
    await deleteTestUsers(db, userIds);
    await db.end();
  });

  it("creates a task under the parent, in the first open column, with the parent's workstream", async () => {
    const a = callerAs(adminId);
    const stream = await a.workstream.create({ boardId, name: "Joinery" });
    const parent = await a.card.create({ boardId, columnId: doneCol, title: "Kitchen units" });
    await a.card.update({ cardId: parent.id, workstreamId: stream.id });
    const child = await a.card.addSubtask({ parentCardId: parent.id, title: "Fit worktops" });
    expect(child.parentCardId).toBe(parent.id);
    expect(child.columnId).toBe(todoCol);
    expect(child.workstreamId).toBe(stream.id);
    expect(child.key).toMatch(/^[A-Z0-9]+-\d{3,}$/);
    const loaded = await a.card.byId({ cardId: parent.id });
    expect(loaded.children.map((c) => [c.key, c.title, c.column.name])).toEqual([[child.key, "Fit worktops", "To Do"]]);
  });

  it("needs edit access and a live parent", async () => {
    const a = callerAs(adminId);
    const parent = await a.card.create({ boardId, columnId: todoCol, title: "Snagging" });
    await expect(callerAs(viewerId).card.addSubtask({ parentCardId: parent.id, title: "x" })).rejects.toThrow(/view-only|FORBIDDEN/);
    await a.card.setArchived({ cardId: parent.id, archived: true });
    await expect(a.card.addSubtask({ parentCardId: parent.id, title: "x" })).rejects.toThrow(/archived/i);
  });

  it("refuses when the board has no open column", async () => {
    const a = callerAs(adminId);
    const board = (await a.board.create({ organizationId: org.id, name: "Closed only" })).id;
    const col = (await a.column.create({ boardId: board, name: "Done" })).id;
    const parent = await a.card.create({ boardId: board, columnId: col, title: "Parent" });
    await a.column.update({ columnId: col, category: "COMPLETED" });
    await expect(a.card.addSubtask({ parentCardId: parent.id, title: "x" })).rejects.toThrow(/no open column/);
  });
});
