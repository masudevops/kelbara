import { describe, it, expect, beforeAll, afterAll } from "vitest";
import { Client } from "pg";
import { callerAs } from "./helpers/caller";
import {
  createTestOrg,
  createTestUser,
  addMember,
  deleteTestOrgs,
  deleteTestUsers,
  type TestOrg,
} from "./helpers/fixtures";

/// Covers Epic 16 (sign-off workflow): who can configure the gate and
/// name approvers, that only the approver can sign off, and that the
/// gate holds for both moves and creates.
describe("sign-off workflow", () => {
  const db = new Client({ connectionString: process.env.DIRECT_URL });
  const orgIds: string[] = [];
  const userIds: string[] = [];

  let org: TestOrg;
  let adminId: string;
  let inspectorId: string;
  let memberId: string;
  let boardId: string;
  let workColumnId: string;
  let completeColumnId: string;

  beforeAll(async () => {
    await db.connect();
    org = await createTestOrg(db, "Sign-off Org");
    orgIds.push(org.id);

    const [admin, inspector, member] = await Promise.all([createTestUser(db), createTestUser(db), createTestUser(db)]);
    adminId = admin.id;
    inspectorId = inspector.id;
    memberId = member.id;
    userIds.push(adminId, inspectorId, memberId);
    await addMember(db, org.id, adminId, "ADMIN");
    await addMember(db, org.id, inspectorId, "MEMBER");
    await addMember(db, org.id, memberId, "MEMBER");

    const caller = callerAs(adminId);
    const board = await caller.board.create({ organizationId: org.id, name: "Site" });
    boardId = board.id;
    workColumnId = (await caller.column.create({ boardId, name: "In Progress" })).id;
    completeColumnId = (await caller.column.create({ boardId, name: "Complete" })).id;
    await caller.column.update({ columnId: completeColumnId, requiresApproval: true });
  });

  afterAll(async () => {
    await deleteTestOrgs(db, orgIds);
    await deleteTestUsers(db, userIds);
    await db.end();
  });

  const moveToComplete = (userId: string, cardId: string) =>
    callerAs(userId).card.move({ cardId, columnId: completeColumnId, beforePosition: null, afterPosition: null });

  it("only admins can turn the gate on or off", async () => {
    await expect(
      callerAs(memberId).column.update({ columnId: completeColumnId, requiresApproval: false }),
    ).rejects.toMatchObject({ code: "FORBIDDEN" });
    // Renaming is still open to members — only the gate is admin-only.
    await expect(callerAs(memberId).column.update({ columnId: workColumnId, name: "Doing" })).resolves.toBeTruthy();
  });

  it("blocks moving an unapproved card into a gated column, and creating one there", async () => {
    const card = await callerAs(memberId).card.create({ boardId, columnId: workColumnId, title: "Pour slab" });
    await expect(moveToComplete(memberId, card.id)).rejects.toMatchObject({ code: "PRECONDITION_FAILED" });
    await expect(
      callerAs(adminId).card.create({ boardId, columnId: completeColumnId, title: "Sneaky" }),
    ).rejects.toMatchObject({ code: "PRECONDITION_FAILED" });
  });

  it("only admins can name an approver, and it must be a workspace member", async () => {
    const card = await callerAs(adminId).card.create({ boardId, columnId: workColumnId, title: "Frame walls" });

    await expect(
      callerAs(memberId).card.setApprover({ cardId: card.id, approverId: memberId }),
    ).rejects.toMatchObject({ code: "FORBIDDEN" });

    const outsider = await createTestUser(db);
    userIds.push(outsider.id);
    await expect(
      callerAs(adminId).card.setApprover({ cardId: card.id, approverId: outsider.id }),
    ).rejects.toMatchObject({ code: "BAD_REQUEST" });
  });

  it("only the named approver can sign off; then the card can move in", async () => {
    const card = await callerAs(adminId).card.create({ boardId, columnId: workColumnId, title: "Electrical rough-in" });
    await callerAs(adminId).card.setApprover({ cardId: card.id, approverId: inspectorId });

    // The admin who named the approver can't approve on their behalf.
    await expect(callerAs(adminId).card.approve({ cardId: card.id, approved: true })).rejects.toMatchObject({
      code: "FORBIDDEN",
    });

    await callerAs(inspectorId).card.approve({ cardId: card.id, approved: true });
    await expect(moveToComplete(memberId, card.id)).resolves.toMatchObject({ columnId: completeColumnId });

    const notifications = await callerAs(inspectorId).notification.list({ organizationId: org.id });
    expect(notifications.some((n) => n.cardId === card.id && n.type === "APPROVAL_REQUESTED")).toBe(true);

    const log = await callerAs(adminId).auditLog.listByCard({ cardId: card.id });
    expect(log.map((e) => e.action)).toEqual(expect.arrayContaining(["CARD_APPROVER_SET", "CARD_APPROVED"]));
  });

  it("changing the approver resets an existing sign-off", async () => {
    const card = await callerAs(adminId).card.create({ boardId, columnId: workColumnId, title: "Drywall" });
    await callerAs(adminId).card.setApprover({ cardId: card.id, approverId: inspectorId });
    await callerAs(inspectorId).card.approve({ cardId: card.id, approved: true });

    await callerAs(adminId).card.setApprover({ cardId: card.id, approverId: memberId });
    const updated = await callerAs(adminId).card.byId({ cardId: card.id });
    expect(updated.approvedAt).toBeNull();
    await expect(moveToComplete(adminId, card.id)).rejects.toMatchObject({ code: "PRECONDITION_FAILED" });
  });

  it("revoking keeps the card where it is but it can still be reordered there", async () => {
    const card = await callerAs(adminId).card.create({ boardId, columnId: workColumnId, title: "Final clean" });
    await callerAs(adminId).card.setApprover({ cardId: card.id, approverId: inspectorId });
    await callerAs(inspectorId).card.approve({ cardId: card.id, approved: true });
    await moveToComplete(adminId, card.id);

    await callerAs(inspectorId).card.approve({ cardId: card.id, approved: false });
    // Same-column reorder isn't "entering" the gated column.
    await expect(moveToComplete(adminId, card.id)).resolves.toMatchObject({ columnId: completeColumnId });
  });
});
