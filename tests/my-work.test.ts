import { describe, it, expect, beforeAll, afterAll } from "vitest";
import { Client } from "pg";
import { callerAs } from "./helpers/caller";
import { createTestOrg, createTestUser, addMember, deleteTestOrgs, deleteTestUsers, type TestOrg } from "./helpers/fixtures";

/// My Work sections (roadmap 2.7): the data behind them.
describe("my work", () => {
  const db = new Client({ connectionString: process.env.DIRECT_URL });
  const orgIds: string[] = [];
  const userIds: string[] = [];
  let org: TestOrg;
  let adminId: string;
  let reviewerId: string;
  let boardId: string;
  let todoCol: string;
  let doneCol: string;

  beforeAll(async () => {
    await db.connect();
    org = await createTestOrg(db, "My Work Org");
    orgIds.push(org.id);
    adminId = (await createTestUser(db)).id;
    reviewerId = (await createTestUser(db)).id;
    userIds.push(adminId, reviewerId);
    await addMember(db, org.id, adminId, "ADMIN");
    await addMember(db, org.id, reviewerId, "MEMBER");
    const a = callerAs(adminId);
    boardId = (await a.board.create({ organizationId: org.id, name: "Handover" })).id;
    todoCol = (await a.column.create({ boardId, name: "To Do" })).id;
    doneCol = (await a.column.create({ boardId, name: "Done" })).id;
    await a.column.update({ columnId: doneCol, category: "COMPLETED" });
  });

  afterAll(async () => {
    await deleteTestOrgs(db, orgIds);
    await deleteTestUsers(db, userIds);
    await db.end();
  });

  it("includes sign-off requests for the approver, even when not assigned, until approved", async () => {
    const a = callerAs(adminId);
    const card = await a.card.create({ boardId, columnId: todoCol, title: "Snag list" });
    await a.card.setApprover({ cardId: card.id, approverId: reviewerId });
    const r = callerAs(reviewerId);
    const row = (await r.card.listAssignedToMe({ organizationId: org.id })).find((c) => c.id === card.id);
    expect(row).toMatchObject({ awaitingMySignoff: true, isAssignee: false, isOwner: false });
    await r.card.approve({ cardId: card.id, approved: true });
    expect((await r.card.listAssignedToMe({ organizationId: org.id })).map((c) => c.id)).not.toContain(card.id);
  });

  it("marks assignee tasks and dates completion from the move into the closed column", async () => {
    const a = callerAs(adminId);
    const card = await a.card.create({ boardId, columnId: todoCol, title: "Keys handed over" });
    await a.card.setAssignees({ cardId: card.id, assignees: [{ userId: adminId }] });
    let row = (await a.card.listAssignedToMe({ organizationId: org.id })).find((c) => c.id === card.id)!;
    expect(row).toMatchObject({ isAssignee: true, awaitingMySignoff: false, completedAt: null });
    const before = Date.now();
    await a.card.move({ cardId: card.id, columnId: doneCol, beforePosition: null, afterPosition: null });
    row = (await a.card.listAssignedToMe({ organizationId: org.id })).find((c) => c.id === card.id)!;
    expect(row.column.category).toBe("COMPLETED");
    expect(new Date(row.completedAt!).getTime()).toBeGreaterThanOrEqual(before - 5000);
  });
});
