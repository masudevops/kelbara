import { describe, it, expect, beforeAll, afterAll } from "vitest";
import { Client } from "pg";
import { callerAs } from "./helpers/caller";
import { createTestOrg, createTestUser, addMember, deleteTestOrgs, deleteTestUsers, type TestOrg } from "./helpers/fixtures";

/// Human-readable task IDs (roadmap 2.2): meaningful prefixes, permanent
/// keys, no collisions or reuse (also under concurrency), searchable.
describe("task IDs", () => {
  const db = new Client({ connectionString: process.env.DIRECT_URL });
  const orgIds: string[] = [];
  const userIds: string[] = [];
  let org: TestOrg;
  let adminId: string;
  let memberId: string;
  let conBoard: string;
  let conCol: string;

  beforeAll(async () => {
    await db.connect();
    org = await createTestOrg(db, "Task Keys Org");
    orgIds.push(org.id);
    adminId = (await createTestUser(db)).id;
    memberId = (await createTestUser(db)).id;
    userIds.push(adminId, memberId);
    await addMember(db, org.id, adminId, "ADMIN");
    await addMember(db, org.id, memberId, "MEMBER");
    conBoard = (await callerAs(adminId).board.create({ organizationId: org.id, name: "Lakeside — Construction" })).id;
    conCol = (await callerAs(adminId).column.create({ boardId: conBoard, name: "To Do" })).id;
  });

  afterAll(async () => {
    await deleteTestOrgs(db, orgIds);
    await deleteTestUsers(db, userIds);
    await db.end();
  });

  it("derives meaningful, unique prefixes", async () => {
    const a = callerAs(adminId);
    const prefix = async (name: string) => {
      const b = await a.board.create({ organizationId: org.id, name });
      return (await a.board.byId({ boardId: b.id })).keyPrefix;
    };
    expect((await a.board.byId({ boardId: conBoard })).keyPrefix).toBe("CON");
    expect(await prefix("IT & Systems")).toBe("IT");
    expect(await prefix("Riverside — Operations")).toBe("OPS");
    expect(await prefix("Downtown — Construction")).toBe("CON2"); // CON is taken
  });

  it("numbers tasks per board as PREFIX-001, PREFIX-002, …", async () => {
    const a = callerAs(adminId);
    const one = await a.card.create({ boardId: conBoard, columnId: conCol, title: "First" });
    const two = await a.card.create({ boardId: conBoard, columnId: conCol, title: "Second" });
    expect([one.key, two.key]).toEqual(["CON-001", "CON-002"]);
    expect(two.number).toBe(2);
  });

  it("concurrent creates never collide", async () => {
    const created = await Promise.all(
      Array.from({ length: 20 }, (_, i) =>
        callerAs(i % 2 ? adminId : memberId).card.create({ boardId: conBoard, columnId: conCol, title: `Race ${i}` }),
      ),
    );
    const numbers = created.map((c) => c.number).sort((x, y) => x - y);
    expect(new Set(numbers).size).toBe(20);
    expect(numbers[0]).toBe(3);
    expect(numbers[19]).toBe(22);
  });

  it("keys survive renames, archiving and prefix changes, and are never reused", async () => {
    const a = callerAs(adminId);
    const card = await a.card.create({ boardId: conBoard, columnId: conCol, title: "Keep my ID" });
    await a.card.update({ cardId: card.id, title: "Renamed" });
    await a.card.setArchived({ cardId: card.id, archived: true });
    await a.card.setArchived({ cardId: card.id, archived: false });
    expect((await a.card.byId({ cardId: card.id })).key).toBe(card.key);

    await a.board.setKeyPrefix({ boardId: conBoard, prefix: "bld" });
    const after = await a.card.create({ boardId: conBoard, columnId: conCol, title: "New prefix" });
    expect(after.key).toBe(`BLD-${String(card.number + 1).padStart(3, "0")}`);
    expect((await a.card.byId({ cardId: card.id })).key).toBe(card.key);

    // Deleting the newest task doesn't free its number.
    await a.card.setArchived({ cardId: after.id, archived: true });
    await a.card.delete({ cardId: after.id, confirm: true });
    const next = await a.card.create({ boardId: conBoard, columnId: conCol, title: "After delete" });
    expect(next.number).toBe(after.number + 1);
  });

  it("prefix changes: managers only, no collisions with current or past prefixes", async () => {
    const a = callerAs(adminId);
    const other = await a.board.create({ organizationId: org.id, name: "Kitchen" });
    await expect(callerAs(memberId).board.setKeyPrefix({ boardId: other.id, prefix: "KTN" })).rejects.toThrow(/managers/);
    await expect(a.board.setKeyPrefix({ boardId: other.id, prefix: "BLD" })).rejects.toThrow(/already used/);
    // CON was this workspace's construction prefix before it became BLD: still taken.
    await expect(a.board.setKeyPrefix({ boardId: other.id, prefix: "CON" })).rejects.toThrow(/already used/);
    await expect(a.board.setKeyPrefix({ boardId: other.id, prefix: "1AB" })).rejects.toThrow();
  });

  it("IDs are searchable, including without zero padding", async () => {
    const hits = await callerAs(memberId).search.query({ organizationId: org.id, query: "con-1" });
    expect(hits.cards.map((c) => c.key)).toContain("CON-001");
  });

  it("Postgres refuses to change a task's ID", async () => {
    const { rows } = await db.query("select id from cards where key = 'CON-001' and organization_id = $1", [org.id]);
    await expect(db.query("update cards set key = 'CON-999' where id = $1", [rows[0].id])).rejects.toThrow(/never changes/);
  });
});
