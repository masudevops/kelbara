/// Post-deploy smoke test: `npm run qa:smoke` (local) or `npm run qa:smoke:prod`.
///
/// Signs in as the dedicated QA account, refuses to continue unless the
/// workspace it lands in is exactly the QA workspace, then exercises the
/// main flows on a "QA Smoke" board, cleaning up the task it creates.
/// Never touches any other workspace. Credentials are read from the
/// clone's shared state (scripts/lib/qa.ts) and never printed.
import os from "node:os";
import path from "node:path";
import { chromium, type Browser, type Page } from "playwright";
import { readQaCredentials, QA_WORKSPACE, type QaTarget } from "../lib/qa";

const target = (process.argv[2] ?? "local") as QaTarget;
if (target !== "local" && target !== "production") {
  console.error("Usage: tsx scripts/qa/smoke.ts <local|production>");
  process.exit(1);
}
const creds = readQaCredentials(target);
const base = creds.baseUrl.replace(/\/$/, "");
const BOARD = "QA Smoke";
const results: { name: string; ok: boolean; detail?: string }[] = [];
const errors: string[] = [];

/// The workspace the page is signed into, from the sidebar switcher's
/// accessible name ("Workspace: <name>. Switch workspace").
async function currentWorkspaceName(page: Page): Promise<string> {
  const label = await page.getByRole("button", { name: /Switch workspace/ }).first().getAttribute("aria-label");
  return label?.match(/^Workspace: (.*)\. Switch workspace$/)?.[1] ?? "";
}

/// Waits for sign-in to land in a workspace, failing fast (and clearly)
/// when the login rate limiter answers instead.
async function awaitSignedIn(page: Page) {
  const limited = page.getByText(/Too many requests/);
  await Promise.race([page.waitForURL(/\/w\/[^/]+/, { timeout: 30000 }), limited.waitFor({ timeout: 30000 })]);
  if (await limited.isVisible()) throw new Error(`login rate-limited: ${await limited.innerText()}`);
}

async function check(name: string, fn: () => Promise<string | void>) {
  try {
    const detail = await fn();
    results.push({ name, ok: true, detail: detail || undefined });
    console.log(`✓ ${name}${detail ? `: ${detail}` : ""}`);
  } catch (err) {
    results.push({ name, ok: false, detail: (err as Error).message.split("\n")[0] });
    console.log(`✗ ${name}: ${(err as Error).message.split("\n")[0]}`);
    throw err;
  }
}

function watch(page: Page) {
  page.on("pageerror", (e) => errors.push(`pageerror: ${e.message}`));
  page.on("console", (m) => {
    if (m.type() === "error" && !/React DevTools|Download the/.test(m.text())) errors.push(`console: ${m.text()}`);
  });
}

/// Signs in with normal credentials (never privileged keys) and returns the
/// workspace slug after checking it is exactly the QA workspace.
async function signIn(page: Page, who: "admin" | "member", login: { email: string; password: string }) {
  let slug = "";
  await check(`${who}: sign in`, async () => {
    await page.goto(`${base}/login`);
    await page.fill('input[type="email"]', login.email);
    await page.fill('input[type="password"]', login.password);
    await page.click('button[type="submit"]');
    await awaitSignedIn(page);
  });
  await check(`${who}: workspace guard`, async () => {
    slug = new URL(page.url()).pathname.split("/")[2];
    const name = await currentWorkspaceName(page);
    if (name !== creds.workspaceName) {
      throw new Error(`signed into "${name}", not "${creds.workspaceName}". Stopping before any change.`);
    }
    return creds.workspaceName;
  });
  return slug;
}

async function memberChecks(browser: Browser) {
  if (!creds.member) return;
  const page = await browser.newPage({ viewport: { width: 1400, height: 950 } });
  watch(page);
  const slug = await signIn(page, "member", creds.member);
  await check("member: dashboard and board", async () => {
    await page.getByRole("heading", { name: "Dashboard" }).waitFor({ timeout: 30000 });
    await page.goto(`${base}/w/${slug}/boards`);
    await page.getByRole("link", { name: /^QA Smoke/ }).first().click();
    await page.getByRole("navigation", { name: "Board views" }).waitFor({ timeout: 30000 });
  });
  await check("member: admin-only controls hidden", async () => {
    await page.goto(`${page.url().split("?")[0]}/settings`);
    await page.locator("#archived h2").waitFor({ timeout: 30000 });
    if (await page.getByRole("button", { name: "Delete board" }).count()) throw new Error("member sees Delete board");
  });
  await page.close();
}

