/// Synthetic seed data for the LOCAL Supabase stack only. Run via
/// `npm run db:local:seed` (or as part of `db:local:setup` / `db:local:reset`).
///
/// Everything here is invented — no real customer data. The scenarios mirror
/// the kinds of boards a multi-site restaurant business runs (construction,
/// opening readiness, operations, IT) so every template and dashboard state
/// is exercised: overdue, due today/tomorrow/this week, blocked (by reason
/// and by another task), awaiting sign-off, unassigned, sub-tasks,
/// checklists, comments, an empty Blank board, and a second workspace for
/// tenant-isolation checks.
///
/// Uses the app's own services (template seeding, board creation, card
/// lifecycle) through a superuser connection (DIRECT_URL — RLS is bypassed,
/// as there's no logged-in session), so seeded rows and audit history look
/// exactly like real usage. Idempotent: re-running deletes and recreates the
/// seeded workspaces (matched by slug) and reuses the local Auth users.
import { PrismaClient } from "@prisma/client";
import { createClient } from "@supabase/supabase-js";
import { assertLocalTargets } from "../scripts/lib/env-profile";
import { seedBuiltInTemplates } from "../src/server/services/workflowTemplate.service";
import { createBoardAsActor } from "../src/server/services/board.service";
import {
  createCard,
  updateCard,
  moveCard,
  toggleBlocked,
  setCardAssignees,
  setCardLabels,
  setCardApprover,
  setCardApproval,
} from "../src/server/services/card.service";
import { createChecklistItem, toggleChecklistItem } from "../src/server/services/checklist.service";
import { createComment } from "../src/server/services/comment.service";

if (process.env.KELBARA_ENV !== "development" && process.env.KELBARA_ENV !== "test") {
  throw new Error("The seed only runs against the local stack (KELBARA_ENV=development|test). Use `npm run db:local:seed`.");
}
assertLocalTargets(process.env);

/// Shared password for every seeded local account. Local stack only.
export const LOCAL_SEED_PASSWORD = "kelbara-local-password";

const prisma = new PrismaClient({ datasources: { db: { url: process.env.DIRECT_URL } } });

const supabaseAdmin = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.SUPABASE_SECRET_KEY!, {
  auth: { autoRefreshToken: false, persistSession: false },
});

// ---------------------------------------------------------------------------
// People
// ---------------------------------------------------------------------------

const PEOPLE = {
  alex: { email: "admin@kelbara.test", fullName: "Alex Rivera" },
  priya: { email: "pm@kelbara.test", fullName: "Priya Shah" },
  sam: { email: "member@kelbara.test", fullName: "Sam Okafor" },
  jordan: { email: "outsider@kelbara.test", fullName: "Jordan Lee" },
} as const;
type PersonKey = keyof typeof PEOPLE;

async function ensureAuthUser(email: string, fullName: string): Promise<string> {
  for (let page = 1; ; page++) {
    const { data, error } = await supabaseAdmin.auth.admin.listUsers({ page, perPage: 200 });
    if (error) throw error;
    const existing = data.users.find((u) => u.email === email);
    if (existing) return existing.id;
    if (data.users.length < 200) break;
  }
  const { data, error } = await supabaseAdmin.auth.admin.createUser({
    email,
    password: LOCAL_SEED_PASSWORD,
    email_confirm: true,
    user_metadata: { full_name: fullName },
  });
  if (error) throw error;
  return data.user.id;
}

// ---------------------------------------------------------------------------
// Scenario definitions
// ---------------------------------------------------------------------------

type Assignee = PersonKey | `contact:${string}`;

type CardSpec = {
  title: string;
  column: string;
  type?: string;
  priority?: "LOW" | "MEDIUM" | "HIGH" | "URGENT";
  startIn?: number;
  dueIn?: number;
  assignees?: Assignee[];
  description?: string;
  location?: string;
  blocked?: { reason?: string; by?: string };
  approver?: PersonKey;
  approved?: boolean;
  parent?: string;
  checklist?: [string, boolean][];
  comments?: [PersonKey, string][];
  labels?: string[];
};

type BoardSpec = {
  name: string;
  description?: string;
  template: "IT_DEV" | "CONSTRUCTION" | "GENERAL_PM" | null;
  cards: CardSpec[];
};

type OrgSpec = {
  name: string;
  slug: string;
  members: [PersonKey, "ADMIN" | "MEMBER"][];
  contacts: string[];
  labels: [string, string][];
  boards: BoardSpec[];
};

