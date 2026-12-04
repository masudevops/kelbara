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

/// Covers Epic 19 (@mentions in comments): who gets notified, and that
/// mention ids taken from an untrusted comment body can't reach anyone
/// outside the workspace.
describe("comment @mentions", () => {
  const db = new Client({ connectionString: process.env.DIRECT_URL });
  const orgIds: string[] = [];
  const userIds: string[] = [];

  let org: TestOrg;
  let authorId: string;
  let anaId: string;
  let boId: string;
  let outsiderId: string;
  let boardId: string;
  let columnId: string;

  const notificationsOf = async (userId: string, cardId: string) =>
    (await callerAs(userId).notification.list({ organizationId: org.id })).filter((n) => n.cardId === cardId);

  beforeAll(async () => {
    await db.connect();
    org = await createTestOrg(db, "Mentions Org");
    orgIds.push(org.id);
    const [author, ana, bo, outsider] = await Promise.all([
      createTestUser(db),
      createTestUser(db),
      createTestUser(db),
      createTestUser(db),
    ]);
    authorId = author.id;
    anaId = ana.id;
    boId = bo.id;
    outsiderId = outsider.id;
    userIds.push(authorId, anaId, boId, outsiderId);
    await addMember(db, org.id, authorId, "ADMIN");
    await addMember(db, org.id, anaId, "MEMBER");
    await addMember(db, org.id, boId, "MEMBER");
    // outsiderId deliberately not a member

    const board = await callerAs(authorId).board.create({ organizationId: org.id, name: "Board" });
    boardId = board.id;
    columnId = (await callerAs(authorId).column.create({ boardId, name: "To Do" })).id;
  });

  afterAll(async () => {
    await deleteTestOrgs(db, orgIds);
    await deleteTestUsers(db, userIds);
    await db.end();
  });

  it("notifies a mentioned member", async () => {
    const card = await callerAs(authorId).card.create({ boardId, columnId, title: "Mention target" });
    await callerAs(authorId).comment.create({ cardId: card.id, body: `<@${anaId}> can you check the rebar?` });

    const notes = await notificationsOf(anaId, card.id);
    expect(notes.map((n) => n.type)).toEqual(["MENTION"]);
    expect(notes[0].message).toContain("mentioned you on: Mention target");
  });

  it("ignores outsiders and self-mentions without failing the comment", async () => {
    const card = await callerAs(authorId).card.create({ boardId, columnId, title: "Outsider" });
    await expect(
      callerAs(authorId).comment.create({ cardId: card.id, body: `<@${outsiderId}> <@${authorId}> hello` }),
    ).resolves.toBeTruthy();

    // The outsider can't even list this org's notifications (RLS), so check directly.
    const { rowCount } = await db.query("select 1 from notifications where card_id = $1 and type = 'MENTION'", [card.id]);
    expect(rowCount).toBe(0);
  });

  it("a mentioned assignee gets the mention, not also a 'new comment' notification", async () => {
    const card = await callerAs(authorId).card.create({ boardId, columnId, title: "Assigned and mentioned" });
    await callerAs(authorId).card.setAssignees({ cardId: card.id, assignees: [{ userId: boId }] });
    await callerAs(authorId).comment.create({ cardId: card.id, body: `<@${boId}> over to you` });

    const types = (await notificationsOf(boId, card.id)).map((n) => n.type).sort();
    expect(types).toEqual(["CARD_ASSIGNED", "MENTION"]);
  });

  it("an edit only notifies people it newly mentions", async () => {
    const card = await callerAs(authorId).card.create({ boardId, columnId, title: "Edited" });
    const comment = await callerAs(authorId).comment.create({ cardId: card.id, body: `<@${anaId}> first draft` });
    await callerAs(authorId).comment.update({
      commentId: comment.id,
      body: `<@${anaId}> second draft, also <@${boId}>`,
    });

    expect((await notificationsOf(anaId, card.id)).filter((n) => n.type === "MENTION")).toHaveLength(1);
    expect((await notificationsOf(boId, card.id)).filter((n) => n.type === "MENTION")).toHaveLength(1);
  });
});
