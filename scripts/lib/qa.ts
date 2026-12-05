/// Dedicated QA accounts and workspace for smoke tests
/// (docs/runbooks/release-policy.md).
///
/// - Two logins, admin and member, on the reserved `.test` domain (no real
///   person can own them, and no email is ever sent: accounts are created
///   pre-confirmed and the member is added without an invite).
/// - They belong ONLY to the "Kelbara QA" workspace (slug `kelbara-qa`).
///   Provisioning refuses to continue if either belongs anywhere else, or
///   if that slug belongs to anyone who isn't a QA account.
/// - The Supabase secret key is used only here, to create the logins.
///   Smoke tests sign in normally with the stored passwords.
/// - Credentials live in the clone's untracked shared state (mode 600) and
///   are never printed.
import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { PrismaClient } from "@prisma/client";
import { EnvGuardError, sharedLocalStateDir } from "./env-profile";
import { seedBuiltInTemplates } from "../../src/server/services/workflowTemplate.service";
import { createBoardAsActor } from "../../src/server/services/board.service";
import { createCard } from "../../src/server/services/card.service";

export type QaTarget = "production" | "local";
type Login = { email: string; password: string };

export type QaCredentials = {
  baseUrl: string;
  /// The smoke test refuses to act in any workspace with another name.
  workspaceName: string;
  admin: Login;
  member?: Login;
  /// Workspace member with no role on the restricted QA board.
  noAccess?: Login;
};

export const QA_WORKSPACE = "Kelbara QA";
export const QA_SLUG = "kelbara-qa";
const QA_USERS = {
  admin: { email: "qa-admin@kelbara.test", fullName: "QA Admin" },
  member: { email: "qa-member@kelbara.test", fullName: "QA Member" },
  noAccess: { email: "qa-noaccess@kelbara.test", fullName: "QA No Access" },
} as const;

/// Restricted board for board-level access checks: qa-member is a VIEWER,
/// qa-noaccess has no role. Its card title is unique so search leaks show up.
export const QA_RESTRICTED_BOARD = "QA Restricted";
export const QA_RESTRICTED_CARD = "QA restricted sample 9f3c";

/// Boards covering every template; "QA Smoke" is the one the smoke test edits.
const QA_BOARDS: { name: string; template: string | null; cards: string[] }[] = [
  { name: "QA Smoke", template: "GENERAL_PM", cards: [] },
  { name: "QA Software", template: "IT_DEV", cards: ["QA sample: login page", "QA sample: fix export bug"] },
  { name: "QA Construction", template: "CONSTRUCTION", cards: ["QA sample: framing inspection", "QA sample: punch list"] },
  { name: "QA General PM", template: "GENERAL_PM", cards: ["QA sample: kickoff", "QA sample: weekly report"] },
  { name: "QA Blank", template: null, cards: [] },
  { name: QA_RESTRICTED_BOARD, template: "GENERAL_PM", cards: [QA_RESTRICTED_CARD] },
];

export function qaCredentialsPath(target: QaTarget): string {
  return path.join(sharedLocalStateDir(), `qa-${target}.json`);
}

export function readQaCredentials(target: QaTarget): QaCredentials {
  const file = qaCredentialsPath(target);
  if (target === "local" && !fs.existsSync(file)) {
    // The synthetic seed's accounts; their workspace is the local QA target.
    return {
      baseUrl: "http://localhost:3000",
      workspaceName: "Harbor Street Market & Kitchen",
      admin: { email: "admin@kelbara.test", password: "kelbara-local-password" },
      member: { email: "member@kelbara.test", password: "kelbara-local-password" },
    };
  }
  if (!fs.existsSync(file)) {
    throw new EnvGuardError(`No QA credentials for ${target}. Run \`npm run qa:account:prod\` first.`);
  }
  const parsed = JSON.parse(fs.readFileSync(file, "utf8")) as QaCredentials;
  if (!parsed.admin) throw new EnvGuardError(`${path.basename(file)} is from an older format. Re-run qa:account:prod.`);
  return parsed;
}

type AdminClient = Pick<SupabaseClient, "auth">;

async function findAuthUser(admin: AdminClient, email: string) {
  for (let page = 1; page <= 50; page++) {
    const { data, error } = await admin.auth.admin.listUsers({ page, perPage: 200 });
    if (error) throw new EnvGuardError(`Couldn't list auth users: ${error.message}`);
    const found = data.users.find((u) => u.email?.toLowerCase() === email);
    if (found) return found;
    if (data.users.length < 200) return undefined;
  }
  return undefined;
}

/// Creates or confirms one QA login. Never touches an account that isn't
/// marked `kelbara_qa`; only sets a password when none is stored.
async function ensureLogin(admin: AdminClient, role: keyof typeof QA_USERS, stored?: Login) {
  const { email, fullName } = QA_USERS[role];
  const existing = await findAuthUser(admin, email);
  if (existing && existing.user_metadata?.kelbara_qa !== true) {
    throw new EnvGuardError(`${email} exists but isn't marked as a QA account. Not touching it.`);
  }
  if (existing && stored) return { id: existing.id, login: stored, email, fullName };

  const password = crypto.randomBytes(24).toString("base64url");
  if (existing) {
    const { error } = await admin.auth.admin.updateUserById(existing.id, { password });
    if (error) throw new EnvGuardError(`Couldn't reset the ${role} QA password: ${error.message}`);
    console.log(`  ${role}: existed without stored credentials, password reset`);
    return { id: existing.id, login: { email, password }, email, fullName };
  }
  const { data, error } = await admin.auth.admin.createUser({
    email,
    password,
    email_confirm: true,
    user_metadata: { full_name: fullName, kelbara_qa: true },
  });
  if (error || !data.user) throw new EnvGuardError(`Couldn't create the ${role} QA account: ${error?.message}`);
  console.log(`  ${role}: created ${email} (pre-confirmed, no email sent)`);
  return { id: data.user.id, login: { email, password }, email, fullName };
}

