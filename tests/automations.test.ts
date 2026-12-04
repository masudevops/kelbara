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

/// Covers Epic 17 (richer automations): event triggers and actions, the
/// no-chaining rule, interaction with the sign-off gate, validation, the
/// cron's overdue SQL function, and tenant isolation on automation_runs.
describe("automations", () => {
  const db = new Client({ connectionString: process.env.DIRECT_URL });
  // app_user connection — the role the cron's Prisma client uses (SET ROLE
  // from DIRECT_URL isn't possible on Supabase: postgres isn't superuser).
  const appDb = new Client({ connectionString: process.env.DATABASE_URL });
  const orgIds: string[] = [];
  const userIds: string[] = [];

  let org: TestOrg;
  let adminId: string;
  let memberId: string;
  let pmId: string;
  let boardId: string;
  let todoId: string;
  let reviewId: string;
  let doneId: string;
  let urgentLabelId: string;
  let lateLabelId: string;

  const caller = () => callerAs(adminId);
  const move = (cardId: string, columnId: string) =>
    caller().card.move({ cardId, columnId, beforePosition: null, afterPosition: null });
  const labelsOf = async (cardId: string) =>
    (await caller().card.byId({ cardId })).labels.map((l) => l.label.id);

  beforeAll(async () => {
    await db.connect();
    await appDb.connect();
    org = await createTestOrg(db, "Automations Org");
    orgIds.push(org.id);
    const [admin, member, pm] = await Promise.all([createTestUser(db), createTestUser(db), createTestUser(db)]);
    adminId = admin.id;
    memberId = member.id;
    pmId = pm.id;
    userIds.push(adminId, memberId, pmId);
    await addMember(db, org.id, adminId, "ADMIN");
    await addMember(db, org.id, memberId, "MEMBER");
    await addMember(db, org.id, pmId, "MEMBER");

    const board = await caller().board.create({ organizationId: org.id, name: "Board" });
    boardId = board.id;
    todoId = (await caller().column.create({ boardId, name: "To Do" })).id;
    reviewId = (await caller().column.create({ boardId, name: "Review" })).id;
    doneId = (await caller().column.create({ boardId, name: "Done" })).id;
    urgentLabelId = (await caller().label.create({ organizationId: org.id, name: "Urgent", color: "#C1440E" })).id;
    lateLabelId = (await caller().label.create({ organizationId: org.id, name: "Late", color: "#D98324" })).id;
  });

  afterAll(async () => {
    await deleteTestOrgs(db, orgIds);
    await deleteTestUsers(db, userIds);
    await db.end();
    await appDb.end();
  });

  it("COLUMN_ENTERED → ADD_LABEL labels a card when it's moved in", async () => {
    const automation = await caller().automation.create({
      organizationId: org.id,
      boardId,
      name: "Review is urgent",
      trigger: "COLUMN_ENTERED",
      triggerColumnId: reviewId,
      action: "ADD_LABEL",
      actionLabelId: urgentLabelId,
    });
    const card = await caller().card.create({ boardId, columnId: todoId, title: "Label me" });
    await move(card.id, reviewId);
    expect(await labelsOf(card.id)).toContain(urgentLabelId);
    await caller().automation.delete({ automationId: automation.id });
  });

  it("MOVE_TO_COLUMN moves the card, and doesn't chain into the destination's automations", async () => {
    const mover = await caller().automation.create({
      organizationId: org.id,
      boardId,
      name: "Review → Done",
      trigger: "COLUMN_ENTERED",
      triggerColumnId: reviewId,
      action: "MOVE_TO_COLUMN",
      actionColumnId: doneId,
    });
    const doneLabeler = await caller().automation.create({
      organizationId: org.id,
      boardId,
      name: "Done gets a label",
      trigger: "COLUMN_ENTERED",
      triggerColumnId: doneId,
      action: "ADD_LABEL",
      actionLabelId: urgentLabelId,
    });

    const card = await caller().card.create({ boardId, columnId: todoId, title: "Move me" });
    await move(card.id, reviewId);

    const after = await caller().card.byId({ cardId: card.id });
    expect(after.columnId).toBe(doneId);
    expect(after.labels).toEqual([]); // no chaining

    await caller().automation.delete({ automationId: mover.id });
    await caller().automation.delete({ automationId: doneLabeler.id });
  });

  it("a move automation respects the sign-off gate without failing the user's move", async () => {
    await caller().column.update({ columnId: doneId, requiresApproval: true });
    const mover = await caller().automation.create({
      organizationId: org.id,
      boardId,
      name: "Review → Done (gated)",
      trigger: "COLUMN_ENTERED",
      triggerColumnId: reviewId,
      action: "MOVE_TO_COLUMN",
      actionColumnId: doneId,
    });

    const card = await caller().card.create({ boardId, columnId: todoId, title: "Unapproved" });
    await expect(move(card.id, reviewId)).resolves.toBeTruthy();
    expect((await caller().card.byId({ cardId: card.id })).columnId).toBe(reviewId);

    await caller().automation.delete({ automationId: mover.id });
    await caller().column.update({ columnId: doneId, requiresApproval: false });
  });

  it("CARD_ASSIGNED → ASSIGN_USER adds the PM when someone else is assigned", async () => {
    const automation = await caller().automation.create({
      organizationId: org.id,
      boardId,
      name: "Loop in the PM",
      trigger: "CARD_ASSIGNED",
      action: "ASSIGN_USER",
      actionUserId: pmId,
    });
    const card = await caller().card.create({ boardId, columnId: todoId, title: "Assign me" });
    await caller().card.setAssignees({ cardId: card.id, assignees: [{ userId: memberId }] });

    const assigneeIds = (await caller().card.byId({ cardId: card.id })).assignees.map((a) => a.user?.id);
    expect(assigneeIds).toEqual(expect.arrayContaining([memberId, pmId]));
    await caller().automation.delete({ automationId: automation.id });
  });

  it("validates who can create automations and what they reference", async () => {
    const base = { organizationId: org.id, boardId, name: "Bad" };
    await expect(
      callerAs(memberId).automation.create({ ...base, trigger: "CARD_ASSIGNED", action: "NOTIFY_ASSIGNEE" }),
    ).rejects.toMatchObject({ code: "FORBIDDEN" });
    await expect(
      caller().automation.create({ ...base, trigger: "CARD_OVERDUE", action: "MOVE_TO_COLUMN", actionColumnId: doneId }),
    ).rejects.toMatchObject({ code: "BAD_REQUEST" });

    const otherBoard = await caller().board.create({ organizationId: org.id, name: "Other" });
    const otherColumn = await caller().column.create({ boardId: otherBoard.id, name: "Elsewhere" });
    await expect(
      caller().automation.create({
        ...base,
        trigger: "CARD_ASSIGNED",
        action: "MOVE_TO_COLUMN",
        actionColumnId: otherColumn.id,
      }),
    ).rejects.toMatchObject({ code: "BAD_REQUEST" });
  });

  it("the cron's overdue function labels overdue cards once per due date", async () => {
    const automation = await caller().automation.create({
      organizationId: org.id,
      boardId,
      name: "Overdue → Late",
      trigger: "CARD_OVERDUE",
      action: "ADD_LABEL",
      actionLabelId: lateLabelId,
    });
    const card = await caller().card.create({ boardId, columnId: todoId, title: "Overdue card" });
    const yesterday = new Date();
    yesterday.setUTCHours(0, 0, 0, 0);
    yesterday.setUTCDate(yesterday.getUTCDate() - 1);
    await caller().card.update({ cardId: card.id, dueDate: yesterday.toISOString() });

    // Processes every workspace, so run as app_user inside a rolled-back
    // transaction and only look at this card (same as due-reminders).
    await appDb.query("begin");
    try {
      const first = await appDb.query("select * from app.run_overdue_automations()");
      expect(first.rows.filter((r) => r.card_id === card.id)).toEqual([
        expect.objectContaining({ automation_id: automation.id, action: "ADD_LABEL" }),
      ]);
      // card_labels is RLS-scoped through the card's org: read as a member.
      await appDb.query("select set_config('request.jwt.claim.sub', $1, true)", [adminId]);
      const label = await appDb.query("select 1 from card_labels where card_id = $1 and label_id = $2", [
        card.id,
        lateLabelId,
      ]);
      expect(label.rowCount).toBe(1);

      const second = await appDb.query("select * from app.run_overdue_automations()");
      expect(second.rows.filter((r) => r.card_id === card.id)).toEqual([]);
    } finally {
      await appDb.query("rollback");
    }
  });

  it("the overdue function skips archived cards and cards on deleted boards", async () => {
    const yesterday = new Date();
    yesterday.setUTCHours(0, 0, 0, 0);
    yesterday.setUTCDate(yesterday.getUTCDate() - 1);
    const overdueCard = async (onBoardId: string, columnId: string, title: string) => {
      const card = await caller().card.create({ boardId: onBoardId, columnId, title });
      await caller().card.update({ cardId: card.id, dueDate: yesterday.toISOString() });
      return card;
    };

    // Archived card on a live board that has an overdue automation.
    await caller().automation.create({
      organizationId: org.id,
      boardId,
      name: "Overdue → Late (archived check)",
      trigger: "CARD_OVERDUE",
      action: "ADD_LABEL",
      actionLabelId: lateLabelId,
    });
    const archived = await overdueCard(boardId, todoId, "Archived overdue");
    await caller().card.setArchived({ cardId: archived.id, archived: true });

    // Live card on a board that gets deleted (archived).
    const goneBoard = await caller().board.create({ organizationId: org.id, name: "Deleted automation board" });
    const goneTodo = (await caller().column.create({ boardId: goneBoard.id, name: "To Do" })).id;
    await caller().automation.create({
      organizationId: org.id,
      boardId: goneBoard.id,
      name: "Overdue → Late (deleted board)",
      trigger: "CARD_OVERDUE",
      action: "ADD_LABEL",
      actionLabelId: lateLabelId,
    });
    const onGoneBoard = await overdueCard(goneBoard.id, goneTodo, "Overdue on deleted board");
    await caller().board.archive({ boardId: goneBoard.id });

    await appDb.query("begin");
    try {
      const { rows } = await appDb.query("select * from app.run_overdue_automations()");
      const ids = rows.map((r) => r.card_id);
      expect(ids).not.toContain(archived.id);
      expect(ids).not.toContain(onGoneBoard.id);
    } finally {
      await appDb.query("rollback");
    }
  });

  it("automation_runs is tenant-isolated", async () => {
    const automation = await caller().automation.create({
      organizationId: org.id,
      boardId,
      name: "Isolation fixture",
      trigger: "CARD_OVERDUE",
      action: "ADD_LABEL",
      actionLabelId: lateLabelId,
    });
    const card = await caller().card.create({ boardId, columnId: todoId, title: "Run fixture" });
    const runId = `test-run-${Date.now()}`;
    // Superuser fixture insert; deleted with the org in afterAll.
    await db.query(
      "insert into automation_runs (id, organization_id, automation_id, card_id, due_date) values ($1, $2, $3, $4, now())",
      [runId, org.id, automation.id, card.id],
    );

    const outsider = await createTestUser(db);
    userIds.push(outsider.id);

    const visibleTo = async (userId: string) => {
      await appDb.query("begin");
      try {
        await appDb.query("select set_config('request.jwt.claim.sub', $1, true)", [userId]);
        const { rowCount } = await appDb.query("select 1 from automation_runs where id = $1", [runId]);
        return rowCount;
      } finally {
        await appDb.query("rollback");
      }
    };
    expect(await visibleTo(memberId)).toBe(1);
    expect(await visibleTo(outsider.id)).toBe(0);
  });
});
