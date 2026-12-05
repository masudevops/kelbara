import { describe, it, expect, beforeAll, afterAll } from "vitest";
import { Client } from "pg";
import { callerAs } from "./helpers/caller";
import { createTestOrg, createTestUser, addMember, deleteTestOrgs, deleteTestUsers, type TestOrg } from "./helpers/fixtures";

/// Workstreams (roadmap 2.3): board-scoped, managed by board managers,
/// visible to everyone who can read the board and nobody else.
describe("workstreams", () => {
  const db = new Client({ connectionString: process.env.DIRECT_URL });
  // The app's own non-privileged connection (app_user, RLS enforced).
  const appDb = new Client({ connectionString: process.env.DATABASE_URL });
  const orgIds: string[] = [];
  const userIds: string[] = [];
  let org: TestOrg;
  let otherOrg: TestOrg;
  let adminId: string;
  let editorId: string;
  let memberId: string;
  let outsiderId: string;
  let boardId: string;
  let columnId: string;
  let otherBoardId: string;
  let restricted: string;
  let restrictedCol: string;

  async function asAppUser<T>(userId: string, fn: (c: Client) => Promise<T>) {
    await appDb.query("begin");
    try {
      await appDb.query("select set_config('request.jwt.claim.sub', $1, true)", [userId]);
      await appDb.query("select set_config('request.jwt.claims', $1, true)", [JSON.stringify({ sub: userId, role: "app_user" })]);
      return await fn(appDb);
    } finally {
      await appDb.query("rollback");
    }
  }

  beforeAll(async () => {
    await db.connect();
    await appDb.connect();
    org = await createTestOrg(db, "Workstream Org");
    otherOrg = await createTestOrg(db, "Workstream Other Org");
    orgIds.push(org.id, otherOrg.id);
    adminId = (await createTestUser(db)).id;
    editorId = (await createTestUser(db)).id;
    memberId = (await createTestUser(db)).id;
    outsiderId = (await createTestUser(db)).id;
    userIds.push(adminId, editorId, memberId, outsiderId);
    await addMember(db, org.id, adminId, "ADMIN");
    await addMember(db, org.id, editorId, "MEMBER");
    await addMember(db, org.id, memberId, "MEMBER");
    await addMember(db, otherOrg.id, outsiderId, "ADMIN");
    const a = callerAs(adminId);
    boardId = (await a.board.create({ organizationId: org.id, name: "Build" })).id;
    columnId = (await a.column.create({ boardId, name: "To Do" })).id;
    otherBoardId = (await a.board.create({ organizationId: org.id, name: "Fit-out" })).id;
    restricted = (await a.board.create({ organizationId: org.id, name: "Private" })).id;
    restrictedCol = (await a.column.create({ boardId: restricted, name: "To Do" })).id;
    await a.boardAccess.setMember({ boardId: restricted, userId: editorId, role: "EDITOR" });
    await a.boardAccess.setVisibility({ boardId: restricted, visibility: "RESTRICTED" });
  });

  afterAll(async () => {
    await deleteTestOrgs(db, orgIds);
    await deleteTestUsers(db, userIds);
    await db.end();
    await appDb.end();
  });

  it("creates in order, reorders, renames and rejects duplicate names", async () => {
    const a = callerAs(adminId);
    const civil = await a.workstream.create({ boardId, name: "Civil" });
    const elec = await a.workstream.create({ boardId, name: "Electrical", color: "#AA5500" });
    expect((await a.workstream.list({ boardId })).map((w) => w.name)).toEqual(["Civil", "Electrical"]);
    await a.workstream.reorder({ boardId, workstreamIds: [elec.id, civil.id] });
    expect((await a.workstream.list({ boardId })).map((w) => w.name)).toEqual(["Electrical", "Civil"]);
    await expect(a.workstream.create({ boardId, name: "Civil" })).rejects.toThrow(/already exists/);
    await expect(a.workstream.reorder({ boardId, workstreamIds: [elec.id] })).rejects.toThrow(/changed/);
    await a.workstream.update({ workstreamId: civil.id, name: "Civil works" });
    expect((await a.workstream.list({ boardId })).map((w) => w.name)).toEqual(["Electrical", "Civil works"]);
  });

  it("tasks get a workstream; deleting it only clears it from them", async () => {
    const a = callerAs(adminId);
    const ws = await a.workstream.create({ boardId, name: "Plumbing" });
    const card = await a.card.create({ boardId, columnId, title: "First fix" });
    await a.card.update({ cardId: card.id, workstreamId: ws.id });
    expect((await a.card.byId({ cardId: card.id })).workstream?.name).toBe("Plumbing");
    expect((await a.card.listByBoard({ boardId })).find((c) => c.id === card.id)?.workstream?.id).toBe(ws.id);
    await a.workstream.delete({ workstreamId: ws.id });
    const after = await a.card.byId({ cardId: card.id });
    expect(after.workstreamId).toBeNull();
    expect(after.title).toBe("First fix");
  });

  it("refuses a workstream from another board (API and database)", async () => {
    const a = callerAs(adminId);
    const foreign = await a.workstream.create({ boardId: otherBoardId, name: "Joinery" });
    const card = await a.card.create({ boardId, columnId, title: "Doors" });
    await expect(a.card.update({ cardId: card.id, workstreamId: foreign.id })).rejects.toThrow(/isn't on this board/);
    await expect(db.query("update cards set workstream_id = $1 where id = $2", [foreign.id, card.id])).rejects.toThrow(
      /workstream must be on the task's board/,
    );
  });

  it("board editors use workstreams but can't change the setup", async () => {
    const a = callerAs(adminId);
    const ws = await a.workstream.create({ boardId: restricted, name: "Secret stream" });
    const e = callerAs(editorId);
    expect((await e.workstream.list({ boardId: restricted })).map((w) => w.name)).toEqual(["Secret stream"]);
    const card = await e.card.create({ boardId: restricted, columnId: restrictedCol, title: "Survey" });
    await e.card.update({ cardId: card.id, workstreamId: ws.id });
    await expect(e.workstream.create({ boardId: restricted, name: "Mine" })).rejects.toThrow(/board managers/);
    await expect(e.workstream.update({ workstreamId: ws.id, name: "Renamed" })).rejects.toThrow(/board managers/);
    await expect(e.workstream.delete({ workstreamId: ws.id })).rejects.toThrow(/board managers/);
  });

  it("is invisible without board access, and to other workspaces", async () => {
    await expect(callerAs(memberId).workstream.list({ boardId: restricted })).rejects.toThrow(/NOT_FOUND/);
    await expect(callerAs(outsiderId).workstream.list({ boardId })).rejects.toThrow(/NOT_FOUND/);
    await expect(callerAs(outsiderId).workstream.create({ boardId, name: "Intruder" })).rejects.toThrow(/NOT_FOUND/);

    for (const [userId, board] of [
      [memberId, restricted],
      [outsiderId, boardId],
    ] as const) {
      await asAppUser(userId, async (c) => {
        const { rows } = await c.query("select count(*)::int n from workstreams where board_id = $1", [board]);
        expect(rows[0].n).toBe(0);
      });
      await expect(
        asAppUser(userId, (c) =>
          c.query("insert into workstreams (id, organization_id, board_id, name, updated_at) values ('ws_x', $1, $2, 'x', now())", [
            org.id,
            board,
          ]),
        ),
      ).rejects.toThrow(/row-level security|violates/);
    }
  });

  it("CSV import sets the workstream by name", async () => {
    const a = callerAs(adminId);
    await a.workstream.create({ boardId, name: "HVAC" });
    const res = await a.card.importCsv({ boardId, dryRun: false, rows: [{ title: "Duct run", workstream: "hvac" }] });
    expect(res.errors).toEqual([]);
    const card = await a.card.byId({ cardId: res.created[0].id });
    expect(card.workstream?.name).toBe("HVAC");
    const bad = await a.card.importCsv({ boardId, dryRun: true, rows: [{ title: "x", workstream: "Nope" }] });
    expect(bad.errors[0].message).toMatch(/Workstream "Nope"/);
  });
});
