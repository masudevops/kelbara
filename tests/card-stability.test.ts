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

/// Core stability (roadmap S1/S2): parent/child loops at any depth,
/// including concurrent writes; archive / restore / admin-only permanent
/// delete; archived cards staying out of every read path; and
/// "blocked since" tracking the current blocked period.
describe("card stability", () => {
  const db = new Client({ connectionString: process.env.DIRECT_URL });
  const orgIds: string[] = [];
  const userIds: string[] = [];

  let org: TestOrg;
  let adminId: string;
  let memberId: string;
  let boardId: string;
  let columnId: string;
  let blockedColumnId: string;

  const card = (title: string) => callerAs(memberId).card.create({ boardId, columnId, title });

  beforeAll(async () => {
    await db.connect();
    org = await createTestOrg(db, "Card Stability Org");
    orgIds.push(org.id);

    adminId = (await createTestUser(db)).id;
    memberId = (await createTestUser(db)).id;
    userIds.push(adminId, memberId);
    await addMember(db, org.id, adminId, "ADMIN");
    await addMember(db, org.id, memberId, "MEMBER");

    const caller = callerAs(adminId);
    boardId = (await caller.board.create({ organizationId: org.id, name: "Stability" })).id;
    columnId = (await caller.column.create({ boardId, name: "To Do" })).id;
    blockedColumnId = (await caller.column.create({ boardId, name: "On Hold" })).id;
    await caller.column.update({ columnId: blockedColumnId, isBlockedColumn: true });
  });

  afterAll(async () => {
    await deleteTestOrgs(db, orgIds);
    await deleteTestUsers(db, userIds);
    await db.end();
  });

  describe("parent/child loops", () => {
    it("rejects a direct loop (A under B while B is under A)", async () => {
      const caller = callerAs(memberId);
      const a = await card("Direct A");
      const b = await card("Direct B");
      await caller.card.update({ cardId: b.id, parentCardId: a.id });

      await expect(caller.card.update({ cardId: a.id, parentCardId: b.id })).rejects.toThrow(/loop/);
    });

    it("rejects an indirect loop at any depth (A→B→C→D→E, then A under E)", async () => {
      const caller = callerAs(memberId);
      const chain = [];
      for (const name of ["A", "B", "C", "D", "E"]) chain.push(await card(`Deep ${name}`));
      for (let i = 1; i < chain.length; i++) {
        await caller.card.update({ cardId: chain[i].id, parentCardId: chain[i - 1].id });
      }

      await expect(caller.card.update({ cardId: chain[0].id, parentCardId: chain[4].id })).rejects.toThrow(/loop/);
      await expect(caller.card.update({ cardId: chain[1].id, parentCardId: chain[3].id })).rejects.toThrow(/loop/);
      // Moving a subtree elsewhere in the tree is still fine.
      await expect(caller.card.update({ cardId: chain[3].id, parentCardId: chain[1].id })).resolves.toBeTruthy();
    });

    it("concurrent opposite parent changes can't both commit", async () => {
      for (let round = 0; round < 5; round++) {
        const a = await card(`Race A${round}`);
        const b = await card(`Race B${round}`);

        const results = await Promise.allSettled([
          callerAs(memberId).card.update({ cardId: a.id, parentCardId: b.id }),
          callerAs(adminId).card.update({ cardId: b.id, parentCardId: a.id }),
        ]);
        expect(results.filter((r) => r.status === "fulfilled")).toHaveLength(1);

        const { rows } = await db.query(
          "select id, parent_card_id from cards where id = any($1)",
          [[a.id, b.id]],
        );
        const parents = new Map(rows.map((r) => [r.id, r.parent_card_id]));
        expect(parents.get(a.id) === b.id && parents.get(b.id) === a.id).toBe(false);
      }
    });
  });

  describe("archive, restore, permanent delete", () => {
    it("a member can archive and restore; archived cards drop out of board, search, My Work and dashboard counts", async () => {
      const member = callerAs(memberId);
      const target = await card("Archive me zebra-7741");
      await member.card.setAssignees({ cardId: target.id, assignees: [{ userId: memberId }] });
      await member.card.toggleBlocked({ cardId: target.id, isBlocked: true, blockedReason: "waiting" });

      const today = new Date().toISOString().slice(0, 10);
      const boardStats = async () =>
        (await member.dashboard.overview({ organizationId: org.id, today })).boards.find((b) => b.id === boardId)!;
      const statsBefore = await boardStats();
      await member.card.setArchived({ cardId: target.id, archived: true });

      const ids = async () => ({
        board: (await member.card.listByBoard({ boardId })).map((c) => c.id),
        search: (await member.search.query({ organizationId: org.id, query: "zebra-7741" })).cards.map((c) => c.id),
        myWork: (await member.card.listAssignedToMe({ organizationId: org.id })).map((c) => c.id),
        archived: (await member.card.listArchived({ boardId })).map((c) => c.id),
      });

      const archived = await ids();
      expect(archived.board).not.toContain(target.id);
      expect(archived.search).not.toContain(target.id);
      expect(archived.myWork).not.toContain(target.id);
      expect(archived.archived).toContain(target.id);
      const statsAfter = await boardStats();
      expect(statsAfter.open).toBe(statsBefore.open - 1);
      expect(statsAfter.blocked).toBe(statsBefore.blocked - 1);

      await member.card.setArchived({ cardId: target.id, archived: false });
      const restored = await ids();
      expect(restored.board).toContain(target.id);
      expect(restored.search).toContain(target.id);
      expect(restored.myWork).toContain(target.id);
      expect(restored.archived).not.toContain(target.id);

      const log = await member.auditLog.listByCard({ cardId: target.id });
      const archiveEvents = log
        .filter((e) => e.action === "CARD_UPDATED" && e.metadata && typeof e.metadata === "object" && "archived" in e.metadata)
        .map((e) => (e.metadata as { archived: boolean }).archived);
      expect(archiveEvents.sort()).toEqual([false, true]);
    });

    it("an archived card is read-only until restored", async () => {
      const member = callerAs(memberId);
      const target = await card("Read-only while archived");
      await member.card.setArchived({ cardId: target.id, archived: true });

      await expect(member.card.update({ cardId: target.id, title: "Edited" })).rejects.toThrow(/archived/);
      await expect(
        member.card.move({ cardId: target.id, columnId: blockedColumnId, beforePosition: null, afterPosition: null }),
      ).rejects.toThrow(/archived/);
      await expect(member.card.toggleBlocked({ cardId: target.id, isBlocked: true })).rejects.toThrow(/archived/);
    });

    it("archived cards can't become a parent or a blocker, and drop out of their parent's sub-tasks", async () => {
      const member = callerAs(memberId);
      const parent = await card("Parent with archived child");
      const child = await card("Child to archive");
      const other = await card("Wants archived link");
      await member.card.update({ cardId: child.id, parentCardId: parent.id });
      await member.card.setArchived({ cardId: child.id, archived: true });

      expect((await member.card.byId({ cardId: parent.id })).children.map((c) => c.id)).not.toContain(child.id);
      await expect(member.card.update({ cardId: other.id, parentCardId: child.id })).rejects.toThrow(/archived/);
      await expect(
        member.card.toggleBlocked({ cardId: other.id, isBlocked: true, blockedByCardId: child.id }),
      ).rejects.toThrow(/archived/);

      // An existing link to a card that's archived later is kept, and flagged.
      await member.card.setArchived({ cardId: child.id, archived: false });
      await member.card.toggleBlocked({ cardId: other.id, isBlocked: true, blockedByCardId: child.id });
      await member.card.setArchived({ cardId: child.id, archived: true });
      const fetched = await member.card.byId({ cardId: other.id });
      expect(fetched.blockedByCard?.id).toBe(child.id);
      expect(fetched.blockedByCard?.archivedAt).not.toBeNull();
    });

    it("permanent delete is admin-only and archived-only, and is audited", async () => {
      const target = await card("Delete candidate");

      // Admin can't delete a live card.
      await expect(callerAs(adminId).card.delete({ cardId: target.id, confirm: true })).rejects.toThrow(/Archive/);

      await callerAs(memberId).card.setArchived({ cardId: target.id, archived: true });
      // Member can't delete even an archived card.
      await expect(callerAs(memberId).card.delete({ cardId: target.id, confirm: true })).rejects.toThrow(/admin/i);

      await callerAs(adminId).card.delete({ cardId: target.id, confirm: true });
      const { rowCount } = await db.query("select 1 from cards where id = $1", [target.id]);
      expect(rowCount).toBe(0);

      const { rows } = await db.query(
        "select actor_id, metadata from audit_logs where action = 'CARD_DELETED' and entity_id = $1",
        [target.id],
      );
      expect(rows).toHaveLength(1);
      expect(rows[0].actor_id).toBe(adminId);
      expect(rows[0].metadata).toMatchObject({ title: "Delete candidate", boardId });
    });

    it("delete requires the explicit confirm flag", async () => {
      const target = await card("Needs confirm");
      await callerAs(adminId).card.setArchived({ cardId: target.id, archived: true });
      await expect(
        // @ts-expect-error — the API refuses a delete without confirm: true
        callerAs(adminId).card.delete({ cardId: target.id }),
      ).rejects.toThrow();
    });

    it("cards on a deleted (archived) board drop out of search and My Work", async () => {
      const admin = callerAs(adminId);
      const otherBoard = await admin.board.create({ organizationId: org.id, name: "Soon gone" });
      const otherColumn = await admin.column.create({ boardId: otherBoard.id, name: "Col" });
      const target = await admin.card.create({ boardId: otherBoard.id, columnId: otherColumn.id, title: "Orphan quokka-1185" });
      await admin.card.setAssignees({ cardId: target.id, assignees: [{ userId: memberId }] });

      await admin.board.archive({ boardId: otherBoard.id });

      const member = callerAs(memberId);
      expect((await member.search.query({ organizationId: org.id, query: "quokka-1185" })).cards).toHaveLength(0);
      expect((await member.card.listAssignedToMe({ organizationId: org.id })).map((c) => c.id)).not.toContain(target.id);
    });

    it("a column holding only archived cards explains why it can't be deleted", async () => {
      const admin = callerAs(adminId);
      const col = await admin.column.create({ boardId, name: "Only archived" });
      const target = await admin.card.create({ boardId, columnId: col.id, title: "Hidden resident" });
      await admin.card.setArchived({ cardId: target.id, archived: true });

      await expect(admin.column.delete({ columnId: col.id })).rejects.toThrow(/archived card/);
    });
  });

  describe("blocked since", () => {
    const blockedSince = async (cardId: string) => (await callerAs(memberId).card.byId({ cardId })).blockedSince;

    it("is the start of the current blocked period; editing the reason doesn't reset it", async () => {
      const member = callerAs(memberId);
      const target = await card("Blocked clock");
      expect(await blockedSince(target.id)).toBeNull();

      await member.card.toggleBlocked({ cardId: target.id, isBlocked: true, blockedReason: "parts" });
      const first = await blockedSince(target.id);
      expect(first).toBeInstanceOf(Date);

      await member.card.toggleBlocked({ cardId: target.id, isBlocked: true, blockedReason: "parts, still" });
      expect((await blockedSince(target.id))?.getTime()).toBe(first!.getTime());

      await member.card.toggleBlocked({ cardId: target.id, isBlocked: false });
      expect(await blockedSince(target.id)).toBeNull();

      await member.card.toggleBlocked({ cardId: target.id, isBlocked: true });
      const second = await blockedSince(target.id);
      expect(second!.getTime()).toBeGreaterThan(first!.getTime());
    });

    it("covers blocks that come from moving into (and out of) a blocked column", async () => {
      const member = callerAs(memberId);
      const target = await card("Column blocked");

      await member.card.move({ cardId: target.id, columnId: blockedColumnId, beforePosition: null, afterPosition: null });
      const since = await blockedSince(target.id);
      expect(since).toBeInstanceOf(Date);

      await member.card.move({ cardId: target.id, columnId, beforePosition: null, afterPosition: null });
      expect(await blockedSince(target.id)).toBeNull();

      const created = await member.card.create({ boardId, columnId: blockedColumnId, title: "Born blocked" });
      expect(await blockedSince(created.id)).toBeInstanceOf(Date);
    });
  });

  describe("archived cards are read-only everywhere", () => {
    it("every write path refuses an archived card; reads still work; restore re-enables writes", async () => {
      const admin = callerAs(adminId);
      const member = callerAs(memberId);
      const target = await card("Fully read-only");
      const other = await card("Live neighbour");

      const cardType = await admin.cardType.create({ organizationId: org.id, boardId, name: "RO Type", color: "#3B82F6" });
      await member.card.update({ cardId: target.id, cardTypeId: cardType.id });
      const field = await admin.customField.createDefinition({
        organizationId: org.id,
        cardTypeId: cardType.id,
        name: "Notes",
        fieldType: "TEXT",
      });
      const label = await admin.label.create({ organizationId: org.id, name: `RO ${Date.now()}`, color: "#22C55E" });
      const item = await member.checklist.create({ cardId: target.id, text: "Step" });
      const comment = await member.comment.create({ cardId: target.id, body: "Before archive" });
      const attachment = await member.attachment.create({
        cardId: target.id,
        fileName: "plan.pdf",
        storagePath: `${org.id}/${target.id}/00000000-plan.pdf`,
        mimeType: "application/pdf",
        sizeBytes: 10,
      });
      await admin.card.setApprover({ cardId: target.id, approverId: memberId });

      await member.card.setArchived({ cardId: target.id, archived: true });

      const refused: [string, () => Promise<unknown>][] = [
        ["card.update", () => member.card.update({ cardId: target.id, title: "x" })],
        ["card.update parent", () => member.card.update({ cardId: target.id, parentCardId: other.id })],
        ["card.move", () => member.card.move({ cardId: target.id, columnId: blockedColumnId, beforePosition: null, afterPosition: null })],
        ["card.toggleBlocked", () => member.card.toggleBlocked({ cardId: target.id, isBlocked: true, blockedByCardId: other.id })],
        ["card.setAssignees", () => member.card.setAssignees({ cardId: target.id, assignees: [{ userId: memberId }] })],
        ["card.setLabels", () => member.card.setLabels({ cardId: target.id, labelIds: [label.id] })],
        ["card.setApprover", () => admin.card.setApprover({ cardId: target.id, approverId: adminId })],
        ["card.approve", () => member.card.approve({ cardId: target.id, approved: true })],
        ["comment.create", () => member.comment.create({ cardId: target.id, body: "After archive" })],
        ["comment.update", () => member.comment.update({ commentId: comment.id, body: "Edited" })],
        ["comment.delete", () => member.comment.delete({ commentId: comment.id })],
        ["comment.delete (admin)", () => admin.comment.delete({ commentId: comment.id })],
        ["checklist.create", () => member.checklist.create({ cardId: target.id, text: "More" })],
        ["checklist.toggle", () => member.checklist.toggle({ itemId: item.id, isDone: true })],
        ["checklist.delete", () => member.checklist.delete({ itemId: item.id })],
        ["customField.setValue", () => member.customField.setValue({ cardId: target.id, fieldDefinitionId: field.id, value: "x" })],
        [
          "attachment.create",
          () =>
            member.attachment.create({
              cardId: target.id,
              fileName: "late.pdf",
              storagePath: `${org.id}/${target.id}/11111111-late.pdf`,
              mimeType: "application/pdf",
              sizeBytes: 10,
            }),
        ],
        ["attachment.delete", () => member.attachment.delete({ attachmentId: attachment.id })],
      ];
      for (const [name, attempt] of refused) {
        await expect(attempt(), name).rejects.toThrow(/archived/);
      }
      // Nothing was written by the refused calls.
      const { rows } = await db.query(
        "select (select count(*) from comments where card_id = $1)::int as comments, (select count(*) from checklist_items where card_id = $1)::int as items, (select count(*) from attachments where card_id = $1)::int as files",
        [target.id],
      );
      expect(rows[0]).toEqual({ comments: 1, items: 1, files: 1 });

      // Reads still work.
      expect((await member.card.byId({ cardId: target.id })).archivedAt).not.toBeNull();
      expect(await member.comment.list({ cardId: target.id })).toHaveLength(1);
      expect(await member.attachment.list({ cardId: target.id })).toHaveLength(1);
      await expect(member.customField.listValues({ cardId: target.id })).resolves.toBeDefined();
      await expect(member.auditLog.listByCard({ cardId: target.id })).resolves.toBeDefined();

      // Restore re-enables writes.
      await member.card.setArchived({ cardId: target.id, archived: false });
      await expect(member.comment.create({ cardId: target.id, body: "After restore" })).resolves.toBeTruthy();
      await expect(member.checklist.toggle({ itemId: item.id, isDone: true })).resolves.toBeTruthy();
    });

    it("cards on a deleted board are read-only and can't be created", async () => {
      const admin = callerAs(adminId);
      const gone = await admin.board.create({ organizationId: org.id, name: "Deleted board RO" });
      const col = await admin.column.create({ boardId: gone.id, name: "Col" });
      const target = await admin.card.create({ boardId: gone.id, columnId: col.id, title: "On a deleted board" });
      await admin.board.archive({ boardId: gone.id });

      await expect(admin.comment.create({ cardId: target.id, body: "hi" })).rejects.toThrow(/board has been deleted/);
      await expect(admin.card.update({ cardId: target.id, title: "x" })).rejects.toThrow(/board has been deleted/);
      await expect(admin.card.create({ boardId: gone.id, columnId: col.id, title: "New" })).rejects.toThrow(/deleted/);
    });

    it("an archived child drops out of its parent's rollups", async () => {
      const admin = callerAs(adminId);
      const type = await admin.cardType.create({ organizationId: org.id, boardId, name: "Rollup Type", color: "#F59E0B" });
      const cost = await admin.customField.createDefinition({ organizationId: org.id, cardTypeId: type.id, name: "Cost", fieldType: "NUMBER" });
      const total = await admin.customField.createDefinition({
        organizationId: org.id,
        cardTypeId: type.id,
        name: "Total",
        fieldType: "ROLLUP",
        rollup: { sourceFieldId: cost.id, aggregate: "SUM" },
      });
      const parent = await card("Rollup parent");
      await admin.card.update({ cardId: parent.id, cardTypeId: type.id });
      for (const [title, value] of [["Kid 1", "10"], ["Kid 2", "5"]] as const) {
        const kid = await card(title);
        await admin.card.update({ cardId: kid.id, cardTypeId: type.id, parentCardId: parent.id });
        await admin.customField.setValue({ cardId: kid.id, fieldDefinitionId: cost.id, value });
        if (title === "Kid 2") await admin.card.setArchived({ cardId: kid.id, archived: true });
      }

      const values = await admin.customField.listValues({ cardId: parent.id });
      expect(values.find((v) => v.fieldDefinitionId === total.id)?.value).toBe("10");
      const byBoard = await admin.customField.listValuesByBoard({ boardId });
      expect(byBoard.values[parent.id]?.[total.id]).toBe("10");
    });
  });

  describe("attachment files", () => {
    it("an attachment path must belong to the card it's recorded on", async () => {
      const member = callerAs(memberId);
      const a = await card("Path owner");
      const b = await card("Path thief");
      const attempt = (storagePath: string) =>
        member.attachment.create({ cardId: b.id, fileName: "f.pdf", storagePath, mimeType: "application/pdf", sizeBytes: 1 });

      await expect(attempt(`${org.id}/${a.id}/123-f.pdf`)).rejects.toThrow(/doesn't belong/);
      await expect(attempt(`other-org/${b.id}/123-f.pdf`)).rejects.toThrow(/doesn't belong/);
      await expect(attempt(`${org.id}/${b.id}/../${a.id}/f.pdf`)).rejects.toThrow(/doesn't belong/);
      await expect(attempt(`${org.id}/${b.id}/123-f.pdf`)).resolves.toBeTruthy();

      // Board cards carry the attachment count (card face, roadmap 1.6).
      const onBoard = (await member.card.listByBoard({ boardId })).find((c) => c.id === b.id)!;
      expect(onBoard._count.attachments).toBe(1);
    });

    it("permanent delete records the card's own files for cleanup after commit; cleanup is admin-only and stays pending on failure", async () => {
      const admin = callerAs(adminId);
      const target = await card("Has files");
      const own = `${org.id}/${target.id}/aaaa-own.pdf`;
      await callerAs(memberId).attachment.create({ cardId: target.id, fileName: "own.pdf", storagePath: own, mimeType: "application/pdf", sizeBytes: 1 });
      // A row pointing at another card's file (e.g. written before path
      // validation existed) must never be cleaned up through this card.
      const foreign = await card("Foreign file owner");
      await db.query(
        "insert into attachments (id, organization_id, card_id, uploaded_by_id, file_name, storage_path, mime_type, size_bytes) values ($1, $2, $3, $4, 'x.pdf', $5, 'application/pdf', 1)",
        [`att_${Date.now()}`, org.id, target.id, memberId, `${org.id}/${foreign.id}/bbbb-x.pdf`],
      );

      await admin.card.setArchived({ cardId: target.id, archived: true });
      const result = await admin.card.delete({ cardId: target.id, confirm: true });
      expect(result.pendingFiles).toBe(1);

      const { rows } = await db.query("select metadata from audit_logs where id = $1", [result.auditLogId]);
      expect(rows[0].metadata).toMatchObject({ title: "Has files", storagePaths: [own], storageCleanup: "pending" });
      expect((await admin.card.pendingFileCleanups({ boardId })).map((p) => p.auditLogId)).toContain(result.auditLogId);

      await expect(callerAs(memberId).card.cleanupFiles({ auditLogId: result.auditLogId })).rejects.toThrow(/admin/i);
      // No request/session in tests, so the storage call fails: the error is
      // reported and the cleanup stays pending for a retry.
      await expect(admin.card.cleanupFiles({ auditLogId: result.auditLogId })).rejects.toThrow(/couldn't be removed/);
      const after = await db.query("select metadata from audit_logs where id = $1", [result.auditLogId]);
      expect(after.rows[0].metadata.storageCleanup).toBe("pending");
      expect(after.rows[0].metadata.title).toBe("Has files");
    });

    it("cleanup of a delete with no files is a no-op, and other workspaces can't see or trigger it", async () => {
      const target = await card("No files");
      await callerAs(adminId).card.setArchived({ cardId: target.id, archived: true });
      const { auditLogId, pendingFiles } = await callerAs(adminId).card.delete({ cardId: target.id, confirm: true });
      expect(pendingFiles).toBe(0);
      await expect(callerAs(adminId).card.cleanupFiles({ auditLogId })).resolves.toEqual({ ok: true, removed: 0 });

      const outsiderOrg = await createTestOrg(db, "Cleanup Outsider Org");
      orgIds.push(outsiderOrg.id);
      const outsiderId = (await createTestUser(db)).id;
      userIds.push(outsiderId);
      await addMember(db, outsiderOrg.id, outsiderId, "ADMIN");
      await expect(callerAs(outsiderId).card.cleanupFiles({ auditLogId })).rejects.toThrow();
    });
  });

  describe("parent lock scope", () => {
    const lockSql = "select pg_advisory_xact_lock(hashtextextended('card-parent:' || $1, 0))";
    const within = <T>(promise: Promise<T>, ms: number) =>
      Promise.race([promise.then(() => "done" as const), new Promise<"timeout">((r) => setTimeout(() => r("timeout"), ms))]);

    it("is released when the transaction fails", async () => {
      const member = callerAs(memberId);
      const archivedParent = await card("Archived would-be parent");
      await member.card.setArchived({ cardId: archivedParent.id, archived: true });
      const child = await card("Child after failed attempt");
      // Takes the board lock, then fails (archived parent) and rolls back.
      await expect(member.card.update({ cardId: child.id, parentCardId: archivedParent.id })).rejects.toThrow(/archived/);

      const parent = await card("Real parent");
      expect(await within(member.card.update({ cardId: child.id, parentCardId: parent.id }), 3000)).toBe("done");
    });

    it("only serializes parent changes on the same board", async () => {
      const admin = callerAs(adminId);
      const otherBoardId = (await admin.board.create({ organizationId: org.id, name: "Lock neighbour" })).id;
      const otherColumnId = (await admin.column.create({ boardId: otherBoardId, name: "Col" })).id;
      const [p1, c1] = [await card("Same-board parent"), await card("Same-board child")];
      const p2 = await admin.card.create({ boardId: otherBoardId, columnId: otherColumnId, title: "Other parent" });
      const c2 = await admin.card.create({ boardId: otherBoardId, columnId: otherColumnId, title: "Other child" });

      const holder = new Client({ connectionString: process.env.DIRECT_URL });
      await holder.connect();
      try {
        await holder.query("begin");
        await holder.query(lockSql, [boardId]);

        // Another board isn't held up by this board's lock...
        expect(await within(admin.card.update({ cardId: c2.id, parentCardId: p2.id }), 3000)).toBe("done");
        // ...but a parent change on the locked board waits for it.
        const sameBoard = admin.card.update({ cardId: c1.id, parentCardId: p1.id });
        expect(await within(sameBoard, 500)).toBe("timeout");

        await holder.query("commit");
        expect(await within(sameBoard, 3000)).toBe("done");
      } finally {
        await holder.end();
      }
    });
  });

  it("a card can't be moved into another board's column", async () => {
    const admin = callerAs(adminId);
    const otherBoardId = (await admin.board.create({ organizationId: org.id, name: "Move target" })).id;
    const foreignColumn = (await admin.column.create({ boardId: otherBoardId, name: "Foreign" })).id;
    const target = await card("Stays home");
    await expect(
      admin.card.move({ cardId: target.id, columnId: foreignColumn, beforePosition: null, afterPosition: null }),
    ).rejects.toThrow(/own board/);
  });
});
