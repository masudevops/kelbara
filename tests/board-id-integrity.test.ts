import { describe, it, expect, beforeAll, afterAll } from "vitest";
import { Client } from "pg";
import { callerAs } from "./helpers/caller";
import { createTestOrg, createTestUser, addMember, deleteTestOrgs, deleteTestUsers, type TestOrg } from "./helpers/fixtures";

/// Board access expand phase (roadmap S3/M8): board_id on card-owned rows
/// is derived by DB triggers from the authoritative parent, so neither the
/// app nor a client can set it wrongly, and a card's board can't change.
describe("board_id integrity", () => {
  const db = new Client({ connectionString: process.env.DIRECT_URL });
  const orgIds: string[] = [];
  const userIds: string[] = [];
  let org: TestOrg;
  let other: TestOrg;
  let userId: string;
  let boardId: string;
  let otherBoardId: string;
  let cardId: string;
  let cardTypeId: string;

  beforeAll(async () => {
    await db.connect();
    org = await createTestOrg(db, "Board Id Org");
    other = await createTestOrg(db, "Board Id Other Org");
    orgIds.push(org.id, other.id);
    userId = (await createTestUser(db)).id;
    userIds.push(userId);
    await addMember(db, org.id, userId, "ADMIN");
    const caller = callerAs(userId);
    boardId = (await caller.board.create({ organizationId: org.id, name: "B1" })).id;
    otherBoardId = (await caller.board.create({ organizationId: org.id, name: "B2" })).id;
    const col = await caller.column.create({ boardId, name: "To Do" });
    cardTypeId = (await caller.cardType.create({ organizationId: org.id, boardId, name: "T", color: "#3B82F6" })).id;
    cardId = (await caller.card.create({ boardId, columnId: col.id, title: "Card" })).id;
  });

  afterAll(async () => {
    await deleteTestOrgs(db, orgIds);
    await deleteTestUsers(db, userIds);
    await db.end();
  });

  it("fills board_id on rows written through the app", async () => {
    const caller = callerAs(userId);
    await caller.comment.create({ cardId, body: "hello" });
    await caller.checklist.create({ cardId, text: "step" });
    await caller.card.setAssignees({ cardId, assignees: [{ userId }] });
    const def = await caller.customField.createDefinition({ organizationId: org.id, cardTypeId, name: "F", fieldType: "TEXT" });
    const { rows } = await db.query(
      `select (select board_id from comments where card_id = $1) a,
              (select board_id from checklist_items where card_id = $1) b,
              (select board_id from card_assignees where card_id = $1) c,
              (select board_id from audit_logs where card_id = $1 limit 1) d,
              (select board_id from custom_field_definitions where id = $2) e`,
      [cardId, def.id],
    );
    expect(rows[0]).toEqual({ a: boardId, b: boardId, c: boardId, d: boardId, e: boardId });
  });

  it("overrides a client-supplied board_id with the card's", async () => {
    await db.query(
      "insert into comments (id, organization_id, card_id, author_id, body, board_id, updated_at) values ('cm_forged', $1, $2, $3, 'x', $4, now())",
      [org.id, cardId, userId, otherBoardId],
    );
    const { rows } = await db.query("select board_id from comments where id = 'cm_forged'");
    expect(rows[0].board_id).toBe(boardId);
    await db.query("update comments set board_id = $1 where id = 'cm_forged'", [otherBoardId]);
    const again = await db.query("select board_id from comments where id = 'cm_forged'");
    expect(again.rows[0].board_id).toBe(boardId);
  });

  it("rejects a row whose workspace differs from its card's", async () => {
    await expect(
      db.query(
        "insert into comments (id, organization_id, card_id, author_id, body, updated_at) values ('cm_cross', $1, $2, $3, 'x', now())",
        [other.id, cardId, userId],
      ),
    ).rejects.toThrow(/different workspace/);
  });

  it("a card's board and workspace can't change", async () => {
    await expect(db.query("update cards set board_id = $1 where id = $2", [otherBoardId, cardId])).rejects.toThrow(/immutable/);
    await expect(db.query("update cards set organization_id = $1 where id = $2", [other.id, cardId])).rejects.toThrow(
      /immutable/,
    );
  });

  it("a card-less row's board, once set, can't be cleared or moved", async () => {
    await db.query(
      "insert into audit_logs (id, organization_id, action, entity_type, entity_id, board_id) values ('al_guard', $1, 'BOARD_ACCESS_CHANGED', 'board', $2, $2)",
      [org.id, boardId],
    );
    await db.query("update audit_logs set board_id = null where id = 'al_guard'");
    await db.query("update audit_logs set board_id = $1 where id = 'al_guard'", [otherBoardId]);
    const { rows } = await db.query("select board_id from audit_logs where id = 'al_guard'");
    expect(rows[0].board_id).toBe(boardId);
    await expect(
      db.query(
        "insert into audit_logs (id, organization_id, action, entity_type, entity_id, board_id) values ('al_cross', $1, 'BOARD_ACCESS_CHANGED', 'board', 'x', $2)",
        [other.id, boardId],
      ),
    ).rejects.toThrow(/outside its workspace/);
  });
});
