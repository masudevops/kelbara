import { describe, it, expect, beforeAll, afterAll } from "vitest";
import { Client } from "pg";
import { callerAs } from "./helpers/caller";
import { createTestOrg, createTestUser, addMember, deleteTestOrgs, deleteTestUsers, type TestOrg } from "./helpers/fixtures";

/// CSV import (roadmap 2.8): validated, all-or-nothing, board access applies.
describe("CSV import", () => {
  const db = new Client({ connectionString: process.env.DIRECT_URL });
  const orgIds: string[] = [];
  const userIds: string[] = [];
  let org: TestOrg;
  let adminId: string;
  let editorId: string;
  let viewerId: string;
  let outsiderEmail: string;
  let editorEmail: string;
  let boardId: string;
  let restricted: string;

  beforeAll(async () => {
    await db.connect();
    org = await createTestOrg(db, "Import Org");
    orgIds.push(org.id);
    const admin = await createTestUser(db);
    const editor = await createTestUser(db);
    const viewer = await createTestUser(db);
    adminId = admin.id;
    editorId = editor.id;
    viewerId = viewer.id;
    editorEmail = editor.email;
    userIds.push(adminId, editorId, viewerId);
    await addMember(db, org.id, adminId, "ADMIN");
    await addMember(db, org.id, editorId, "MEMBER");
    await addMember(db, org.id, viewerId, "MEMBER");
    outsiderEmail = viewer.email;
    const a = callerAs(adminId);
    boardId = (await a.board.create({ organizationId: org.id, name: "Kitchen Build" })).id;
    await a.column.create({ boardId, name: "To Do" });
    await a.column.create({ boardId, name: "Doing" });
    await a.cardType.create({ organizationId: org.id, boardId, name: "Inspection", color: "#8B5CF6" });
    await a.label.create({ organizationId: org.id, name: "Permit", color: "#D98324" });
    restricted = (await a.board.create({ organizationId: org.id, name: "Locked" })).id;
    await a.column.create({ boardId: restricted, name: "To Do" });
    await a.boardAccess.setMember({ boardId: restricted, userId: viewerId, role: "VIEWER" });
    await a.boardAccess.setVisibility({ boardId: restricted, visibility: "RESTRICTED" });
  });

  afterAll(async () => {
    await deleteTestOrgs(db, orgIds);
    await deleteTestUsers(db, userIds);
    await db.end();
  });

  const count = async (board: string) =>
    Number((await db.query("select count(*) from cards where board_id = $1", [board])).rows[0].count);

  it("dry run validates without writing", async () => {
    const res = await callerAs(editorId).card.importCsv({ boardId, dryRun: true, rows: [{ title: "A" }, { title: "B" }] });
    expect(res).toMatchObject({ valid: 2, errors: [], created: [] });
    expect(await count(boardId)).toBe(0);
  });

  it("imports tasks with IDs, status, type, owner, labels and dates", async () => {
    const res = await callerAs(editorId).card.importCsv({
      boardId,
      dryRun: false,
      rows: [
        { title: "Hood inspection", status: "doing", type: "Inspection", priority: "Urgent", owner: editorEmail, labels: "permit", dueDate: "2026-12-20" },
        { title: "Order sinks" },
      ],
    });
    expect(res.created.map((c) => c.key.replace(/^[A-Z0-9]+-/, ""))).toEqual(["001", "002"]);
    const first = await callerAs(adminId).card.byId({ cardId: res.created[0].id });
    expect(first).toMatchObject({ title: "Hood inspection", priority: "URGENT", ownerId: editorId });
    expect(first.column.name).toBe("Doing");
    expect(first.cardType?.name).toBe("Inspection");
    expect(first.labels.map((l) => l.label.name)).toEqual(["Permit"]);
    expect(first.assignees.map((x) => x.user?.id)).toEqual([editorId]);
    expect(first.dueDate?.toISOString()).toBe("2026-12-20T00:00:00.000Z");
    const audit = await db.query("select metadata from audit_logs where card_id = $1 and action = 'CARD_CREATED'", [first.id]);
    expect(audit.rows[0].metadata).toEqual({ source: "csv-import" });
  });

  it("any error means nothing is imported", async () => {
    const before = await count(boardId);
    const res = await callerAs(editorId).card.importCsv({
      boardId,
      dryRun: false,
      rows: [{ title: "Fine" }, { title: "Bad", labels: "Brand new label" }],
    });
    expect(res.created).toEqual([]);
    expect(res.errors).toEqual([{ row: 2, message: expect.stringMatching(/Label "Brand new label" doesn't exist/) }]);
    expect(await count(boardId)).toBe(before);
    expect((await db.query("select count(*) from labels where organization_id = $1", [org.id])).rows[0].count).toBe("1");
  });

  it("people who can't see the board can't be named, and viewers can't import", async () => {
    const res = await callerAs(adminId).card.importCsv({
      boardId: restricted,
      dryRun: true,
      rows: [{ title: "x", owner: editorEmail }],
    });
    expect(res.errors[0].message).toMatch(/isn't a member who can see this board/);
    await expect(
      callerAs(viewerId).card.importCsv({ boardId: restricted, dryRun: true, rows: [{ title: "x" }] }),
    ).rejects.toThrow(/view-only/);
    expect(outsiderEmail).toBeTruthy();
  });

  it("caps an import at 200 rows", async () => {
    await expect(
      callerAs(editorId).card.importCsv({ boardId, dryRun: true, rows: Array.from({ length: 201 }, () => ({ title: "x" })) }),
    ).rejects.toThrow(/200/);
  });
});
