import { describe, it, expect, beforeAll, afterAll } from "vitest";
import { Client } from "pg";
import { callerAs } from "./helpers/caller";
import { createTestOrg, createTestUser, addMember, deleteTestOrgs, deleteTestUsers, type TestOrg } from "./helpers/fixtures";

/// Board-level access (roadmap S3/M8): positive and negative checks for
/// every role, through the API and directly against Postgres as the
/// non-privileged roles (app_user for the API, `authenticated` for
/// Supabase realtime and storage).
describe("board-level access", () => {
  const db = new Client({ connectionString: process.env.DIRECT_URL });
  // The app's own non-privileged connection (app_user, RLS enforced).
  const appDb = new Client({ connectionString: process.env.DATABASE_URL });
  const orgIds: string[] = [];
  const userIds: string[] = [];
  let org: TestOrg;
  let otherOrg: TestOrg;
  const u: Record<"admin" | "manager" | "editor" | "viewer" | "member" | "outsider", string> = {} as never;
  let restricted: string;
  let workspaceBoard: string;
  let rCol: string;
  let wCol: string;
  let rCard: string;
  const SECRET = "Zephyr-restricted-7731";
  const tomorrow = () => {
    const d = new Date();
    d.setUTCHours(0, 0, 0, 0);
    d.setUTCDate(d.getUTCDate() + 1);
    return d.toISOString();
  };

  /// Runs SQL as a non-privileged role with the given user's JWT claim, in a
  /// rolled-back transaction.
  async function asRole<T>(role: "app_user" | "authenticated", userId: string, fn: (c: Client) => Promise<T>) {
    const c = role === "app_user" ? appDb : db;
    await c.query("begin");
    try {
      if (role === "authenticated") await c.query("set local role authenticated");
      await c.query("select set_config('request.jwt.claim.sub', $1, true)", [userId]);
      await c.query("select set_config('request.jwt.claims', $1, true)", [JSON.stringify({ sub: userId, role })]);
      return await fn(c);
    } finally {
      await c.query("rollback");
    }
  }

  beforeAll(async () => {
    await db.connect();
    await appDb.connect();
    org = await createTestOrg(db, "Board Access Org");
    otherOrg = await createTestOrg(db, "Board Access Other");
    orgIds.push(org.id, otherOrg.id);
    for (const k of Object.keys({ admin: 0, manager: 0, editor: 0, viewer: 0, member: 0, outsider: 0 }) as (keyof typeof u)[]) {
      u[k] = (await createTestUser(db)).id;
      userIds.push(u[k]);
    }
    await addMember(db, org.id, u.admin, "ADMIN");
    for (const k of ["manager", "editor", "viewer", "member"] as const) await addMember(db, org.id, u[k], "MEMBER");
    await addMember(db, otherOrg.id, u.outsider, "ADMIN");

    const admin = callerAs(u.admin);
    restricted = (await admin.board.create({ organizationId: org.id, name: `${SECRET} board` })).id;
    workspaceBoard = (await admin.board.create({ organizationId: org.id, name: "Open board" })).id;
    rCol = (await admin.column.create({ boardId: restricted, name: "To Do" })).id;
    wCol = (await admin.column.create({ boardId: workspaceBoard, name: "To Do" })).id;
    rCard = (await admin.card.create({ boardId: restricted, columnId: rCol, title: `${SECRET} task` })).id;
    await admin.card.update({ cardId: rCard, dueDate: tomorrow() });
    await admin.comment.create({ cardId: rCard, body: `${SECRET} comment` });
    // Assigned while the board was open; must disappear once restricted.
    await admin.card.setAssignees({ cardId: rCard, assignees: [{ userId: u.member }] });

    await admin.boardAccess.setMember({ boardId: restricted, userId: u.manager, role: "MANAGER" });
    await admin.boardAccess.setMember({ boardId: restricted, userId: u.editor, role: "EDITOR" });
    await admin.boardAccess.setMember({ boardId: restricted, userId: u.viewer, role: "VIEWER" });
    await admin.boardAccess.setVisibility({ boardId: restricted, visibility: "RESTRICTED" });
  });

  afterAll(async () => {
    await deleteTestOrgs(db, orgIds);
    await deleteTestUsers(db, userIds);
    await db.end();
    await appDb.end();
  });

  describe("workspace boards behave exactly as before", () => {
    it("a plain member reads, creates, edits and configures columns", async () => {
      const m = callerAs(u.member);
      expect((await m.board.byId({ boardId: workspaceBoard })).access).toMatchObject({ role: "EDITOR", canConfigure: true, canManage: false });
      const card = await m.card.create({ boardId: workspaceBoard, columnId: wCol, title: "member task" });
      await m.card.update({ cardId: card.id, title: "member task (edited)" });
      await expect(m.column.create({ boardId: workspaceBoard, name: "Doing" })).resolves.toBeTruthy();
    });

    it("sign-off gates and automations stay admin-level for members", async () => {
      const m = callerAs(u.member);
      await expect(m.column.update({ columnId: wCol, requiresApproval: true })).rejects.toThrow(/managers and workspace admins/);
      await expect(m.boardAccess.setVisibility({ boardId: workspaceBoard, visibility: "RESTRICTED" })).rejects.toThrow(/FORBIDDEN|managers/);
    });
  });

  describe("a workspace member without a board role sees nothing of a restricted board", () => {
    it("API: no board, cards, search hits, dashboard rows, My Work entries or audit history", async () => {
      const m = callerAs(u.member);
      expect((await m.board.list({ organizationId: org.id })).map((b) => b.id)).not.toContain(restricted);
      await expect(m.board.byId({ boardId: restricted })).rejects.toThrow(/NOT_FOUND/);
      await expect(m.card.byId({ cardId: rCard })).rejects.toThrow(/NOT_FOUND/);
      expect(await m.card.listByBoard({ boardId: restricted })).toEqual([]);
      const search = await m.search.query({ organizationId: org.id, query: SECRET });
      expect(search.cards).toEqual([]);
      expect(search.boards).toEqual([]);
      const dash = await m.dashboard.overview({ organizationId: org.id, today: new Date().toISOString().slice(0, 10) });
      expect(dash.boards.map((b) => b.id)).not.toContain(restricted);
      expect(JSON.stringify(dash)).not.toContain(SECRET);
      expect((await m.card.listAssignedToMe({ organizationId: org.id })).map((c) => c.id)).not.toContain(rCard);
      expect(await m.comment.list({ cardId: rCard })).toEqual([]);
      expect(await m.auditLog.listByCard({ cardId: rCard })).toEqual([]);
      await expect(m.boardAccess.get({ boardId: restricted })).rejects.toThrow(/NOT_FOUND/);
    });

    it("API: every write is refused", async () => {
      const m = callerAs(u.member);
      await expect(m.card.create({ boardId: restricted, columnId: rCol, title: "x" })).rejects.toThrow(/NOT_FOUND/);
      await expect(m.card.update({ cardId: rCard, title: "x" })).rejects.toThrow(/NOT_FOUND/);
      await expect(m.comment.create({ cardId: rCard, body: "x" })).rejects.toThrow(/NOT_FOUND/);
      await expect(m.column.create({ boardId: restricted, name: "x" })).rejects.toThrow(/NOT_FOUND/);
    });

    it("Postgres (app_user): rows are invisible and inserts are refused", async () => {
      await asRole("app_user", u.member, async (c) => {
        for (const t of ["cards", "comments", "card_assignees", "audit_logs", "columns", "board_members"]) {
          const { rows } = await c.query(`select count(*)::int n from ${t} where board_id = $1`, [restricted]);
          expect(rows[0].n, t).toBe(0);
        }
        const b = await c.query("select count(*)::int n from boards where id = $1", [restricted]);
        expect(b.rows[0].n).toBe(0);
      });
      await expect(
        asRole("app_user", u.member, (c) =>
          c.query("insert into comments (id, organization_id, card_id, author_id, body, board_id, updated_at) values ('cm_x', $1, $2, $3, 'x', $4, now())", [
            org.id,
            rCard,
            u.member,
            restricted,
          ]),
        ),
      ).rejects.toThrow(/row-level security|violates/);
    });

    it("Postgres (authenticated, used by realtime): restricted cards are invisible", async () => {
      await asRole("authenticated", u.member, async (c) => {
        const { rows } = await c.query("select count(*)::int n from cards where id = $1", [rCard]);
        expect(rows[0].n).toBe(0);
      });
      await asRole("authenticated", u.viewer, async (c) => {
        const { rows } = await c.query("select count(*)::int n from cards where id = $1", [rCard]);
        expect(rows[0].n).toBe(1);
      });
    });

    it("storage: attachment files on the restricted board can't be read", async () => {
      const name = `${org.id}/${rCard}/0000-secret.pdf`;
      await db.query("insert into storage.objects (bucket_id, name) values ('attachments', $1) on conflict do nothing", [name]);
      const read = (userId: string) =>
        asRole("authenticated", userId, async (c) => {
          const { rows } = await c.query("select count(*)::int n from storage.objects where bucket_id = 'attachments' and name = $1", [name]);
          return rows[0].n as number;
        });
      expect(await read(u.member)).toBe(0);
      expect(await read(u.outsider)).toBe(0);
      expect(await read(u.viewer)).toBe(1);
      expect(await read(u.admin)).toBe(1);
      // Test cleanup only: Supabase blocks direct deletes unless explicitly allowed.
      await db.query("begin");
      await db.query("set local storage.allow_delete_query = 'true'");
      await db.query("delete from storage.objects where name = $1", [name]);
      await db.query("commit");
    });

    it("no reminders, notifications or assignments for people without access", async () => {
      await appDb.query("begin");
      try {
        const { rows } = await appDb.query("select user_id from app.create_due_reminders() where card_id = $1", [rCard]);
        expect(rows.map((r) => r.user_id)).not.toContain(u.member);
      } finally {
        await appDb.query("rollback");
      }
      await expect(
        callerAs(u.editor).card.setAssignees({ cardId: rCard, assignees: [{ userId: u.member }] }),
      ).rejects.toThrow(/doesn't have access/);
      // A comment notifies assignees; the stale assignee without access gets nothing.
      await callerAs(u.editor).comment.create({ cardId: rCard, body: "ping" });
      const n = await db.query(
        "select count(*)::int n from notifications where user_id = $1 and card_id = $2 and type = 'COMMENT'",
        [u.member, rCard],
      );
      expect(n.rows[0].n).toBe(0);
      // The assignment notification from before the board was restricted is
      // no longer visible to them either.
      await asRole("app_user", u.member, async (c) => {
        const { rows } = await c.query("select count(*)::int n from notifications where card_id = $1", [rCard]);
        expect(rows[0].n).toBe(0);
      });
    });
  });

  describe("roles on a restricted board", () => {
    it("viewer reads but can't write", async () => {
      const v = callerAs(u.viewer);
      expect((await v.board.byId({ boardId: restricted })).access).toMatchObject({ role: "VIEWER", canEdit: false });
      expect((await v.card.byId({ cardId: rCard })).title).toContain(SECRET);
      expect((await v.comment.list({ cardId: rCard })).length).toBeGreaterThan(0);
      await expect(v.card.create({ boardId: restricted, columnId: rCol, title: "x" })).rejects.toThrow(/view-only/);
      await expect(v.card.update({ cardId: rCard, title: "x" })).rejects.toThrow(/view-only/);
      await expect(v.comment.create({ cardId: rCard, body: "x" })).rejects.toThrow(/view-only/);
      await expect(v.card.setArchived({ cardId: rCard, archived: true })).rejects.toThrow(/view-only/);
      await expect(v.boardAccess.setMember({ boardId: restricted, userId: u.member, role: "VIEWER" })).rejects.toThrow(/FORBIDDEN|managers/);
    });

    it("editor works on tasks but can't change the board's setup or access", async () => {
      const e = callerAs(u.editor);
      const card = await e.card.create({ boardId: restricted, columnId: rCol, title: "editor task" });
      await e.comment.create({ cardId: card.id, body: "editor comment" });
      await expect(e.column.create({ boardId: restricted, name: "x" })).rejects.toThrow(/managers/);
      await expect(e.boardAccess.setVisibility({ boardId: restricted, visibility: "WORKSPACE" })).rejects.toThrow(/FORBIDDEN|managers/);
    });

    it("manager configures and manages access, without escalation", async () => {
      const mg = callerAs(u.manager);
      await expect(mg.column.create({ boardId: restricted, name: "Review" })).resolves.toBeTruthy();
      await expect(mg.column.update({ columnId: rCol, requiresApproval: false })).resolves.toBeTruthy();
      await expect(mg.boardAccess.setMember({ boardId: restricted, userId: u.outsider, role: "EDITOR" })).rejects.toThrow(
        /members of this workspace/,
      );
      await expect(mg.boardAccess.setMember({ boardId: restricted, userId: u.admin, role: "VIEWER" })).rejects.toThrow(/admins already/);
      await expect(mg.board.archive({ boardId: restricted })).rejects.toThrow(/admin/i);
      // Postgres also refuses adding someone outside the workspace.
      await expect(
        asRole("app_user", u.manager, (c) =>
          c.query("insert into board_members (id, organization_id, board_id, user_id, role) values ('bm_x', $1, $2, $3, 'EDITOR')", [
            org.id,
            restricted,
            u.outsider,
          ]),
        ),
      ).rejects.toThrow(/row-level security|violates|foreign key/);
    });

    it("workspace admin has full access without a board role", async () => {
      const a = callerAs(u.admin);
      expect((await a.board.byId({ boardId: restricted })).access).toMatchObject({ role: "MANAGER", isWorkspaceAdmin: true });
    });

    it("another workspace's admin gets nothing, even with the ids", async () => {
      const o = callerAs(u.outsider);
      await expect(o.board.byId({ boardId: restricted })).rejects.toThrow(/NOT_FOUND/);
      await expect(o.card.byId({ cardId: rCard })).rejects.toThrow(/NOT_FOUND/);
      await expect(o.comment.create({ cardId: rCard, body: "x" })).rejects.toThrow(/NOT_FOUND/);
    });

    it("unauthenticated requests are rejected", async () => {
      await expect(callerAs(null).boardAccess.get({ boardId: restricted })).rejects.toThrow(/UNAUTHORIZED/);
    });
  });

  describe("changes take effect immediately", () => {
    it("role change and revocation", async () => {
      const admin = callerAs(u.admin);
      await admin.boardAccess.setMember({ boardId: restricted, userId: u.viewer, role: "EDITOR" });
      await expect(callerAs(u.viewer).comment.create({ cardId: rCard, body: "now an editor" })).resolves.toBeTruthy();
      await admin.boardAccess.removeMember({ boardId: restricted, userId: u.viewer });
      await expect(callerAs(u.viewer).card.byId({ cardId: rCard })).rejects.toThrow(/NOT_FOUND/);
      await admin.boardAccess.setMember({ boardId: restricted, userId: u.viewer, role: "VIEWER" });
    });

    it("a member can't change visibility, even directly in Postgres", async () => {
      await expect(
        asRole("app_user", u.member, (c) => c.query("update boards set visibility = 'RESTRICTED' where id = $1", [workspaceBoard])),
      ).rejects.toThrow(/only board managers and workspace admins/);
    });

    it("access changes are audited", async () => {
      const { rows } = await db.query("select count(*)::int n from audit_logs where action = 'BOARD_ACCESS_CHANGED' and entity_id = $1", [restricted]);
      expect(rows[0].n).toBeGreaterThanOrEqual(4);
    });
  });

  describe("security review hardening", () => {
    it("history of a deleted restricted card stays restricted; cleanups need manage", async () => {
      const admin = callerAs(u.admin);
      const doomed = await admin.card.create({ boardId: restricted, columnId: rCol, title: `${SECRET} doomed` });
      await admin.comment.create({ cardId: doomed.id, body: "will be deleted" });
      await admin.card.setArchived({ cardId: doomed.id, archived: true });
      await admin.card.delete({ cardId: doomed.id, confirm: true });
      // Every audit row about it (including CARD_DELETED, which has no card)
      // keeps the restricted board and stays invisible to a non-member.
      const rows = await db.query("select board_id from audit_logs where entity_id = $1 or (metadata->>'title') like $2", [
        doomed.id,
        `${SECRET}%`,
      ]);
      expect(rows.rows.length).toBeGreaterThan(0);
      expect(rows.rows.every((r) => r.board_id === restricted)).toBe(true);
      await asRole("app_user", u.member, async (c) => {
        const { rows: seen } = await c.query("select count(*)::int n from audit_logs where board_id = $1 or entity_id = $1", [restricted]);
        expect(seen[0].n).toBe(0);
      });
      await expect(callerAs(u.editor).card.pendingFileCleanups({ boardId: restricted })).rejects.toThrow(/managers/);
      await expect(callerAs(u.member).card.pendingFileCleanups({ boardId: restricted })).rejects.toThrow(/NOT_FOUND/);
    });

    it("a viewer can't save the board as a template, nor into another workspace", async () => {
      await expect(
        callerAs(u.viewer).workflowTemplate.saveFromBoard({ organizationId: org.id, boardId: restricted, name: "leak" }),
      ).rejects.toThrow(/managers/);
      await expect(
        callerAs(u.admin).workflowTemplate.saveFromBoard({ organizationId: otherOrg.id, boardId: restricted, name: "leak" }),
      ).rejects.toThrow(/own workspace/);
    });

    it("automations can't target someone without access to the board", async () => {
      await expect(
        callerAs(u.admin).automation.create({
          organizationId: org.id,
          boardId: restricted,
          name: "assign outsider",
          trigger: "CARD_ASSIGNED",
          action: "ASSIGN_USER",
          actionUserId: u.member,
        }),
      ).rejects.toThrow(/doesn't have access/);
    });

    it("cards can't borrow another board's column or card type", async () => {
      const a = callerAs(u.admin);
      const wType = await a.cardType.create({ organizationId: org.id, boardId: workspaceBoard, name: "W type", color: "#22C55E" });
      await expect(a.card.create({ boardId: restricted, columnId: wCol, title: "x" })).rejects.toThrow(/column isn't on this board/);
      await expect(a.card.create({ boardId: restricted, columnId: rCol, title: "x", cardTypeId: wType.id })).rejects.toThrow(
        /card type isn't on this board/,
      );
      await expect(a.card.update({ cardId: rCard, cardTypeId: wType.id })).rejects.toThrow(/card type isn't on this board/);
    });

    it("Postgres: viewers can't write audit rows or touch automation runs; editors can't change setup", async () => {
      await expect(
        asRole("app_user", u.viewer, (c) =>
          c.query(
            "insert into audit_logs (id, organization_id, action, entity_type, entity_id, board_id) values ('al_x', $1, 'CARD_UPDATED', 'card', 'x', $2)",
            [org.id, restricted],
          ),
        ),
      ).rejects.toThrow(/row-level security|violates/);
      await asRole("app_user", u.admin, async (c) => {
        const { rowCount } = await c.query("delete from audit_logs where board_id = $1", [restricted]);
        expect(rowCount).toBe(0); // append-only for users, even admins
      });
      await expect(
        asRole("app_user", u.editor, (c) =>
          c.query("insert into columns (id, organization_id, board_id, name, position, updated_at) values ('col_x', $1, $2, 'x', 'z', now())", [
            org.id,
            restricted,
          ]),
        ),
      ).rejects.toThrow(/row-level security|violates/);
    });
  });
});
