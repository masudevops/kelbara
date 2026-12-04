/// Dedicated QA accounts for smoke tests (docs/runbooks/release-policy.md).
/// The QA user belongs only to its own "Kelbara QA" workspace and never to
/// a customer workspace. Credentials live in the clone's shared, untracked
/// state directory (mode 600) and are never printed.
import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";
import { createClient } from "@supabase/supabase-js";
import { EnvGuardError, sharedLocalStateDir } from "./env-profile";

export type QaTarget = "production" | "local";

export type QaCredentials = {
  baseUrl: string;
  email: string;
  password: string;
  /// The smoke test refuses to act in any workspace with another name.
  workspaceName: string;
};

/// `.test` is reserved (RFC 2606): no real person can own this address,
/// and no email is ever sent (the account is created pre-confirmed).
export const QA_EMAIL = "qa-smoke@kelbara.test";
export const QA_WORKSPACE = "Kelbara QA";

export function qaCredentialsPath(target: QaTarget): string {
  return path.join(sharedLocalStateDir(), `qa-${target}.json`);
}

export function readQaCredentials(target: QaTarget): QaCredentials {
  const file = qaCredentialsPath(target);
  if (target === "local" && !fs.existsSync(file)) {
    // The synthetic seed's admin; its workspace is the local QA target.
    return {
      baseUrl: "http://localhost:3000",
      email: "admin@kelbara.test",
      password: "kelbara-local-password",
      workspaceName: "Harbor Street Market & Kitchen",
    };
  }
  if (!fs.existsSync(file)) {
    throw new EnvGuardError(`No QA credentials for ${target}. Run \`npm run qa:account:prod\` first.`);
  }
  return JSON.parse(fs.readFileSync(file, "utf8")) as QaCredentials;
}

/// Creates (or confirms) the production QA user via the Supabase admin API.
/// Idempotent. It refuses to touch an existing account that isn't marked
/// as the QA account, and only rotates the QA password when no stored
/// credentials exist.
export async function ensureQaAccount(params: { supabaseUrl: string; secretKey: string; baseUrl: string }) {
  const admin = createClient(params.supabaseUrl, params.secretKey, {
    auth: { autoRefreshToken: false, persistSession: false },
  });
  const file = qaCredentialsPath("production");
  const stored = fs.existsSync(file);

  let existing: { id: string; user_metadata?: Record<string, unknown> } | undefined;
  for (let page = 1; page <= 50 && !existing; page++) {
    const { data, error } = await admin.auth.admin.listUsers({ page, perPage: 200 });
    if (error) throw new EnvGuardError(`Couldn't list auth users: ${error.message}`);
    existing = data.users.find((u) => u.email?.toLowerCase() === QA_EMAIL);
    if (data.users.length < 200) break;
  }

  if (existing && existing.user_metadata?.kelbara_qa !== true) {
    throw new EnvGuardError(`${QA_EMAIL} exists but isn't marked as the QA account. Not touching it.`);
  }
  if (existing && stored) {
    console.log(`  QA account exists; credentials already stored (${path.basename(file)}).`);
    return { created: false };
  }

  const password = crypto.randomBytes(24).toString("base64url");
  if (existing) {
    const { error } = await admin.auth.admin.updateUserById(existing.id, { password });
    if (error) throw new EnvGuardError(`Couldn't reset the QA password: ${error.message}`);
    console.log("  QA account existed without stored credentials: password reset.");
  } else {
    const { error } = await admin.auth.admin.createUser({
      email: QA_EMAIL,
      password,
      email_confirm: true,
      user_metadata: { full_name: "Kelbara QA", kelbara_qa: true },
    });
    if (error) throw new EnvGuardError(`Couldn't create the QA account: ${error.message}`);
    console.log(`  created QA account ${QA_EMAIL} (pre-confirmed; no email sent).`);
  }

  const credentials: QaCredentials = { baseUrl: params.baseUrl, email: QA_EMAIL, password, workspaceName: QA_WORKSPACE };
  fs.writeFileSync(file, JSON.stringify(credentials, null, 2), { mode: 0o600 });
  return { created: !existing };
}
