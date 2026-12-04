import { describe, it, expect, beforeAll, afterAll } from "vitest";
import { Client } from "pg";
import { callerAs } from "./helpers/caller";
import { createTestOrg, createTestUser, addMember, deleteTestOrgs, deleteTestUsers, type TestOrg } from "./helpers/fixtures";

/// Workflow categories (roadmap 2.3): standard meaning per column, whatever
/// it is called; completion leaves cancelled tasks out; uncategorised
/// boards keep their old figures.
describe("workflow categories", () => {
  const db = new Client({ connectionString: process.env.DIRECT_URL });
  const orgIds: string[] = [];
  const userIds: string[] = [];
  const today = new Date().toISOString().slice(0, 10);
  let org: TestOrg;
  let adminId: string;
  let memberId: string;
  let viewerId: string;
  let boardId: string;
  const col: Record<string, string> = {};

  beforeAll(async () => {
    await db.connect();
    org = await createTestOrg(db, "Workflow Org");
    orgIds.push(org.id);
    adminId = (await createTestUser(db)).id;
    memberId = (await createTestUser(db)).id;
    viewerId = (await createTestUser(db)).id;
    userIds.push(adminId, memberId, viewerId);
    await addMember(db, org.id, adminId, "ADMIN");
    await addMember(db, org.id, memberId, "MEMBER");
    await addMember(db, org.id, viewerId, "MEMBER");
    const a = callerAs(adminId);
    boardId = (await a.board.create({ organizationId: org.id, name: "Fit-out" })).id;
    for (const name of ["Queue", "On it", "Checking", "Shipped", "Dropped"]) {
      col[name] = (await a.column.create({ boardId, name })).id;
    }
    await a.column.update({ columnId: col.Shipped, isDoneColumn: true });
    const add = (column: string, n: number) =>
      Promise.all(Array.from({ length: n }, (_, i) => a.card.create({ boardId, columnId: col[column], title: `${column} ${i}` })));
    await add("Queue", 2);
    await add("On it", 3);
    await add("Checking", 1);
    await add("Shipped", 2);
    await add("Dropped", 2);
  });

  afterAll(async () => {
    await deleteTestOrgs(db, orgIds);
    await deleteTestUsers(db, userIds);
    await db.end();
  });

  const board = async () =>
    (await callerAs(adminId).dashboard.overview({ organizationId: org.id, today })).boards.find((b) => b.id === boardId)!;

  it("before categorising, figures are exactly as before", async () => {
    expect(await board()).toMatchObject({ total: 10, open: 8, completed: 2, cancelled: 0, notStarted: 0, inProgress: 0 });
  });

  it("categories drive the stage breakdown and completion; names stay", async () => {
    const a = callerAs(adminId);
    await a.column.update({ columnId: col.Queue, category: "NOT_STARTED" });
    await a.column.update({ columnId: col["On it"], category: "IN_PROGRESS" });
    await a.column.update({ columnId: col.Checking, category: "IN_REVIEW" });
    const dropped = await a.column.update({ columnId: col.Dropped, category: "CANCELLED" });
    expect(dropped).toMatchObject({ name: "Dropped", isDoneColumn: true, category: "CANCELLED" });
    expect(await board()).toMatchObject({
      total: 10,
      open: 6,
      completed: 2,
      cancelled: 2,
      notStarted: 2,
      inProgress: 3,
      inReview: 1,
    });
  });

  it("cancelled tasks aren't open, so they're never overdue", async () => {
    const card = await callerAs(adminId).card.create({ boardId, columnId: col.Dropped, title: "Old" });
    await callerAs(adminId).card.update({ cardId: card.id, dueDate: "2020-01-01T00:00:00.000Z" });
    expect((await board()).overdue).toBe(0);
  });

  it("the legacy done toggle stays consistent with the category", async () => {
    const a = callerAs(adminId);
    expect(await a.column.update({ columnId: col.Dropped, isDoneColumn: false })).toMatchObject({
      isDoneColumn: false,
      category: null,
    });
    expect(await a.column.update({ columnId: col.Dropped, isDoneColumn: true })).toMatchObject({
      isDoneColumn: true,
      category: "COMPLETED",
    });
  });

  it("only people who can configure the board can change categories", async () => {
    const a = callerAs(adminId);
    const restricted = (await a.board.create({ organizationId: org.id, name: "Locked" })).id;
    const c = (await a.column.create({ boardId: restricted, name: "Doing" })).id;
    await a.boardAccess.setMember({ boardId: restricted, userId: viewerId, role: "VIEWER" });
    await a.boardAccess.setVisibility({ boardId: restricted, visibility: "RESTRICTED" });
    await expect(callerAs(viewerId).column.update({ columnId: c, category: "IN_PROGRESS" })).rejects.toThrow();
    await expect(callerAs(memberId).column.update({ columnId: c, category: "IN_PROGRESS" })).rejects.toThrow();
  });
});
