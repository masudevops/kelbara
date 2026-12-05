/// Post-deploy smoke test: `npm run qa:smoke` (local) or `npm run qa:smoke:prod`.
///
/// Signs in as the dedicated QA account, refuses to continue unless the
/// workspace it lands in is exactly the QA workspace, then exercises the
/// main flows on a "QA Smoke" board, cleaning up the task it creates.
/// Never touches any other workspace. Credentials are read from the
/// clone's shared state (scripts/lib/qa.ts) and never printed.
import os from "node:os";
import path from "node:path";
import { chromium, type Browser, type Locator, type Page } from "playwright";
import { readQaCredentials, QA_RESTRICTED_BOARD, QA_RESTRICTED_CARD, QA_WORKSPACE, type QaTarget } from "../lib/qa";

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

/// The "⋯" menu only shows on hover; re-hover until it's there, so a
/// late layout shift (realtime refresh, another card) doesn't flake.
async function openCardActions(page: Page, card: Locator, title: string) {
  const button = page.getByRole("button", { name: `Actions for "${title}"`, exact: true });
  for (let attempt = 0; attempt < 5; attempt++) {
    await card.scrollIntoViewIfNeeded();
    await card.hover();
    if (await button.isVisible()) {
      await button.click();
      return;
    }
    await page.waitForTimeout(500);
  }
  await button.click({ timeout: 5000 });
}

