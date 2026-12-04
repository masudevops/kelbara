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

/// Covers Epic 15: app.create_due_reminders() (prisma/rls/011_due_reminders.sql).
///
/// The function processes every workspace in the database, and `npm test`
/// may point at a real one — so every call runs inside BEGIN … ROLLBACK
/// (its notification inserts never persist) and assertions only look at
/// this file's own fixture org. Calls run on a DATABASE_URL (app_user)
/// connection — the same role the cron route's Prisma client uses, so the
/// grant itself is under test too. (`SET ROLE` from the DIRECT_URL
/// connection isn't an option: on Supabase `postgres` isn't a superuser.)
describe("due-date reminders", () => {
  const db = new Client({ connectionString: process.env.DIRECT_URL });
  const appDb = new Client({ connectionString: process.env.DATABASE_URL });
  const orgIds: string[] = [];
  const userIds: string[] = [];

  let org: TestOrg;
  let adminId: string;
  let assigneeId: string;
  let boardId: string;
  let todoColumnId: string;
  let doneColumnId: string;

  const dayOffset = (days: number) => {
    const d = new Date();
    d.setUTCHours(0, 0, 0, 0);
    d.setUTCDate(d.getUTCDate() + days);
    return d.toISOString();
  };

  type Row = { user_id: string; card_id: string; kind: string; organization_id: string };

  /// Runs `fn` in an app_user transaction and always rolls back.
  async function inRolledBackTx<T>(fn: () => Promise<T>): Promise<T> {
    await appDb.query("begin");
    try {
      return await fn();
    } finally {
      await appDb.query("rollback");
    }
  }

  async function runReminders(): Promise<Row[]> {
    const { rows } = await appDb.query<Row>("select * from app.create_due_reminders()");
    return rows.filter((r) => r.organization_id === org.id);
  }

  async function dueCard(title: string, dueInDays: number, columnId = todoColumnId) {
    const caller = callerAs(adminId);
    const card = await caller.card.create({ boardId, columnId, title });
    await caller.card.update({ cardId: card.id, dueDate: dayOffset(dueInDays) });
    await caller.card.setAssignees({ cardId: card.id, assignees: [{ userId: assigneeId }] });
    return card;
  }

  beforeAll(async () => {
    await db.connect();
    await appDb.connect();
    org = await createTestOrg(db, "Due Reminders Org");
    orgIds.push(org.id);

    const admin = await createTestUser(db);
    const assignee = await createTestUser(db);
    adminId = admin.id;
    assigneeId = assignee.id;
    userIds.push(adminId, assigneeId);
    await addMember(db, org.id, adminId, "ADMIN");
    await addMember(db, org.id, assigneeId, "MEMBER");

    const caller = callerAs(adminId);
    const board = await caller.board.create({ organizationId: org.id, name: "Board" });
    boardId = board.id;
    todoColumnId = (await caller.column.create({ boardId, name: "To Do" })).id;
    doneColumnId = (await caller.column.create({ boardId, name: "Done" })).id;
    await caller.column.update({ columnId: doneColumnId, isDoneColumn: true });
  });

  afterAll(async () => {
    await deleteTestOrgs(db, orgIds);
    await deleteTestUsers(db, userIds);
    await db.end();
    await appDb.end();
  });

  it("reminds an assignee about a card due tomorrow, once", async () => {
    const card = await dueCard("Due tomorrow", 1);

    await inRolledBackTx(async () => {
      const first = await runReminders();
      expect(first.filter((r) => r.card_id === card.id)).toEqual([
        expect.objectContaining({ user_id: assigneeId, kind: "DUE_SOON" }),
      ]);

      // RLS: a notification is only visible to its recipient.
      await appDb.query("select set_config('request.jwt.claim.sub', $1, true)", [assigneeId]);
      const { rows } = await appDb.query(
        "select message from notifications where card_id = $1 and user_id = $2 and type = 'DUE_SOON'",
        [card.id, assigneeId],
      );
      expect(rows).toEqual([{ message: "Due soon: Due tomorrow" }]);

      // Second run the same day: already notified, nothing new.
      const second = await runReminders();
      expect(second.filter((r) => r.card_id === card.id)).toEqual([]);
    });
  });

  it("flags a past-due card as OVERDUE", async () => {
    const card = await dueCard("Overdue", -2);
    await inRolledBackTx(async () => {
      const rows = await runReminders();
      expect(rows.find((r) => r.card_id === card.id)?.kind).toBe("OVERDUE");
    });
  });

  it("skips cards due later, cards in a done column, and contact-only assignees", async () => {
    const later = await dueCard("Due in 3 days", 3);
    const done = await dueCard("Done already", 1, doneColumnId);

    const caller = callerAs(adminId);
    const contact = await caller.contact.create({ organizationId: org.id, name: "Acme Concrete" });
    const contactCard = await caller.card.create({ boardId, columnId: todoColumnId, title: "Contact only" });
    await caller.card.update({ cardId: contactCard.id, dueDate: dayOffset(1) });
    await caller.card.setAssignees({ cardId: contactCard.id, assignees: [{ contactId: contact.id }] });

    await inRolledBackTx(async () => {
      const ids = (await runReminders()).map((r) => r.card_id);
      expect(ids).not.toContain(later.id);
      expect(ids).not.toContain(done.id);
      expect(ids).not.toContain(contactCard.id);
    });
  });

  it("skips archived cards and cards on deleted (archived) boards", async () => {
    const archived = await dueCard("Archived, due tomorrow", 1);
    await callerAs(adminId).card.setArchived({ cardId: archived.id, archived: true });

    const caller = callerAs(adminId);
    const goneBoard = await caller.board.create({ organizationId: org.id, name: "Deleted board" });
    const goneColumn = (await caller.column.create({ boardId: goneBoard.id, name: "To Do" })).id;
    const onGoneBoard = await caller.card.create({ boardId: goneBoard.id, columnId: goneColumn, title: "On deleted board" });
    await caller.card.update({ cardId: onGoneBoard.id, dueDate: dayOffset(-1) });
    await caller.card.setAssignees({ cardId: onGoneBoard.id, assignees: [{ userId: assigneeId }] });
    await caller.board.archive({ boardId: goneBoard.id });

    await inRolledBackTx(async () => {
      const ids = (await runReminders()).map((r) => r.card_id);
      expect(ids).not.toContain(archived.id);
      expect(ids).not.toContain(onGoneBoard.id);
    });
  });

  it("skips assignees whose membership isn't ACTIVE", async () => {
    const card = await dueCard("Suspended assignee", 1);
    // Suspended (committed, on the fixture org only) so the separate
    // app_user connection sees it; restored afterwards for later tests.
    const setStatus = (status: string) =>
      db.query("update memberships set status = $1 where organization_id = $2 and user_id = $3", [
        status,
        org.id,
        assigneeId,
      ]);
    await setStatus("SUSPENDED");
    try {
      await inRolledBackTx(async () => {
        const ids = (await runReminders()).map((r) => r.card_id);
        expect(ids).not.toContain(card.id);
      });
    } finally {
      await setStatus("ACTIVE");
    }
  });

  it("can't be executed by the browser-facing authenticated role", async () => {
    await db.query("begin");
    try {
      await db.query("set local role authenticated");
      await expect(db.query("select * from app.create_due_reminders()")).rejects.toThrow(/permission denied/);
    } finally {
      await db.query("rollback");
    }
  });
});