/// Provisions the QA logins, workspace, memberships and boards. Idempotent.
export async function provisionQa(params: {
  supabaseUrl: string;
  secretKey: string;
  directUrl: string;
  baseUrl: string;
  target?: QaTarget;
}) {
  const admin = createClient(params.supabaseUrl, params.secretKey, {
    auth: { autoRefreshToken: false, persistSession: false },
  });
  const file = qaCredentialsPath(params.target ?? "production");
  const stored = fs.existsSync(file) ? (JSON.parse(fs.readFileSync(file, "utf8")) as Partial<QaCredentials>) : {};

  const qaAdmin = await ensureLogin(admin, "admin", stored.admin);
  const qaMember = await ensureLogin(admin, "member", stored.member);
  const qaNoAccess = await ensureLogin(admin, "noAccess", stored.noAccess);
  const credentials: QaCredentials = {
    baseUrl: params.baseUrl,
    workspaceName: QA_WORKSPACE,
    admin: qaAdmin.login,
    member: qaMember.login,
    noAccess: qaNoAccess.login,
  };
  fs.writeFileSync(file, JSON.stringify(credentials, null, 2), { mode: 0o600 });

  const prisma = new PrismaClient({ datasources: { db: { url: params.directUrl } } });
  try {
    const qaIds = new Set([qaAdmin.id, qaMember.id, qaNoAccess.id]);

    // Isolation first: the QA users may belong to the QA workspace only,
    // and the QA slug may hold QA users only.
    const theirs = await prisma.membership.findMany({
      where: { userId: { in: [...qaIds] } },
      select: { organization: { select: { slug: true } } },
    });
    const elsewhere = theirs.filter((m) => m.organization.slug !== QA_SLUG);
    if (elsewhere.length > 0) {
      throw new EnvGuardError(`A QA account belongs to ${elsewhere.length} other workspace(s). Stopping without changes.`);
    }
    let org = await prisma.organization.findUnique({ where: { slug: QA_SLUG } });
    if (org) {
      const members = await prisma.membership.findMany({ where: { organizationId: org.id }, select: { userId: true } });
      if (members.some((m) => !qaIds.has(m.userId))) {
        throw new EnvGuardError(`Workspace slug "${QA_SLUG}" has non-QA members. Stopping without changes.`);
      }
    }

    for (const u of [qaAdmin, qaMember, qaNoAccess]) {
      await prisma.user.upsert({
        where: { id: u.id },
        update: { email: u.email },
        create: { id: u.id, email: u.email, fullName: u.fullName },
      });
    }

    if (!org) {
      org = await prisma.organization.create({ data: { name: QA_WORKSPACE, slug: QA_SLUG } });
      await prisma.membership.create({
        data: { organizationId: org.id, userId: qaAdmin.id, role: "ADMIN", status: "ACTIVE" },
      });
      await seedBuiltInTemplates(prisma, org.id);
      console.log(`  created workspace "${QA_WORKSPACE}"`);
    }
    const organizationId = org.id;
    for (const u of [qaMember, qaNoAccess]) {
      await prisma.membership.upsert({
        where: { organizationId_userId: { organizationId, userId: u.id } },
        update: { role: "MEMBER", status: "ACTIVE" },
        create: { organizationId, userId: u.id, role: "MEMBER", status: "ACTIVE" },
      });
    }

    for (const spec of QA_BOARDS) {
      const existing = await prisma.board.findFirst({ where: { organizationId, name: spec.name, archivedAt: null } });
      if (existing) continue;
      const template = spec.template
        ? await prisma.workflowTemplate.findFirstOrThrow({ where: { organizationId, key: spec.template } })
        : null;
      const board = await createBoardAsActor(prisma, {
        organizationId,
        actorId: qaAdmin.id,
        name: spec.name,
        description: "Synthetic QA data. Safe to modify.",
        templateId: template?.id,
      });
      const first = await prisma.column.findFirst({
        where: { boardId: board.id, isDoneColumn: false, requiresApproval: false },
        orderBy: { position: "asc" },
      });
      // No due dates or assignees: nothing here triggers reminders or emails.
      for (const title of first ? spec.cards : []) {
        await createCard(prisma, { organizationId, actorId: qaAdmin.id, boardId: board.id, columnId: first!.id, title });
      }
      console.log(`  created board "${spec.name}"`);
    }
    // Restricted board: only the admin (implicitly) and qa-member as VIEWER.
    const restricted = await prisma.board.findFirstOrThrow({ where: { organizationId, name: QA_RESTRICTED_BOARD, archivedAt: null } });
    await prisma.board.update({ where: { id: restricted.id }, data: { visibility: "RESTRICTED" } });
    await prisma.boardMember.upsert({
      where: { boardId_userId: { boardId: restricted.id, userId: qaMember.id } },
      update: { role: "VIEWER" },
      create: { organizationId, boardId: restricted.id, userId: qaMember.id, role: "VIEWER" },
    });
    await prisma.boardMember.deleteMany({ where: { boardId: restricted.id, userId: qaNoAccess.id } });
    console.log(`  QA workspace ready: ${QA_BOARDS.length} boards (1 restricted), admin + member + no-access member, isolated`);
  } finally {
    await prisma.$disconnect();
  }
}