/// Archives every "QA smoke …" task on the QA board, then permanently
/// deletes the archived ones. Uses the List view's checkboxes instead of
/// the hover-only card menu, and also clears leftovers from earlier runs
/// that failed before their cleanup. Returns how many were removed.
async function sweepSmokeTasks(page: Page, boardUrl: string): Promise<number> {
  await page.goto(`${boardUrl}/list`);
  await page.getByLabel("Find tasks").fill("QA smoke");
  await page.waitForTimeout(500);
  const rows = page.getByRole("checkbox", { name: /^Select [A-Z0-9]+-\d+$/ });
  if ((await rows.count()) > 0) {
    await page.getByLabel("Select all shown tasks").check();
    await page.getByRole("button", { name: "Archive", exact: true }).click();
    await page.getByRole("alertdialog").getByRole("button", { name: "Archive" }).click();
    await rows.first().waitFor({ state: "detached", timeout: 30000 });
  }
  await page.goto(`${boardUrl}/settings#archived`);
  const section = page.locator("#archived");
  await section.waitFor({ timeout: 30000 });
  await page.waitForTimeout(1000);
  let removed = 0;
  for (; removed < 25; removed++) {
    const button = section.getByRole("button", { name: /^Delete "QA smoke .*" permanently$/ }).first();
    if ((await button.count()) === 0) break;
    const label = await button.getAttribute("aria-label");
    await button.click();
    await page.getByRole("alertdialog").getByRole("button", { name: "Delete permanently" }).click();
    await section.getByRole("button", { name: label!, exact: true }).waitFor({ state: "detached", timeout: 15000 });
  }
  return removed;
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
async function signIn(page: Page, who: string, login: { email: string; password: string }) {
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

async function memberChecks(browser: Browser, adminPage?: Page) {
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
  if (adminPage && creds.noAccess) await restrictedChecks(browser, adminPage, page, slug);
  await page.close();
}

/// Board-level access on the restricted QA board: viewer read-only, role
/// change, revocation, and a workspace member without a role seeing nothing.
async function restrictedChecks(browser: Browser, admin: Page, member: Page, slug: string) {
  let boardUrl = "";
  await check("restricted: admin sees the board as Restricted", async () => {
    await admin.goto(`${base}/w/${slug}/boards`);
    await admin.getByRole("link", { name: new RegExp(`^${QA_RESTRICTED_BOARD}`) }).first().click();
    await admin.waitForURL(/\/boards\/(?!new$)[^/?]+$/, { timeout: 30000 });
    boardUrl = admin.url().split("?")[0];
    await admin.getByText("Restricted", { exact: true }).first().waitFor({ timeout: 30000 });
  });
  const access = admin.locator("#access");
  const setRole = async (role: "Viewer" | "Editor") => {
    await admin.goto(`${boardUrl}/settings#access`);
    await access.getByRole("combobox", { name: "Role for QA Member" }).selectOption({ label: role });
    await admin.waitForTimeout(1200);
  };
  await check("restricted: viewer gets a read-only board", async () => {
    await member.goto(boardUrl);
    await member.getByText("View only").waitFor({ timeout: 30000 });
    if (await member.getByRole("button", { name: "New task" }).count()) throw new Error("viewer can create tasks");
  });
  await check("restricted: role change to editor takes effect", async () => {
    await setRole("Editor");
    await member.goto(boardUrl);
    await member.getByRole("button", { name: "New task" }).waitFor({ timeout: 30000 });
    await setRole("Viewer");
  });
  await check("restricted: revocation takes effect, then access restored", async () => {
    await admin.goto(`${boardUrl}/settings#access`);
    await access.getByRole("button", { name: "Remove QA Member from this board" }).click();
    await admin.getByRole("alertdialog").getByRole("button", { name: "Remove" }).click();
    await admin.waitForTimeout(1200);
    await member.goto(boardUrl);
    await member.waitForLoadState("networkidle");
    if ((await member.locator("body").innerText()).includes(QA_RESTRICTED_CARD)) throw new Error("revoked member still sees tasks");
    await admin.goto(`${boardUrl}/settings#access`);
    await access.locator("#board-access-role").selectOption("VIEWER");
    const picker = access.getByRole("combobox", { name: "Add assignee" });
    await picker.fill("QA Member");
    await picker.press("Enter");
    await access.getByRole("combobox", { name: "Role for QA Member" }).waitFor({ timeout: 15000 });
  });
  const page = await browser.newPage({ viewport: { width: 1400, height: 950 } });
  watch(page);
  const noSlug = await signIn(page, "no-access member", creds.noAccess!);
  await check("restricted: no-access member sees nothing", async () => {
    await page.goto(`${base}/w/${noSlug}/boards`);
    await page.getByRole("link", { name: /^QA Smoke/ }).first().waitFor({ timeout: 30000 });
    if ((await page.locator("main").innerText()).includes(QA_RESTRICTED_BOARD)) throw new Error("board listed");
    await page.goto(`${base}/w/${noSlug}`);
    await page.getByText(/Board overview/).waitFor({ timeout: 30000 });
    if ((await page.locator("main").innerText()).includes(QA_RESTRICTED_BOARD)) throw new Error("board on dashboard");
    await page.goto(boardUrl);
    await page.waitForLoadState("networkidle");
    const text = await page.locator("body").innerText();
    if (text.includes(QA_RESTRICTED_CARD) || text.includes(QA_RESTRICTED_BOARD)) throw new Error("direct URL leaks");
  });
  await page.close();
}

async function main() {
  const browser = await chromium.launch();
  const page = await browser.newPage({ viewport: { width: 1400, height: 950 } });
  watch(page);
  let slug = "";
  let boardUrl = "";
  let cleanedUp = false;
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

    // Roadmap 2.3. Set up once on the QA board, then reused on later runs.
    const STREAM = "QA stream";
    await check("workstreams in board settings", async () => {
      await page.goto(`${boardUrl}/settings#workstreams`);
      const section = page.locator("#workstreams");
      await section.getByRole("heading", { name: "Workstreams" }).waitFor({ timeout: 30000 });
      const exists = (await section.getByRole("button", { name: `Delete ${STREAM}` }).count()) > 0;
      if (!exists) {
        await section.getByLabel("New workstream name").fill(STREAM);
        await section.getByRole("button", { name: "Add" }).click();
      }
      await section.getByRole("button", { name: `Delete ${STREAM}` }).waitFor({ timeout: 15000 });
      await page.goto(boardUrl);
      await page.getByRole("navigation", { name: "Board views" }).waitFor();
      return exists ? "existing" : "created";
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
    });

    const edited = `${title} (edited)`;
    let taskKey = "";
    await check("task ID, owner and workstream", async () => {
      const panel = page.getByRole("dialog", { name: `${edited} details` });
      const label = (await panel.getByRole("button", { name: /^Task ID .+\. Copy$/ }).getAttribute("aria-label")) ?? "";
      taskKey = /^Task ID (\S+)\./.exec(label)?.[1] ?? "";
      if (!/^[A-Z][A-Z0-9]{1,4}-\d{3,}$/.test(taskKey)) throw new Error(`unexpected task ID "${taskKey}"`);
      const owner = panel.locator("#card-owner");
      await owner.selectOption({ index: 1 });
      await page.waitForTimeout(1500);
      if (!(await owner.inputValue())) throw new Error("owner didn't stick");
      const stream = panel.locator("#card-workstream");
      await stream.selectOption({ label: STREAM });
      await page.waitForTimeout(1500);
      if (!(await stream.inputValue())) throw new Error("workstream didn't stick");
      await panel.getByLabel("Task ID to link").waitFor({ timeout: 15000 }); // dependencies section (2.5)
      await panel.getByLabel("Add a sub-task").waitFor({ timeout: 15000 }); // inline sub-tasks (2.6)
      await panel.getByRole("button", { name: "Close" }).click();
      return taskKey;
    });

    await check("search by task ID", async () => {
      await page.getByRole("button", { name: /Search/ }).first().click();
      const palette = page.getByRole("dialog", { name: "Search" });
      await palette.getByPlaceholder("Search cards and boards...").fill(taskKey.toLowerCase());
      await palette.getByText(edited).first().waitFor({ timeout: 15000 });
      await page.keyboard.press("Escape");
    });
    await check("My Work sections", async () => {
      await page.goto(`${base}/w/${slug}/my-work`);
      await page
        .locator("section h2")
        .or(page.getByText("Nothing assigned to you right now."))
        .first()
        .waitFor({ timeout: 30000 });
    });
    await check("board shows the task; quick action", async () => {
      await page.goto(boardUrl);
      const card = page.locator("[role=button]", { hasText: edited }).first();
      await card.waitFor({ timeout: 30000 });
      await openCardActions(page, card, edited);
      await page.getByRole("menuitem", { name: /High/ }).click();
      await page.waitForTimeout(1000);
      if (!(await card.innerText()).includes("High")) throw new Error("priority didn't change");
      if (!(await card.innerText()).includes(STREAM)) throw new Error("workstream not shown on the card");
    });

    await check("workflow categories in board settings", async () => {
      await page.goto(`${boardUrl}/settings`);
      const select = page.getByLabel(/^Category for /).first();
      await select.waitFor({ timeout: 30000 });
      await page.goto(boardUrl);
    });

    // Roadmap 3.6, validation only: nothing is created.
    await check("template gallery (no write)", async () => {
      await page.goto(`${base}/w/${slug}/boards/new`);
      await page.getByRole("button", { name: /^Construction/ }).click();
      const details = page.getByRole("region", { name: "Construction template details" });
      await details.getByText("Inspection / Review", { exact: true }).waitFor({ timeout: 30000 });
      await details.getByText("Electrical", { exact: true }).waitFor();
      await page.getByRole("button", { name: /^Software Development/ }).click();
      await page.getByRole("region", { name: "Software Development template details" }).getByText("Code Review", { exact: true }).waitFor();
      // The suggestion loads after the template switch.
      let placeholder: string | null = null;
      for (let i = 0; i < 20 && !/^DEV\d*$/.test(placeholder ?? ""); i++) {
        await page.waitForTimeout(500);
        placeholder = await page.locator("#board-prefix").getAttribute("placeholder");
      }
      if (!/^DEV\d*$/.test(placeholder ?? "")) throw new Error(`unexpected prefix suggestion "${placeholder}"`);
      await page.goto(boardUrl);
      return placeholder ?? undefined;
    });

    for (const view of ["List", "Backlog", "Calendar", "Timeline"]) {
      await check(`${view} view`, async () => {
        await page.getByRole("navigation", { name: "Board views" }).getByRole("link", { name: view }).click();
        await page.waitForURL(new RegExp(`/${view.toLowerCase()}$`), { timeout: 30000 });
        await page.waitForLoadState("networkidle");
      });
    }

    // Validation only ("Check file"): nothing is written to the QA board.
    await check("CSV import check (no write)", async () => {
      await page.goto(`${boardUrl}/list`);
      await page.getByRole("button", { name: "Import", exact: true }).click();
      await page.getByLabel("CSV file").setInputFiles({
        name: "qa-import.csv",
        mimeType: "text/csv",
        buffer: Buffer.from("Title,Priority\nQA import check,High\n"),
      });
      await page.getByRole("button", { name: "Check file" }).click();
      await page.getByText("The task is ready to import.").waitFor({ timeout: 30000 });
      await page.getByRole("dialog", { name: "Import tasks from CSV" }).getByRole("button", { name: "Cancel" }).click();
    });

    await check("archive + permanent delete (cleanup)", async () => {
      const removed = await sweepSmokeTasks(page, boardUrl);
      cleanedUp = true;
      if (removed < 1) throw new Error("the smoke task wasn't archived and deleted");
      return removed > 1 ? `${removed} incl. leftovers from earlier runs` : undefined;
    });

    await memberChecks(browser, page);

    await check("no client errors", async () => {
      if (errors.length > 0) throw new Error(errors.slice(0, 3).join(" | "));
    });
  } catch (err) {
    const shot = path.join(os.tmpdir(), `kelbara-smoke-${target}-failure.png`);
    await page.screenshot({ path: shot, fullPage: true }).catch(() => {});
    console.log(`  screenshot: ${shot}`);
    // Best effort: don't leave the smoke task behind when a check failed.
    if (boardUrl && !cleanedUp) {
      await sweepSmokeTasks(page, boardUrl)
        .then((n) => console.log(`  cleanup after failure: removed ${n} smoke task(s)`))
        .catch((e) => console.log(`  cleanup after failure didn't finish: ${(e as Error).message.split("\n")[0]}`));
    }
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
