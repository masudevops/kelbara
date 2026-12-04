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
import { addDays } from "@/lib/dashboard-metrics";

/// Workspace dashboard (roadmap 1.2): counting rules, archived/deleted
/// exclusion, the viewer's-today semantics, boards without columns, and
/// tenant isolation.
describe("dashboard overview", () => {
  const db = new Client({ connectionString: process.env.DIRECT_URL });
  const orgIds: string[] = [];
  const userIds: string[] = [];

  let org: TestOrg;
  let adminId: string;
  let memberId: string;
  let outsiderId: string;
  const today = new Date().toISOString().slice(0, 10);
  const ids: Record<string, string> = {};
  let mainBoardId: string;
  let blankBoardId: string;
  let noDoneBoardId: string;

  const overview = (userId = memberId, day = today) =>
    callerAs(userId).dashboard.overview({ organizationId: org.id, today: day });

  beforeAll(async () => {
    await db.connect();
    org = await createTestOrg(db, "Dashboard Org");
    const otherOrg = await createTestOrg(db, "Dashboard Outsider Org");
    orgIds.push(org.id, otherOrg.id);
    adminId = (await createTestUser(db)).id;
    memberId = (await createTestUser(db)).id;
    outsiderId = (await createTestUser(db)).id;
    userIds.push(adminId, memberId, outsiderId);
    await addMember(db, org.id, adminId, "ADMIN");
    await addMember(db, org.id, memberId, "MEMBER");
    await addMember(db, otherOrg.id, outsiderId, "ADMIN");

    const admin = callerAs(adminId);
    // Column names are deliberately unusual: only the flags matter.
    mainBoardId = (await admin.board.create({ organizationId: org.id, name: "Main" })).id;
    const todo = (await admin.column.create({ boardId: mainBoardId, name: "Queue" })).id;
    const shipped = (await admin.column.create({ boardId: mainBoardId, name: "Shipped" })).id;
    await admin.column.update({ columnId: shipped, isDoneColumn: true });
    blankBoardId = (await admin.board.create({ organizationId: org.id, name: "Blank" })).id;
    noDoneBoardId = (await admin.board.create({ organizationId: org.id, name: "No done column" })).id;
    const noDoneCol = (await admin.column.create({ boardId: noDoneBoardId, name: "Ideas" })).id;

    const make = async (key: string, opts: { columnId?: string; boardId?: string; due?: string } = {}) => {
      const card = await admin.card.create({
        boardId: opts.boardId ?? mainBoardId,
        columnId: opts.columnId ?? todo,
        title: key,
      });
      if (opts.due) await admin.card.update({ cardId: card.id, dueDate: `${opts.due}T00:00:00.000Z` });
      ids[key] = card.id;
      return card;
    };

    await make("open-unassigned");
    await make("done", { columnId: shipped });
    await make("done-and-overdue", { columnId: shipped, due: addDays(today, -3) });
    await make("blocked-and-overdue", { due: addDays(today, -2) });
    await admin.card.toggleBlocked({ cardId: ids["blocked-and-overdue"], isBlocked: true, blockedReason: "parts" });
    await make("due-today", { due: today });
    await make("due-in-7", { due: addDays(today, 7) });
    await make("due-in-8", { due: addDays(today, 8) });
    await make("awaiting-signoff");
    await admin.card.setApprover({ cardId: ids["awaiting-signoff"], approverId: memberId });
    for (const key of ["due-today", "due-in-7", "due-in-8", "awaiting-signoff", "blocked-and-overdue"]) {
      await admin.card.setAssignees({ cardId: ids[key], assignees: [{ userId: memberId }] });
    }
    await make("archived-overdue", { due: addDays(today, -5) });
    await admin.card.setArchived({ cardId: ids["archived-overdue"], archived: true });
    await make("idea", { boardId: noDoneBoardId, columnId: noDoneCol });

    const deleted = (await admin.board.create({ organizationId: org.id, name: "Deleted" })).id;
    const deletedCol = (await admin.column.create({ boardId: deleted, name: "Col" })).id;
    await make("on-deleted-board", { boardId: deleted, columnId: deletedCol, due: addDays(today, -1) });
    await admin.board.archive({ boardId: deleted });
  });

  afterAll(async () => {
    await deleteTestOrgs(db, orgIds);
    await deleteTestUsers(db, userIds);
    await db.end();
  });

  it("counts by column flags; blocked and overdue overlap; archived and deleted-board tasks are excluded", async () => {
    const data = await overview();
    // main: 8 live cards (2 done; the archived one doesn't count); no-done board: 1.
    // "done-and-overdue" is past due but completed, so it isn't overdue.
    expect(data.totals).toMatchObject({ total: 9, open: 7, completed: 2, cancelled: 0, blocked: 1, overdue: 1 });

    const main = data.boards.find((b) => b.id === mainBoardId)!;
    expect(main).toMatchObject({ total: 8, completed: 2, open: 6, blocked: 1, overdue: 1, hasDoneColumn: true });
    expect(data.boards.map((b) => b.name)).not.toContain("Deleted");
  });

  it("lists boards without columns or tasks, with no completion to show", async () => {
    const data = await overview();
    const blank = data.boards.find((b) => b.id === blankBoardId)!;
    expect(blank).toMatchObject({ total: 0, columns: [], hasDoneColumn: false });
    const noDone = data.boards.find((b) => b.id === noDoneBoardId)!;
    expect(noDone).toMatchObject({ total: 1, completed: 0, hasDoneColumn: false });
  });

  it("upcoming = open tasks due from today through the next 7 days", async () => {
    const titles = (await overview()).upcoming.map((t) => t.title);
    expect(titles).toEqual(["due-today", "due-in-7"]);
  });

  it("needs attention: overdue, blocked (with since), unassigned and awaiting sign-off", async () => {
    const { attention } = await overview();
    expect(attention.overdue.items.map((t) => t.title)).toEqual(["blocked-and-overdue"]);
    expect(attention.blocked.items.map((t) => t.title)).toEqual(["blocked-and-overdue"]);
    expect(attention.blocked.items[0].blockedSince).toBeInstanceOf(Date);
    expect(attention.unassigned.items.map((t) => t.title).sort()).toEqual(["idea", "open-unassigned"]);
    expect(attention.unassigned.count).toBe(2);
    expect(attention.awaitingSignoff.items.map((t) => t.title)).toEqual(["awaiting-signoff"]);
  });

  it("overdue follows the viewer's calendar date", async () => {
    // A viewer already on tomorrow (e.g. east of UTC) sees today's task as overdue.
    const tomorrow = addDays(today, 1);
    const data = await overview(memberId, tomorrow);
    expect(data.attention.overdue.items.map((t) => t.title)).toContain("due-today");
    expect(data.upcoming.map((t) => t.title)).not.toContain("due-today");
    expect(data.upcoming.map((t) => t.title)).toContain("due-in-8");
  });

  it("rejects an implausible date", async () => {
    await expect(overview(memberId, addDays(today, 5))).rejects.toThrow(/date/);
    await expect(overview(memberId, "not-a-date")).rejects.toThrow();
  });

  it("recent activity leaves out archived tasks and deleted boards", async () => {
    const cardIds = (await overview()).activity.map((a) => a.card?.id);
    expect(cardIds).not.toContain(ids["archived-overdue"]);
    expect(cardIds).not.toContain(ids["on-deleted-board"]);
    expect(cardIds.length).toBeGreaterThan(0);
  });

  it("another workspace's member sees nothing, even with this workspace's id", async () => {
    const data = await overview(outsiderId);
    expect(data.boards).toEqual([]);
    expect(data.totals.total).toBe(0);
    expect(data.upcoming).toEqual([]);
    expect(data.activity).toEqual([]);
    expect(data.attention.unassigned.count).toBe(0);
  });
});
