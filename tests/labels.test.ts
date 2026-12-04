import { describe, it, expect, beforeAll, afterAll } from "vitest";
import { Client } from "pg";
import { callerAs } from "./helpers/caller";
import { createTestOrg, createTestUser, addMember, deleteTestOrgs, deleteTestUsers, type TestOrg } from "./helpers/fixtures";

/// BUG-1: labels can be created, assigned and removed from a task, with
/// board-level access respected and workspace-wide edits kept to admins.
describe("labels", () => {
  const db = new Client({ connectionString: process.env.DIRECT_URL });
  const orgIds: string[] = [];
  const userIds: string[] = [];
  let org: TestOrg;
  let adminId: string;
  let editorId: string;
  let viewerId: string;
  let openBoard: string;
  let restricted: string;
  let openCard: string;
  let restrictedCard: string;

  beforeAll(async () => {
    await db.connect();
    org = await createTestOrg(db, "Labels Org");
    orgIds.push(org.id);
    adminId = (await createTestUser(db)).id;
    editorId = (await createTestUser(db)).id;
    viewerId = (await createTestUser(db)).id;
    userIds.push(adminId, editorId, viewerId);
    await addMember(db, org.id, adminId, "ADMIN");
    await addMember(db, org.id, editorId, "MEMBER");
    await addMember(db, org.id, viewerId, "MEMBER");
    const a = callerAs(adminId);
    openBoard = (await a.board.create({ organizationId: org.id, name: "Open" })).id;
    restricted = (await a.board.create({ organizationId: org.id, name: "Restricted" })).id;
    const oc = (await a.column.create({ boardId: openBoard, name: "To Do" })).id;
    const rc = (await a.column.create({ boardId: restricted, name: "To Do" })).id;
    openCard = (await a.card.create({ boardId: openBoard, columnId: oc, title: "Open task" })).id;
    restrictedCard = (await a.card.create({ boardId: restricted, columnId: rc, title: "Restricted task" })).id;
    await a.boardAccess.setMember({ boardId: restricted, userId: viewerId, role: "VIEWER" });
    await a.boardAccess.setVisibility({ boardId: restricted, visibility: "RESTRICTED" });
  });

  afterAll(async () => {
    await deleteTestOrgs(db, orgIds);
    await deleteTestUsers(db, userIds);
    await db.end();
  });

  it("an editor creates a label from a task, assigns several, and removes one", async () => {
    const e = callerAs(editorId);
    const urgent = await e.label.create({ organizationId: org.id, boardId: openBoard, name: "Urgent fix", color: "#C1440E" });
    const vendor = await e.label.create({ organizationId: org.id, boardId: openBoard, name: "Vendor", color: "#1D5C8A" });
    await e.card.setLabels({ cardId: openCard, labelIds: [urgent.id, vendor.id] });
    let card = (await e.card.listByBoard({ boardId: openBoard })).find((c) => c.id === openCard)!;
    expect(card.labels.map((l) => l.label.name).sort()).toEqual(["Urgent fix", "Vendor"]);
    await e.card.setLabels({ cardId: openCard, labelIds: [vendor.id] });
    card = (await e.card.listByBoard({ boardId: openBoard })).find((c) => c.id === openCard)!;
    expect(card.labels.map((l) => l.label.name)).toEqual(["Vendor"]);
  });

  it("creating an existing name reuses it instead of duplicating", async () => {
    const e = callerAs(editorId);
    const again = await e.label.create({ organizationId: org.id, boardId: openBoard, name: "vendor" });
    const all = await e.label.list({ organizationId: org.id });
    expect(all.filter((l) => l.name.toLowerCase() === "vendor")).toHaveLength(1);
    expect(again.name).toBe("Vendor");
  });

  it("a viewer can't create or assign labels on their board", async () => {
    const v = callerAs(viewerId);
    await expect(v.label.create({ organizationId: org.id, boardId: restricted, name: "Nope" })).rejects.toThrow(/view-only/);
    const label = (await v.label.list({ organizationId: org.id }))[0];
    await expect(v.card.setLabels({ cardId: restrictedCard, labelIds: [label.id] })).rejects.toThrow(/view-only/);
  });

  it("renaming, recolouring and deleting are for workspace admins; delete removes it from tasks", async () => {
    const label = (await callerAs(adminId).label.list({ organizationId: org.id })).find((l) => l.name === "Vendor")!;
    await expect(callerAs(editorId).label.update({ labelId: label.id, name: "X" })).rejects.toThrow(/admin/i);
    await expect(callerAs(editorId).label.delete({ labelId: label.id })).rejects.toThrow(/admin/i);
    const renamed = await callerAs(adminId).label.update({ labelId: label.id, name: "Supplier", color: "#0F7A5C" });
    expect(renamed).toMatchObject({ name: "Supplier", color: "#0F7A5C" });
    await callerAs(adminId).label.delete({ labelId: label.id });
    const card = (await callerAs(adminId).card.listByBoard({ boardId: openBoard })).find((c) => c.id === openCard)!;
    expect(card.labels).toEqual([]);
  });
});