const ORGS: OrgSpec[] = [
  {
    name: "Harbor Street Market & Kitchen",
    slug: "harbor-street",
    members: [
      ["alex", "ADMIN"],
      ["priya", "MEMBER"],
      ["sam", "MEMBER"],
    ],
    contacts: ["Brightline Electric", "CoolAir Mechanical", "Summit Signs"],
    labels: [
      ["urgent", "#C1440E"],
      ["vendor", "#6554C0"],
      ["permit", "#D98324"],
    ],
    boards: [
      {
        name: "Lakeside — Construction",
        description: "New Lakeside location build-out.",
        template: "CONSTRUCTION",
        cards: [
          { title: "MEP drawing amendment and release", column: "Complete", priority: "HIGH", dueIn: -12, assignees: ["priya"], approver: "alex", approved: true },
          { title: "Weekly OAC meeting", column: "Scheduled", dueIn: 0, assignees: ["alex", "priya"], description: "Owner / architect / contractor sync.\n\n- Schedule review\n- Open RFIs\n- Inspections" },
          { title: "HVAC installation", column: "In Progress", priority: "HIGH", startIn: -5, dueIn: 3, assignees: ["contact:CoolAir Mechanical", "sam"], location: "Roof / Kitchen", checklist: [["Rough-in ductwork", true], ["Set rooftop unit", true], ["Balance airflow", false]] },
          { title: "Vent hood installation", column: "Scheduled", priority: "HIGH", startIn: 4, dueIn: 6, assignees: ["sam"], blocked: { by: "HVAC installation" }, location: "Kitchen line" },
          { title: "Kitchen equipment delivery", column: "Scheduled", dueIn: 1, assignees: ["priya"], labels: ["vendor"] },
          { title: "Certificate of Occupancy", column: "Backlog", priority: "URGENT", dueIn: 30, assignees: ["alex"], labels: ["permit"] },
          { title: "Electrical inspection", column: "Inspection / Review", type: "Inspection", priority: "HIGH", dueIn: -2, assignees: ["contact:Brightline Electric"], approver: "alex", parent: "Certificate of Occupancy", labels: ["permit"] },
          { title: "Fire inspection", column: "Backlog", type: "Inspection", dueIn: 10, parent: "Certificate of Occupancy", labels: ["permit"] },
          { title: "Health inspection", column: "Backlog", type: "Inspection", dueIn: 14, parent: "Certificate of Occupancy", labels: ["permit"] },
          { title: "Final punch-list completion", column: "Backlog", type: "Punch List", dueIn: 25, checklist: [["Touch-up paint", false], ["Replace cracked tile", false], ["Label breaker panel", false]] },
          { title: "Grease interceptor permit", column: "In Progress", priority: "URGENT", dueIn: -1, blocked: { reason: "Waiting on city plan review comments" }, labels: ["permit", "urgent"], comments: [["priya", "City said 5 business days — following up Friday."]] },
        ],
      },
      {
        name: "Lakeside — Opening Readiness",
        template: "GENERAL_PM",
        cards: [
          { title: "Grocery inventory preparation", column: "In Progress", dueIn: 5, assignees: ["sam"] },
          { title: "Vendor onboarding", column: "In Progress", priority: "HIGH", dueIn: 2, assignees: ["priya"], labels: ["vendor"], checklist: [["Produce supplier", true], ["Meat supplier", true], ["Dry goods", false], ["Beverages", false]] },
          { title: "Employee hiring", column: "To Do", priority: "HIGH", dueIn: 7, assignees: ["alex"] },
          { title: "Staff training", column: "To Do", type: "Milestone", dueIn: 21 },
          { title: "POS configuration", column: "Review", dueIn: 1, assignees: ["sam"] },
          { title: "Restaurant opening preparation", column: "To Do", type: "Milestone", priority: "URGENT", dueIn: 35, assignees: ["alex", "priya"] },
          { title: "Grand opening marketing", column: "To Do", dueIn: 28 },
        ],
      },
      {
        name: "Riverside — Operations",
        template: "GENERAL_PM",
        cards: [
          { title: "Exterior signage", column: "In Progress", dueIn: 4, assignees: ["contact:Summit Signs"] },
          { title: "Fire inspection", column: "To Do", type: "Milestone", priority: "HIGH", dueIn: -3, assignees: ["alex"] },
          { title: "Grease trap cleaning", column: "Done", dueIn: -6, assignees: ["sam"] },
          { title: "Health inspection", column: "To Do", priority: "HIGH", dueIn: 9 },
          { title: "Certificate of Occupancy", column: "Review", priority: "URGENT", dueIn: 12, assignees: ["alex"] },
          { title: "Wood panel installation", column: "In Progress", dueIn: 0, assignees: ["sam"] },
          { title: "Food warmer installation", column: "To Do", dueIn: 6, blocked: { reason: "Electrical circuit not yet run" } },
          { title: "Beverage refrigerator procurement", column: "Review", dueIn: 3, assignees: ["priya"], labels: ["vendor"] },
          { title: "Fuchka station setup", column: "To Do", dueIn: 15 },
          { title: "Menu updates", column: "Done", dueIn: -10, assignees: ["priya"] },
          { title: "Restaurant cleaning", column: "In Progress", type: "Task", dueIn: 1, assignees: ["sam"] },
          { title: "Outdoor seating preparation", column: "To Do", dueIn: 20 },
        ],
      },
      {
        name: "IT & Systems",
        template: "IT_DEV",
        cards: [
          { title: "Website enhancements", column: "In Progress", type: "Feature", dueIn: 8, assignees: ["sam"] },
          { title: "Catering menu updates", column: "Code Review", type: "Task", dueIn: 2, assignees: ["sam"] },
          { title: "TV menu deployment", column: "To Do", type: "Feature", dueIn: 5 },
          { title: "POS integration", column: "In Progress", type: "Feature", priority: "HIGH", dueIn: -4, assignees: ["sam"], blocked: { reason: "Waiting on POS vendor API credentials" } },
          { title: "Infrastructure improvements", column: "Backlog", type: "Task", priority: "LOW" },
          { title: "Security updates", column: "To Do", type: "Task", priority: "URGENT", dueIn: 0, assignees: ["sam"] },
          { title: "Bug fixes", column: "Done", type: "Bug", dueIn: -3, assignees: ["sam"] },
        ],
      },
      {
        name: "Scratchpad",
        description: "Blank board with no columns — exercises empty states.",
        template: null,
        cards: [],
      },
    ],
  },
  {
    // Second tenant: nothing here should ever be visible to Harbor Street users.
    name: "Northwind Studio",
    slug: "northwind-studio",
    members: [["jordan", "ADMIN"]],
    contacts: [],
    labels: [],
    boards: [
      {
        name: "Product Roadmap",
        template: "IT_DEV",
        cards: [
          { title: "Northwind private: pricing page", column: "In Progress", type: "Feature", dueIn: 2, assignees: ["jordan"] },
          { title: "Northwind private: billing bug", column: "To Do", type: "Bug", priority: "HIGH", dueIn: -1, assignees: ["jordan"], blocked: { reason: "Needs repro" } },
          { title: "Northwind private: launch", column: "Backlog", type: "Task", dueIn: 30 },
        ],
      },
    ],
  },
];

