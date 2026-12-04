import { describe, it, expect, beforeAll, afterAll } from "vitest";
import { Client } from "pg";
import { callerAs } from "./helpers/caller";
import { createTestUser, deleteTestOrgs, deleteTestUsers } from "./helpers/fixtures";

/// Regression: a user creating a workspace whose name another (invisible,
/// under RLS) workspace already uses got a unique-constraint 500 instead
/// of a suffixed slug. Found by the e2e run on 2026-12-03.
describe("organization.create", () => {
  const db = new Client({ connectionString: process.env.DIRECT_URL });
  const orgIds: string[] = [];
  const userIds: string[] = [];

  beforeAll(async () => {
    await db.connect();
  });

  afterAll(async () => {
    await deleteTestOrgs(db, orgIds);
    await deleteTestUsers(db, userIds);
    await db.end();
  });

  it("gives a second user a suffixed slug when the name is taken by someone else's workspace", async () => {
    const [first, second] = await Promise.all([createTestUser(db), createTestUser(db)]);
    userIds.push(first.id, second.id);
    const name = `Slug Collision ${Date.now()}`;

    const a = await callerAs(first.id).organization.create({ name });
    orgIds.push(a.id);
    const b = await callerAs(second.id).organization.create({ name });
    orgIds.push(b.id);

    expect(b.slug).not.toBe(a.slug);
    expect(b.slug.startsWith(a.slug + "-")).toBe(true);
    expect(b.name).toBe(name);

    // The second creator really is the admin of their own workspace.
    const members = await callerAs(second.id).membership.list({ organizationId: b.id });
    expect(members).toEqual([expect.objectContaining({ userId: second.id, role: "ADMIN" })]);
  });
});
