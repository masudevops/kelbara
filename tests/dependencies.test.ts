import { describe, it, expect, beforeAll, afterAll } from "vitest";
import { Client } from "pg";
import { callerAs } from "./helpers/caller";
import { createTestOrg, createTestUser, addMember, deleteTestOrgs, deleteTestUsers, type TestOrg } from "./helpers/fixtures";

/// Task dependencies (roadmap 2.5): links by task ID, no loops (even through
/// boards the caller can't see), both-board visibility, warn on finishing.
describe("task dependencies", () => {
  const db = new Client({ connectionString: process.env.DIRECT_URL });
  const orgIds: string[] = [];
  const userIds: string[] = [];
  let org: TestOrg;
  let other: TestOrg;
  let adminId: string;
  let memberId: string;
  let boardId: string;
  let todo: string;
  let done: string;
  let secretBoard: string;
  const cards: Record<string, { id: string; key: string }> = {};

  beforeAll(async () => {
    await db.connect();
    org = await createTestOrg(db, "Deps Org");
    other = await createTestOrg(db, "Other Deps Org");
    orgIds.push(org.id, other.id);
    adminId = (await createTestUser(db)).id;
    memberId = (await createTestUser(db)).id;
    userIds.push(adminId, memberId);
    await addMember(db, org.id, adminId, "ADMIN");
    await addMember(db, org.id, memberId, "MEMBER");
    await addMember(db, other.id, adminId, "ADMIN");
    const a = callerAs(adminId);
    boardId = (await a.board.create({ organizationId: org.id, name: "Fitout" })).id;
    todo = (await a.column.create({ boardId, name: "To Do" })).id;
    done = (await a.column.create({ boardId, name: "Done" })).id;
    await a.column.update({ columnId: done, isDoneColumn: true });
    for (const name of ["A", "B", "C"]) {
      cards[name] = await a.card.create({ boardId, columnId: todo, title: `Task ${name}` });
    }
    secretBoard = (await a.board.create({ organizationId: org.id, name: "Secret Ops" })).id;
    const sc = (await a.column.create({ boardId: secretBoard, name: "To Do" })).id;
    cards.S = await a.card.create({ boardId: secretBoard, columnId: sc, title: "Secret task" });
    await a.boardAccess.setVisibility({ boardId: secretBoard, visibility: "RESTRICTED" });
    const ob = (await a.board.create({ organizationId: other.id, name: "Elsewhere" })).id;
    const oc = (await a.column.create({ boardId: ob, name: "To Do" })).id;
    cards.X = await a.card.create({ boardId: ob, columnId: oc, title: "Other workspace" });
  });

  afterAll(async () => {
    await deleteTestOrgs(db, orgIds);
    await deleteTestUsers(db, userIds);
    await db.end();
  });

  it("links by task ID and lists both directions", async () => {
    const m = callerAs(memberId);
    await m.dependency.add({ cardId: cards.B.id, otherKey: cards.A.key.toLowerCase(), relation: "waitsOn" });
    await m.dependency.add({ cardId: cards.B.id, otherKey: cards.C.key, relation: "relates" });
    const b = await m.dependency.list({ cardId: cards.B.id });
    expect(b.waitingOn.map((d) => d.card.key)).toEqual([cards.A.key]);
    expect(b.related.map((d) => d.card.key)).toEqual([cards.C.key]);
    const a = await m.dependency.list({ cardId: cards.A.id });
    expect(a.blocking.map((d) => d.card.key)).toEqual([cards.B.key]);
    const board = await m.card.listByBoard({ boardId });
    expect(board.find((c) => c.id === cards.B.id)?.dependsOn.map((d) => d.blocker.key)).toEqual([cards.A.key]);
  });

  it("rejects self, duplicates (either direction) and loops", async () => {
    const m = callerAs(memberId);
    await expect(m.dependency.add({ cardId: cards.A.id, otherKey: cards.A.key, relation: "waitsOn" })).rejects.toThrow(/itself/);
    await expect(m.dependency.add({ cardId: cards.A.id, otherKey: cards.B.key, relation: "blocks" })).rejects.toThrow(/already linked/);
    // A blocks B (above); B blocks D; then "A waits on D" would close the loop.
    const extra = await callerAs(adminId).card.create({ boardId, columnId: todo, title: "Task D" });
    await m.dependency.add({ cardId: extra.id, otherKey: cards.B.key, relation: "waitsOn" }); // B blocks D
    await expect(m.dependency.add({ cardId: cards.A.id, otherKey: extra.key, relation: "waitsOn" })).rejects.toThrow(/loop/);
  });

  it("loops through a board the caller can't see are still refused", async () => {
    const a = callerAs(adminId);
    // Admin: S (secret) waits on D's predecessor chain: B blocks S.
    await a.dependency.add({ cardId: cards.S.id, otherKey: cards.B.key, relation: "waitsOn" });
    // Member can't see S, so can't name it…
    await expect(callerAs(memberId).dependency.add({ cardId: cards.A.id, otherKey: cards.S.key, relation: "waitsOn" })).rejects.toThrow(
      /no task .* you can see/,
    );
    // …and doesn't see the dependency from the visible side either.
    const b = await callerAs(memberId).dependency.list({ cardId: cards.B.id });
    expect(b.blocking.map((d) => d.card.key)).not.toContain(cards.S.key);
    expect((await a.dependency.list({ cardId: cards.B.id })).blocking.map((d) => d.card.key)).toContain(cards.S.key);
    // Admin can't close a loop through S either.
    await expect(a.dependency.add({ cardId: cards.A.id, otherKey: cards.S.key, relation: "waitsOn" })).rejects.toThrow(/loop/);
  });

  it("other workspaces' tasks can't be linked, and Postgres enforces it too", async () => {
    await expect(callerAs(adminId).dependency.add({ cardId: cards.A.id, otherKey: cards.X.key, relation: "waitsOn" })).rejects.toThrow(
      /no task/,
    );
    await expect(
      db.query(
        "insert into card_dependencies (id, organization_id, board_id, blocker_board_id, blocker_card_id, blocked_card_id) values ('x1', $1, 'b', 'b', $2, $3)",
        [org.id, cards.X.id, cards.A.id],
      ),
    ).rejects.toThrow(/workspace/);
  });

  it("finishing a task that still waits on open work is allowed but reported", async () => {
    const m = callerAs(memberId);
    const moved = await m.card.move({ cardId: cards.B.id, columnId: done, beforePosition: null, afterPosition: null });
    expect(moved.openBlockers).toBe(1);
    await m.card.move({ cardId: cards.A.id, columnId: done, beforePosition: null, afterPosition: null });
    const again = await m.card.move({ cardId: cards.B.id, columnId: todo, beforePosition: null, afterPosition: null });
    expect(again.openBlockers).toBe(0);
  });

  it("removing: editors of either side; viewers can't add", async () => {
    const a = callerAs(adminId);
    const viewerBoard = (await a.board.create({ organizationId: org.id, name: "Viewer only" })).id;
    const vc = (await a.column.create({ boardId: viewerBoard, name: "To Do" })).id;
    const v = await a.card.create({ boardId: viewerBoard, columnId: vc, title: "Read-only task" });
    await a.boardAccess.setMember({ boardId: viewerBoard, userId: memberId, role: "VIEWER" });
    await a.boardAccess.setVisibility({ boardId: viewerBoard, visibility: "RESTRICTED" });
    await expect(callerAs(memberId).dependency.add({ cardId: v.id, otherKey: cards.A.key, relation: "waitsOn" })).rejects.toThrow(/view-only/);
    const list = await callerAs(memberId).dependency.list({ cardId: cards.B.id });
    await callerAs(memberId).dependency.remove({ dependencyId: list.related[0].id });
    expect((await callerAs(memberId).dependency.list({ cardId: cards.B.id })).related).toEqual([]);
  });

  it("the backfill turns blocked-by links into dependencies, once", async () => {
    const a = callerAs(adminId);
    const p = await a.card.create({ boardId, columnId: todo, title: "Permit" });
    const q = await a.card.create({ boardId, columnId: todo, title: "Pour" });
    await a.card.toggleBlocked({ cardId: q.id, isBlocked: true, blockedByCardId: p.id });
    await db.query("select public.kelbara_backfill_blocked_by_dependencies()");
    const second = await db.query("select public.kelbara_backfill_blocked_by_dependencies() as n");
    expect(second.rows[0].n).toBe(0);
    expect((await a.dependency.list({ cardId: q.id })).waitingOn.map((d) => d.card.key)).toEqual([p.key]);
  });
});