// ---------------------------------------------------------------------------

function daysFromToday(days: number): string {
  const d = new Date();
  d.setUTCHours(0, 0, 0, 0);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString();
}

async function seedOrg(spec: OrgSpec, userIds: Record<PersonKey, string>) {
  // Re-runs start clean: deleting an org cascades to everything under it.
  await prisma.organization.deleteMany({ where: { slug: spec.slug } });
  const org = await prisma.organization.create({ data: { name: spec.name, slug: spec.slug } });
  const organizationId = org.id;
  const actorId = userIds[spec.members[0][0]];

  for (const [person, role] of spec.members) {
    await prisma.membership.create({ data: { organizationId, userId: userIds[person], role, status: "ACTIVE" } });
  }
  await seedBuiltInTemplates(prisma, organizationId);

  const contacts = new Map<string, string>();
  for (const name of spec.contacts) {
    const contact = await prisma.contact.create({ data: { organizationId, name } });
    contacts.set(name, contact.id);
  }
  const labels = new Map<string, string>();
  for (const [name, color] of spec.labels) {
    const label = await prisma.label.create({ data: { organizationId, name, color } });
    labels.set(name, label.id);
  }

  for (const boardSpec of spec.boards) {
    const template = boardSpec.template
      ? await prisma.workflowTemplate.findFirstOrThrow({ where: { organizationId, key: boardSpec.template } })
      : null;
    const board = await createBoardAsActor(prisma, {
      organizationId,
      actorId,
      name: boardSpec.name,
      description: boardSpec.description,
      templateId: template?.id,
    });
    const [columns, cardTypes] = await Promise.all([
      prisma.column.findMany({ where: { boardId: board.id }, orderBy: { position: "asc" } }),
      prisma.cardType.findMany({ where: { boardId: board.id } }),
    ]);
    const cardIds = new Map<string, string>();

    for (const c of boardSpec.cards) {
      const target = columns.find((col) => col.name === c.column);
      if (!target) throw new Error(`Seed bug: no column "${c.column}" on ${boardSpec.name}`);
      const cardTypeId = c.type ? cardTypes.find((t) => t.name === c.type)?.id : undefined;
      if (c.type && !cardTypeId) throw new Error(`Seed bug: no card type "${c.type}" on ${boardSpec.name}`);

      // Start in the first column so every move goes through moveCard's
      // real rules (blocked-column flagging, sign-off gate).
      const card = await createCard(prisma, {
        organizationId,
        actorId,
        boardId: board.id,
        columnId: columns[0].id,
        title: c.title,
        cardTypeId,
        priority: c.priority,
      });
      cardIds.set(c.title, card.id);

      await updateCard(prisma, {
        organizationId,
        actorId,
        cardId: card.id,
        boardId: board.id,
        description: c.description,
        location: c.location,
        startDate: c.startIn === undefined ? undefined : daysFromToday(c.startIn),
        dueDate: c.dueIn === undefined ? undefined : daysFromToday(c.dueIn),
        parentCardId: c.parent ? cardIds.get(c.parent) : undefined,
      });

      if (c.assignees?.length) {
        await setCardAssignees(prisma, {
          organizationId,
          actorId,
          cardId: card.id,
          assignees: c.assignees.map((a) =>
            a.startsWith("contact:") ? { contactId: contacts.get(a.slice(8))! } : { userId: userIds[a as PersonKey] },
          ),
        });
      }
      if (c.labels?.length) {
        await setCardLabels(prisma, { organizationId, actorId, cardId: card.id, labelIds: c.labels.map((l) => labels.get(l)!) });
      }
      if (c.approver) {
        await setCardApprover(prisma, { organizationId, actorId, cardId: card.id, approverId: userIds[c.approver] });
        if (c.approved) {
          await setCardApproval(prisma, { organizationId, actorId: userIds[c.approver], cardId: card.id, approved: true });
        }
      }
      if (target.id !== columns[0].id) {
        await moveCard(prisma, { organizationId, actorId, cardId: card.id, columnId: target.id, beforePosition: null, afterPosition: null });
      }
      if (c.blocked) {
        await toggleBlocked(prisma, {
          organizationId,
          actorId,
          cardId: card.id,
          boardId: board.id,
          isBlocked: true,
          blockedReason: c.blocked.reason,
          blockedByCardId: c.blocked.by ? cardIds.get(c.blocked.by) : undefined,
        });
      }
      for (const [text, done] of c.checklist ?? []) {
        const item = await createChecklistItem(prisma, { organizationId, cardId: card.id, text });
        if (done) await toggleChecklistItem(prisma, { itemId: item.id, isDone: true, completedById: actorId });
      }
      for (const [person, body] of c.comments ?? []) {
        await createComment(prisma, { organizationId, cardId: card.id, authorId: userIds[person], body });
      }
    }
    console.log(`  ${spec.name} / ${boardSpec.name}: ${boardSpec.cards.length} tasks`);
  }
}

async function main() {
  const userIds = {} as Record<PersonKey, string>;
  for (const [key, person] of Object.entries(PEOPLE) as [PersonKey, (typeof PEOPLE)[PersonKey]][]) {
    const id = await ensureAuthUser(person.email, person.fullName);
    await prisma.user.upsert({
      where: { id },
      update: { email: person.email, fullName: person.fullName },
      create: { id, email: person.email, fullName: person.fullName },
    });
    userIds[key] = id;
  }

  for (const org of ORGS) {
    await seedOrg(org, userIds);
  }

  console.log(
    `\nLocal accounts (password "${LOCAL_SEED_PASSWORD}"): ` +
      Object.values(PEOPLE)
        .map((p) => p.email)
        .join(", "),
  );
}

main()
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