async function main() {
  const browser = await chromium.launch();
  const page = await browser.newPage({ viewport: { width: 1400, height: 950 } });
  watch(page);
  let slug = "";
  try {
    await check("app loads", async () => {
      const res = await page.goto(`${base}/login`);
      if (!res?.ok()) throw new Error(`login page returned ${res?.status()}`);
    });

    await check("sign in (first run may create the workspace)", async () => {
      await page.fill('input[type="email"]', creds.admin.email);
      await page.fill('input[type="password"]', creds.admin.password);
      await page.click('button[type="submit"]');
      // Sign-in passes through /onboarding, which forwards members to their
      // workspace; only a user without one stays on the form.
      const onboardingForm = page.locator('input[placeholder="Acme Construction"]');
      await Promise.race([page.waitForURL(/\/w\/[^/]+/, { timeout: 30000 }), onboardingForm.waitFor({ timeout: 30000 })]);
      if (!/\/w\/[^/]+/.test(page.url()) && (await onboardingForm.isVisible())) {
        // First run of a fresh QA account: create its own workspace.
        if (creds.workspaceName !== QA_WORKSPACE) throw new Error("unexpected onboarding for a non-QA account");
        await page.fill('input[placeholder="Acme Construction"]', QA_WORKSPACE);
        await page.click('button[type="submit"]');
        await page.waitForURL(/\/w\/[^/]+/, { timeout: 30000 });
        return "created the QA workspace";
      }
    });

    await check("admin: workspace guard", async () => {
      slug = new URL(page.url()).pathname.split("/")[2];
      const name = await currentWorkspaceName(page);
      if (name !== creds.workspaceName) {
        throw new Error(`signed into "${name}", not "${creds.workspaceName}". Stopping before any change.`);
      }
      return creds.workspaceName;
    });

    await check("dashboard", async () => {
      await page.goto(`${base}/w/${slug}`);
      await page.getByRole("heading", { name: "Dashboard" }).waitFor({ timeout: 30000 });
      await page.getByText(/Board overview|No boards yet/).first().waitFor({ timeout: 30000 });
    });

    let boardUrl = "";
    await check("QA board", async () => {
      await page.goto(`${base}/w/${slug}/boards`);
      const link = page.getByRole("link", { name: new RegExp(`^${BOARD}`) }).first();
      const existed = (await link.count()) > 0;
      if (existed) {
        await link.click();
      } else {
        await page.goto(`${base}/w/${slug}/boards/new`);
        await page.fill('input[placeholder="Sprint Board"]', BOARD);
        await page.getByRole("button", { name: /General Project Management/ }).click();
        await page.getByRole("button", { name: "Create board" }).click();
      }
      await page.waitForURL(/\/boards\/(?!new$)[^/?]+$/, { timeout: 30000 });
      await page.getByRole("navigation", { name: "Board views" }).waitFor();
      boardUrl = page.url().split("?")[0];
      return existed ? "existing" : "created";
    });

    const title = `QA smoke ${new Date().toISOString()}`;
    await check("create task", async () => {
      await page.getByRole("button", { name: "New task" }).click();
      const dialog = page.getByRole("dialog", { name: "New task" });
      await dialog.locator("#new-task-name").fill(title);
      await dialog.getByRole("button", { name: "Create task" }).click();
      await page.getByRole("dialog", { name: `${title} details` }).waitFor({ timeout: 30000 });
    });

    await check("edit task", async () => {
      const panel = page.getByRole("dialog", { name: `${title} details` });
      const box = panel.locator("textarea").first();
      await box.fill(`${title} (edited)`);
      await box.blur();
      await page.getByRole("dialog", { name: `${title} (edited) details` }).waitFor({ timeout: 30000 });
      await page.getByRole("dialog", { name: `${title} (edited) details` }).getByRole("button", { name: "Close" }).click();
    });

    const edited = `${title} (edited)`;
    await check("board shows the task; quick action", async () => {
      await page.goto(boardUrl);
      const card = page.locator("[role=button]", { hasText: edited }).first();
      await card.waitFor({ timeout: 30000 });
      await card.hover();
      await page.getByRole("button", { name: `Actions for "${edited}"`, exact: true }).click();
      await page.getByRole("menuitem", { name: /High/ }).click();
      await page.waitForTimeout(1000);
      if (!(await card.innerText()).includes("High")) throw new Error("priority didn't change");
    });

    for (const view of ["Backlog", "Calendar", "Timeline"]) {
      await check(`${view} view`, async () => {
        await page.getByRole("navigation", { name: "Board views" }).getByRole("link", { name: view }).click();
        await page.waitForURL(new RegExp(`/${view.toLowerCase()}$`), { timeout: 30000 });
        await page.waitForLoadState("networkidle");
      });
    }

    await check("archive + permanent delete (cleanup)", async () => {
      await page.goto(boardUrl);
      const card = page.locator("[role=button]", { hasText: edited }).first();
      await card.hover();
      await page.getByRole("button", { name: `Actions for "${edited}"`, exact: true }).click();
      await page.getByRole("menuitem", { name: "Archive" }).click();
      await page.getByText(/Archived "/).waitFor({ timeout: 15000 });
      await page.goto(`${boardUrl}/settings#archived`);
      const section = page.locator("#archived");
      await section.getByText(edited).waitFor({ timeout: 30000 });
      await section.getByRole("button", { name: `Delete "${edited}" permanently` }).click();
      await page.getByRole("alertdialog").getByRole("button", { name: "Delete permanently" }).click();
      await page.getByText(/permanently deleted/).waitFor({ timeout: 15000 });
    });

    await memberChecks(browser);

    await check("no client errors", async () => {
      if (errors.length > 0) throw new Error(errors.slice(0, 3).join(" | "));
    });
  } catch (err) {
    const shot = path.join(os.tmpdir(), `kelbara-smoke-${target}-failure.png`);
    await page.screenshot({ path: shot, fullPage: true }).catch(() => {});
    console.log(`  screenshot: ${shot}`);
    throw err;
  } finally {
    await browser.close();
  }
}

main()
  .then(() => {
    console.log(`\nSmoke (${target}): ${results.length} checks passed.`);
    process.exit(0);
  })
  .catch(() => {
    console.log(`\nSmoke (${target}) FAILED after ${results.filter((r) => r.ok).length} passing checks.`);
    process.exit(1);
  });
