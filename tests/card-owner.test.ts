import { describe, it, expect, beforeAll, afterAll } from "vitest";
import { Client } from "pg";
import { callerAs } from "./helpers/caller";
import { createTestOrg, createTestUser, addMember, deleteTestOrgs, deleteTestUsers, type TestOrg } from "./helpers/fixtures";

/// Responsible owner and collaborators (roadmap 2.4).
describe("task owner", () => {
  const db = new Client({ connectionString: process.env.DIRECT_URL });
  const orgIds: string[] = [];
  const userIds: string[] = [];
  let org: TestOrg;
  let adminId: string;
  let aliceId: string;
  let bobId: string;
  let outsiderId: string;
  let boardId: string;
  let columnId: string;
  let restricted: string;
  let restrictedCol: string;

  beforeAll(async () => {
    await db.connect();
    org = await createTestOrg(db, "Owner Org");
    orgIds.push(org.id);
    adminId = (await createTestUser(db)).id;
    aliceId = (await createTestUser(db)).id;
    bobId = (await createTestUser(db)).id;
    outsiderId = (await createTestUser(db)).id;
    userIds.push(adminId, aliceId, bobId, outsiderId);
    await addMember(db, org.id, adminId, "ADMIN");
    await addMember(db, org.id, aliceId, "MEMBER");
    await addMember(db, org.id, bobId, "MEMBER");
    const a = callerAs(adminId);
    boardId = (await a.board.create({ organizationId: org.id, name: "Ops" })).id;
    columnId = (await a.column.create({ boardId, name: "To Do" })).id;
    restricted = (await a.board.create({ organizationId: org.id, name: "Private" })).id;
    restrictedCol = (await a.column.create({ boardId: restricted, name: "To Do" })).id;
    await a.boardAccess.setMember({ boardId: restricted, userId: aliceId, role: "EDITOR" });
    await a.boardAccess.setVisibility({ boardId: restricted, visibility: "RESTRICTED" });
  });

  afterAll(async () => {
    await deleteTestOrgs(db, orgIds);
    await deleteTestUsers(db, userIds);
    await db.end();
  });

  const load = async (cardId: string) => callerAs(adminId).card.byId({ cardId });

  it("making someone owner also assigns them; collaborators stay", async () => {
    const a = callerAs(aliceId);
    const card = await a.card.create({ boardId, columnId, title: "Order stock" });
    await a.card.setAssignees({ cardId: card.id, assignees: [{ userId: aliceId }] });
    await a.card.setOwner({ cardId: card.id, ownerId: bobId });
    const loaded = await load(card.id);
    expect(loaded.owner?.id).toBe(bobId);
    expect(loaded.assignees.map((x) => x.user?.id).sort()).toEqual([aliceId, bobId].sort());
    const bobWork = await callerAs(bobId).card.listAssignedToMe({ organizationId: org.id });
    expect(bobWork.find((c) => c.id === card.id)?.isOwner).toBe(true);
    const aliceWork = await callerAs(aliceId).card.listAssignedToMe({ organizationId: org.id });
    expect(aliceWork.find((c) => c.id === card.id)?.isOwner).toBe(false);
  });

  it("unassigning the owner clears ownership; other assignees are untouched", async () => {
    const a = callerAs(aliceId);
    const card = await a.card.create({ boardId, columnId, title: "Rota" });
    await a.card.setOwner({ cardId: card.id, ownerId: aliceId });
    await a.card.setAssignees({ cardId: card.id, assignees: [{ userId: aliceId }, { userId: bobId }] });
    await a.card.setAssignees({ cardId: card.id, assignees: [{ userId: bobId }] });
    const loaded = await load(card.id);
    expect(loaded.owner).toBeNull();
    expect(loaded.assignees.map((x) => x.user?.id)).toEqual([bobId]);
  });

  it("clearing the owner keeps them as a collaborator", async () => {
    const a = callerAs(aliceId);
    const card = await a.card.create({ boardId, columnId, title: "Signage" });
    await a.card.setOwner({ cardId: card.id, ownerId: bobId });
    await a.card.setOwner({ cardId: card.id, ownerId: null });
    const loaded = await load(card.id);
    expect(loaded.owner).toBeNull();
    expect(loaded.assignees.map((x) => x.user?.id)).toEqual([bobId]);
  });

  it("owners must be able to see the board, and viewers/outsiders can't set one", async () => {
    const card = await callerAs(aliceId).card.create({ boardId: restricted, columnId: restrictedCol, title: "Secret" });
    await expect(callerAs(aliceId).card.setOwner({ cardId: card.id, ownerId: bobId })).rejects.toThrow(/access to this board/);
    await expect(callerAs(aliceId).card.setOwner({ cardId: card.id, ownerId: outsiderId })).rejects.toThrow(/access to this board/);
    await expect(callerAs(bobId).card.setOwner({ cardId: card.id, ownerId: bobId })).rejects.toThrow();
    await callerAs(aliceId).card.setOwner({ cardId: card.id, ownerId: aliceId });
    expect((await load(card.id)).owner?.id).toBe(aliceId);
  });

  it("Postgres refuses an owner who isn't assigned", async () => {
    const card = await callerAs(aliceId).card.create({ boardId, columnId, title: "Direct" });
    await expect(db.query("update cards set owner_id = $1 where id = $2", [bobId, card.id])).rejects.toThrow(/must be one of its assignees/);
  });

  it("the backfill gives sole-assignee tasks an owner and leaves shared ones alone", async () => {
    const a = callerAs(adminId);
    const solo = await a.card.create({ boardId, columnId, title: "Solo" });
    const shared = await a.card.create({ boardId, columnId, title: "Shared" });
    await a.card.setAssignees({ cardId: solo.id, assignees: [{ userId: aliceId }] });
    await a.card.setAssignees({ cardId: shared.id, assignees: [{ userId: aliceId }, { userId: bobId }] });
    await db.query("select public.kelbara_backfill_card_owners()");
    expect((await load(solo.id)).owner?.id).toBe(aliceId);
    expect((await load(shared.id)).owner).toBeNull();
  });
});
