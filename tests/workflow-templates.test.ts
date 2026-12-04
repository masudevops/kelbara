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

/// Proves Build #5's data-driven template architecture: templates are
/// per-org rows (not globals), custom "save as template" produces an
/// independent snapshot, applying a template to a new board creates the
/// right columns/card types and records sourceTemplateId, and none of
/// this crosses tenant boundaries.
describe("workflow templates", () => {
  const db = new Client({ connectionString: process.env.DIRECT_URL });
  const orgIds: string[] = [];
  const userIds: string[] = [];

  let orgA: TestOrg;
  let orgB: TestOrg;
  let adminAId: string;
  let adminBId: string;

  beforeAll(async () => {
    await db.connect();
    orgA = await createTestOrg(db, "Templates Org A");
    orgB = await createTestOrg(db, "Templates Org B");
    orgIds.push(orgA.id, orgB.id);

    const adminA = await createTestUser(db);
    adminAId = adminA.id;
    userIds.push(adminAId);
    await addMember(db, orgA.id, adminAId, "ADMIN");

    const adminB = await createTestUser(db);
    adminBId = adminB.id;
    userIds.push(adminBId);
    await addMember(db, orgB.id, adminBId, "ADMIN");
  });

  afterAll(async () => {
    await deleteTestOrgs(db, orgIds);
    await deleteTestUsers(db, userIds);
    await db.end();
  });

  it("a template saved from a board captures its current columns and card types", async () => {
    const caller = callerAs(adminAId);
    const board = await caller.board.create({ organizationId: orgA.id, name: "Custom Flow" });

    await caller.column.create({ boardId: board.id, name: "Backlog" });
    await caller.column.create({ boardId: board.id, name: "Doing" });
    await caller.cardType.create({ organizationId: orgA.id, boardId: board.id, name: "Ticket", color: "#3B82F6" });

    const saved = await caller.workflowTemplate.saveFromBoard({
      organizationId: orgA.id,
      boardId: board.id,
      name: "My Custom Workflow",
    });

    expect(saved.isBuiltIn).toBe(false);
    expect(saved.createdById).toBe(adminAId);

    const templates = await caller.workflowTemplate.list({ organizationId: orgA.id });
    const found = templates.find((t) => t.id === saved.id)!;
    expect(found.columns.map((c) => c.name)).toEqual(["Backlog", "Doing"]);
    expect(found.cardTypes.map((c) => c.name)).toEqual(["Ticket"]);
  });

  it("applying a template to a new board creates matching columns/card types and sets sourceTemplateId", async () => {
    const caller = callerAs(adminAId);
    const templates = await caller.workflowTemplate.list({ organizationId: orgA.id });
    const custom = templates.find((t) => t.name === "My Custom Workflow")!;

    const board = await caller.board.create({
      organizationId: orgA.id,
      name: "Applied From Custom",
      templateId: custom.id,
    });

    expect(board.sourceTemplateId).toBe(custom.id);

    const boardWithColumns = await caller.board.byId({ boardId: board.id });
    const cardTypes = await caller.cardType.list({ boardId: board.id });
    expect(boardWithColumns.columns.map((c) => c.name)).toEqual(["Backlog", "Doing"]);
    expect(cardTypes.map((c) => c.name)).toEqual(["Ticket"]);
  });

  it("a template in one org is invisible to another org, even when queried by id", async () => {
    const callerA = callerAs(adminAId);
    const callerB = callerAs(adminBId);

    const templatesA = await callerA.workflowTemplate.list({ organizationId: orgA.id });
    const customTemplateId = templatesA.find((t) => t.name === "My Custom Workflow")!.id;

    // Org B member passing org A's id as the organizationId gets RLS-filtered, not org A's data.
    const crossQuery = await callerB.workflowTemplate.list({ organizationId: orgA.id });
    expect(crossQuery.map((t) => t.id)).not.toContain(customTemplateId);

    // Org B member cannot delete org A's template.
    await expect(callerB.workflowTemplate.delete({ templateId: customTemplateId })).rejects.toThrow();

    // The template must still exist for org A afterward.
    const stillThere = await callerA.workflowTemplate.list({ organizationId: orgA.id });
    expect(stillThere.map((t) => t.id)).toContain(customTemplateId);
  });

  it("deleting a custom template does not affect boards already created from it", async () => {
    const caller = callerAs(adminAId);
    const templates = await caller.workflowTemplate.list({ organizationId: orgA.id });
    const custom = templates.find((t) => t.name === "My Custom Workflow")!;

    const boards = await caller.board.list({ organizationId: orgA.id });
    const boardId = boards.find((b) => b.name === "Applied From Custom")!.id;

    await caller.workflowTemplate.delete({ templateId: custom.id });

    // The board's columns/card types are its own rows, independent of the
    // template — deleting the template only nulls out the informational
    // back-reference (Board.sourceTemplateId: onDelete SetNull).
    const board = await caller.board.byId({ boardId });
    expect(board.sourceTemplateId).toBeNull();
    expect(board.columns.map((c) => c.name)).toEqual(["Backlog", "Doing"]);

    const templatesAfter = await caller.workflowTemplate.list({ organizationId: orgA.id });
    expect(templatesAfter.map((t) => t.id)).not.toContain(custom.id);
  });
  // Sign-off gate carried by templates (Epic 16 follow-up).
  it("a new Construction board's Complete column requires sign-off, and only that one", async () => {
    const userId = (await createTestUser(db)).id;
    userIds.push(userId);
    const caller = callerAs(userId);
    // organization.create seeds the built-in templates (the raw fixture doesn't).
    const org = await caller.organization.create({ name: `Signoff Template ${Date.now()}` });
    orgIds.push(org.id);
    const construction = (await caller.workflowTemplate.list({ organizationId: org.id })).find(
      (t) => t.key === "CONSTRUCTION",
    )!;
    expect(construction.columns.filter((c) => c.requiresApproval).map((c) => c.name)).toEqual(["Complete"]);

    const board = await caller.board.create({ organizationId: org.id, name: "Site", templateId: construction.id });
    const columns = (await caller.board.byId({ boardId: board.id })).columns;
    expect(columns.filter((c) => c.requiresApproval).map((c) => c.name)).toEqual(["Complete"]);
  });

  it("save-as-template carries the sign-off gate to boards created from it", async () => {
    const caller = callerAs(adminAId);
    const source = await caller.board.create({ organizationId: orgA.id, name: "Gated Flow" });
    await caller.column.create({ boardId: source.id, name: "Doing" });
    const done = await caller.column.create({ boardId: source.id, name: "Signed Off" });
    await caller.column.update({ columnId: done.id, requiresApproval: true });

    const saved = await caller.workflowTemplate.saveFromBoard({
      organizationId: orgA.id,
      boardId: source.id,
      name: "Gated Workflow",
    });
    const copy = await caller.board.create({ organizationId: orgA.id, name: "From Gated", templateId: saved.id });
    const columns = (await caller.board.byId({ boardId: copy.id })).columns;
    expect(columns.map((c) => [c.name, c.requiresApproval])).toEqual([
      ["Doing", false],
      ["Signed Off", true],
    ]);
  });

  it("the migration backfill gates Complete on existing workspaces' Construction template", async () => {
    // Simulate a workspace seeded before the change, then re-run the
    // backfill statement from the migration.
    const userId = (await createTestUser(db)).id;
    userIds.push(userId);
    const org = await callerAs(userId).organization.create({ name: `Backfill ${Date.now()}` });
    orgIds.push(org.id);
    await db.query(
      `update workflow_template_columns set requires_approval = false
       where template_id in (select id from workflow_templates where organization_id = $1)`,
      [org.id],
    );
    const migration = (await import("node:fs")).readFileSync(
      "prisma/migrations/20261204030000_template_column_requires_approval/migration.sql",
      "utf8",
    );
    await db.query(migration.slice(migration.indexOf("UPDATE")));

    const { rows } = await db.query(
      `select c.name from workflow_template_columns c join workflow_templates t on t.id = c.template_id
       where t.organization_id = $1 and c.requires_approval order by t.key`,
      [org.id],
    );
    expect(rows.map((r) => r.name)).toEqual(["Complete"]);
  });
});
