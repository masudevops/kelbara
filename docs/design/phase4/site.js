/* Kelbara Phase 4 prototype: public website. Copy uses released
   functionality only; no testimonials, customer logos or usage numbers. */
(function () {
  "use strict";
  const K = window.KB;
  const { D, S, boards, icon, esc, av, logo, on } = K;

  const MENUS = {
    product: [
      ["board", "Boards & views", "Board, List, Backlog, Calendar and Timeline"],
      ["check", "Tasks", "Owners, sub-tasks, checklists, dependencies"],
      ["dashboard", "Dashboards", "Progress, deadlines and what needs attention"],
      ["mywork", "My Work", "Everything you own or sign off, in one list"],
      ["badge", "Sign-off", "Approval steps before work is complete"],
      ["shield", "Security & permissions", "Restricted boards and board roles"],
    ],
    solutions: [
      ["building", "Construction", "Fit-outs, site work, inspections"],
      ["code", "Software development", "Stories, bugs, code review, QA"],
      ["briefcase", "Project management", "Deliverables, decisions, approvals"],
      ["store", "Business operations", "Office moves, procurement, onboarding"],
      ["server", "IT & infrastructure", "Requests, changes, rollouts"],
      ["megaphone", "Marketing", "Campaigns, content, launches"],
    ],
    resources: [
      ["book", "Getting started", "Set up a workspace in minutes"],
      ["help", "Help centre", "Guides for every feature"],
      ["spark", "What's new", "Release notes"],
      ["mail", "Contact", "Questions about Kelbara"],
    ],
  };

  function nav() {
    const dd = (k, label) => '<div class="nav-dd"><button class="nl" data-menu="' + k + '" data-act="menu" data-k="' + k + '" aria-expanded="' + (S.site.menu === k) + '">' + label + icon("down", "sm") + "</button>" +
      (S.site.menu === k ? '<div class="menu" role="menu">' + MENUS[k].map(([ic, t, d]) => '<a href="#" role="menuitem" data-act="menu-go" data-t="' + esc(t) + '"><span class="mi">' + icon(ic) + "</span><b>" + t + "</b><span>" + d + "</span></a>").join("") + "</div>" : "") + "</div>";
    return '<header class="site-nav"><div class="site-wrap"><a href="#" data-act="noop" aria-label="Kelbara home">' + logo() + "</a>" +
      '<nav aria-label="Main">' + dd("product", "Product") + dd("solutions", "Solutions") + '<a href="#templates" class="nl" data-act="scroll" data-to="templates">Templates</a>' + dd("resources", "Resources") + "</nav>" +
      '<div class="right"><button class="btn ghost icon sm hide-m" aria-label="Switch theme" data-act="theme">' + icon(S.mode === "dark" ? "sun" : "moon") + '</button><button class="btn ghost hide-m" data-act="to-auth" data-v="login">Log in</button><button class="btn primary" data-act="to-auth" data-v="signup">Get started free</button><button class="btn ghost icon burger" aria-label="Menu" aria-expanded="' + S.site.mobileMenu + '" data-act="mmenu">' + icon(S.site.mobileMenu ? "x" : "menu") + "</button></div></div>" +
      (S.site.mobileMenu ? '<div class="mobile-menu">' + ["Product", "Solutions", "Templates", "Resources"].map((x) => '<a href="#" data-act="mmenu">' + x + "</a>").join("") + '<div class="t-row" style="margin-top:10px"><button class="btn secondary" style="flex:1" data-act="to-auth" data-v="login">Log in</button><button class="btn primary" style="flex:1" data-act="to-auth" data-v="signup">Get started free</button></div></div>' : "") +
      "</header>";
  }

  function showcase() {
    const b = boards[S.site.industry];
    const v = S.site.sview;
    const views = [["board", "board", "Board"], ["list", "list", "List"], ["calendar", "calendar", "Calendar"], ["timeline", "timeline", "Timeline"], ["dashboard", "dashboard", "Dashboard"]];
    const inds = [["CON", "building", "Construction"], ["DEV", "code", "Software"], ["OPS", "briefcase", "Operations"]];
    const body = v === "list" ? K.V.listView(b, "site") : v === "calendar" ? K.V.calendarView(b, "site") : v === "timeline" ? K.V.timelineView(b, "site") : v === "dashboard" ? K.V.dashboardView("site") : K.V.boardView(b, "site", true);
    const peek = S.site.peek ? K.findCard(S.site.peek) : null;
    return '<div class="showcase" id="demo">' +
      '<div class="showcase-controls"><span class="lbl">Try it</span><div class="seg" role="group" aria-label="Industry">' + inds.map(([k, ic, l]) => '<button aria-pressed="' + (S.site.industry === k) + '" data-act="sc-ind" data-k="' + k + '">' + icon(ic, "sm") + l + "</button>").join("") + '</div><div class="seg" role="group" aria-label="View">' + views.map(([k, ic, l]) => '<button aria-pressed="' + (v === k) + '" data-act="sc-view" data-k="' + k + '">' + icon(ic, "sm") + '<span class="vl">' + l + "</span></button>").join("") + "</div></div>" +
      '<div class="window"><div class="window-bar"><span class="dots"><i></i><i></i><i></i></span><span class="addr">kelbara.com/w/alderline/' + (v === "dashboard" ? "home" : b.key.toLowerCase()) + "</span></div>" +
      '<div class="window-body"><div class="mini-side">' +
        '<div class="t-row" style="padding:4px 6px 10px"><span class="ws-logo" style="width:24px;height:24px;font-size:10px;border-radius:6px">AG</span><b style="font-size:13px">' + esc(D.workspace.name) + "</b></div>" +
        [["home", "Home", v === "dashboard"], ["mywork", "My Work"], ["bell", "Inbox"]].map(([ic, l, cur]) => '<span class="side-item"' + (cur ? ' aria-current="page"' : "") + ">" + icon(ic, "sm") + l + "</span>").join("") +
        '<span class="grp" style="font-size:10.5px;font-weight:600;letter-spacing:.08em;text-transform:uppercase;opacity:.6;padding:12px 8px 4px">Boards</span>' +
        Object.values(boards).filter((x) => x.key !== "NEW").map((x) => '<span class="side-item"' + (v !== "dashboard" && x.key === b.key ? ' aria-current="page"' : "") + '><span class="board-key" style="background:' + x.color + '">' + x.key + '</span><span style="overflow:hidden;text-overflow:ellipsis;white-space:nowrap">' + esc(x.name) + "</span></span>").join("") +
      '</div><div class="mini-main">' +
        '<div class="topbar" style="min-height:48px"><div class="crumbs">' + (v === "dashboard" ? "<b>Home</b>" : '<span class="board-key" style="background:' + b.color + '">' + b.key + "</span><b>" + esc(b.name) + "</b>") + '</div><span class="spacer"></span><span class="stack">' + ["AO", "DR", "SW"].map((p) => av(p)).join("") + '</span><span class="btn primary sm" aria-hidden="true">' + icon("plus", "sm") + "New task</span></div>" +
        '<div class="page" style="position:relative">' + body + (peek ? peekCard(peek) : "") + "</div>" +
      "</div></div></div>" +
      '<p class="showcase-caption">A live prototype with sample data. Drag cards between columns, switch views, or open a task.</p></div>';
  }
  function peekCard(f) {
    const { b, c } = f;
    return '<div style="position:absolute;inset:0;background:rgb(8 14 17 / .25);display:grid;place-items:center;padding:16px;z-index:5" data-act="peek-close"><div class="card-s" style="width:min(420px,100%);padding:18px;display:grid;gap:12px;box-shadow:var(--shadow-pop)" data-act="noop">' +
      '<div class="t-row"><span class="mono faint">' + K.cardKey(b, c) + '</span><span class="t-type"><i style="background:' + b.types[c.type] + '"></i>' + esc(c.type) + '</span><button class="btn ghost icon sm" style="margin-left:auto" aria-label="Close" data-act="peek-close">' + icon("x", "sm") + "</button></div>" +
      '<b class="display" style="font-size:18px;font-weight:650">' + esc(c.t) + "</b>" +
      '<div class="props" style="grid-template-columns:110px 1fr"><div class="pk">Status</div><div class="pv"><span class="status">' + K.catDot(b.columns[c.col].category) + esc(b.columns[c.col].name) + '</span></div><div class="pk">Owner</div><div class="pv">' + av(c.owner) + esc(K.person(c.owner).name) + '</div><div class="pk">Workstream</div><div class="pv">' + esc(c.ws || "None") + "</div>" + Object.entries(c.f || {}).slice(0, 2).map(([k, v]) => '<div class="pk">' + esc(k) + '</div><div class="pv">' + (typeof v === "number" && /Cost/.test(k) ? "£" + v.toLocaleString("en-GB") : esc(v)) + "</div>").join("") + "</div>" +
      '<button class="btn primary" data-act="to-auth" data-v="signup">Get started free to try the full task view</button></div></div>';
  }

  function trio() {
    const pick = [["CON", 4, "A site supervisor tracks electrical rough-in by trade, with contractor, cost and a checklist."], ["DEV", 5, "An engineering team triages a production bug with environment, story points and labels."], ["OPS", 2, "An operations lead runs an office move, with the blocker visible to everyone."]];
    return '<div class="trio">' + pick.map(([bk, i, cap]) => {
      const b = boards[bk];
      return '<div class="card-s trio-card"><span class="t-row"><span class="board-key" style="background:' + b.color + '">' + b.key + '</span><b style="font-size:13px">' + esc(b.template) + '</b></span><div class="mini-card">' + K.V.cardHTML(b, b.cards[i], "art") + '</div><p class="muted" style="font-size:14px;line-height:1.55">' + cap + "</p></div>";
    }).join("") + "</div>";
  }

  function outcomes() {
    const con = boards.CON, dev = boards.DEV, ops = boards.OPS;
    const tick = (t) => "<li>" + icon("tick") + "<span>" + t + "</span></li>";
    const blocks = [
      ["See the bigger picture", "One home for every board. Open work, deadlines this week, overdue and blocked tasks, and what is waiting for sign-off, counted the same way everywhere.", ["Progress by board, split by workflow stage", "Needs-attention list built from real due dates and blockers", "Recent activity across the workspace"],
        '<div style="pointer-events:none;margin:-22px;zoom:.78">' + K.V.dashboardView("art") + "</div>"],
      ["Work the way you work", "The same tasks as a board, a spreadsheet-style list, a calendar or a timeline. Switch views without losing filters or context.", ["Sort, group, filter and edit inline in List", "Bulk move, assign and archive", "Import and export CSV, including custom fields"],
        '<div class="card-s" style="overflow:hidden;pointer-events:none;height:300px">' + K.V.listView(dev, "art") + "</div>"],
      ["Keep every project moving", "Flag a task as blocked in any column and say why. Link the task it waits on. Blockers show on the card, in dashboards and in My Work.", ["Blocked reasons visible at a glance", "Dependencies between tasks", "Overdue work surfaced every morning"],
        '<div style="display:grid;gap:10px;max-width:340px;margin-inline:auto;pointer-events:none">' + K.V.cardHTML(con, con.cards[5], "art") + K.V.cardHTML(ops, ops.cards[2], "art") + "</div>"],
      ["Know who owns what", "Every task has one owner and any number of collaborators. My Work collects everything you own or need to sign off, grouped by what needs doing first.", ["Owner and collaborators on every task", "My Work: sign-off, overdue, today, blocked, upcoming", "Mentions and reminders by email"],
        '<div class="panel-s" style="pointer-events:none">' + [["review", "Awaiting your sign-off", 2], ["danger", "Overdue", 0], ["warn", "Due today", 1], ["info", "Next 7 days", 3]].map(([t, l, n]) => '<div class="row-item"><b style="flex:1;font-weight:600">' + l + '</b><span class="tag ' + t + '">' + n + "</span></div>").join("") + "</div>"],
      ["Bring teams together", "Workstreams group a board's tasks by trade, team or discipline. Electrical and plumbing on one fit-out, or frontend and backend on one release.", ["Colour-coded workstreams on cards", "Filter, group and swimlane by workstream", "Sub-tasks inherit the parent's workstream"],
        '<div style="display:flex;flex-wrap:wrap;gap:8px;pointer-events:none">' + Object.entries(con.workstreams).map(([n, c]) => '<span class="chip" style="height:30px;font-size:13px"><span class="dot" style="background:' + c + '"></span>' + esc(n) + "</span>").join("") + "</div>"],
      ["Collaborate with confidence", "Add a sign-off step before work counts as complete. Restrict sensitive boards to the people who need them. Every change is recorded.", ["Approvals with a named approver", "Restricted boards with Viewer, Editor and Manager roles", "Activity history on every task"],
        '<div style="display:grid;gap:10px;max-width:360px;margin-inline:auto;pointer-events:none">' + K.V.cardHTML(con, con.cards[8], "art") + '<div class="signoff-banner">' + icon("badge", "lg") + '<div style="font-size:13px"><b>Waiting for Amara Okafor</b><br><span class="muted">Moves to Complete once signed off.</span></div></div></div>'],
    ];
    return blocks.map(([h, p, li, vis], i) => '<div class="outcome' + (i % 2 ? " flip" : "") + '"><div class="oc-copy"><span class="eyebrow">' + ["Dashboards", "Views", "Blockers & dependencies", "Ownership", "Workstreams", "Sign-off & permissions"][i] + "</span><h3>" + h + "</h3><p>" + p + "</p><ul>" + li.map(tick).join("") + '</ul></div><div class="oc-visual">' + vis + "</div></div>").join("");
  }

  function templatesBand() {
    const t = D.templates[S.site.tpl];
    return '<div class="tpl"><div class="tpl-list" role="tablist">' + D.templates.map((x, i) => '<button role="tab" aria-pressed="' + (S.site.tpl === i) + '" data-act="site-tpl" data-i="' + i + '"><b>' + esc(x.label) + '<span class="mono faint" style="font-size:12px;font-weight:500">' + (x.columns.length ? x.prefix : "") + "</span></b><span>" + esc(x.useCase) + "</span></button>").join("") + "</div>" +
      '<div class="card-s tpl-detail" role="tabpanel"><div style="display:grid;gap:8px"><h3 class="display" style="font-size:22px">' + esc(t.label) + '</h3><p class="muted" style="max-width:62ch">' + esc(t.description) + "</p></div>" +
      (t.columns.length ? '<div><h4 class="faint" style="font-size:12px;text-transform:uppercase;letter-spacing:.08em;margin-bottom:10px">Workflow</h4><div class="flow">' + t.columns.map((c, i) => (i ? '<span class="arrow">' + icon("right", "sm") + "</span>" : "") + '<span class="step">' + K.catDot(c.category) + esc(c.name) + (c.signoff ? ' <span class="tag review">Sign-off</span>' : "") + "</span>").join("") + "</div></div>" +
        '<div class="tpl-cols"><div><h4>Task types</h4><div class="wrap">' + t.types.map((x) => '<span class="chip">' + esc(x) + "</span>").join("") + '</div></div><div><h4>Workstreams</h4><div class="wrap">' + t.workstreams.map((x) => '<span class="chip">' + esc(x) + "</span>").join("") + '</div></div><div><h4>Custom fields</h4><div class="wrap">' + t.fields.map((x) => '<span class="chip">' + esc(x) + "</span>").join("") + "</div></div></div>"
        : '<div class="flow"><span class="step" style="border-style:dashed;color:var(--ink-3)">Your first column</span><span class="arrow">' + icon("right", "sm") + '</span><span class="step" style="border-style:dashed;color:var(--ink-3)">…</span></div><p class="muted">Add columns, choose what each one means, and save the result as a template for your workspace.</p>') +
      '<div class="t-row" style="flex-wrap:wrap"><button class="btn primary" data-act="to-auth" data-v="signup">Start with ' + esc(t.label) + '</button><span class="faint" style="font-size:13px">Everything stays editable after you create the board.</span></div></div></div>';
  }

  function security() {
    const items = [
      ["building", "Workspace isolation", "Each workspace's boards, tasks and files are separated at the database level. Members only ever see their own workspace."],
      ["lock", "Restricted boards", "Keep a board to the people who need it. Everyone else in the workspace can't see it or its tasks."],
      ["users", "Board roles", "Viewers read and comment, Editors change tasks, Managers also change the board's settings."],
      ["clip", "Controlled file access", "Attachments are served through short-lived links, only to people who can see the task."],
      ["activity", "Activity history", "Moves, assignments, sign-offs and deletions are recorded with who did it and when."],
      ["badge", "Sign-off", "Require a named approver before work moves to complete, and keep a record of the approval."],
    ];
    return '<div class="secgrid">' + items.map(([ic, h, p]) => '<div><span class="si">' + icon(ic) + "</span><h3>" + h + "</h3><p>" + p + "</p></div>").join("") + "</div>";
  }

  function faq() {
    const qa = [
      ["Is Kelbara free?", "Yes. You can create a workspace, boards and tasks and invite your team without a credit card."],
      ["Which templates are available?", "Construction, Software Development and General Project Management, plus Blank. You can also save any board as a template for your workspace."],
      ["Can I change a template after creating a board?", "Yes. Columns, task types, workstreams and custom fields are all editable. When a template gets a newer version, a board manager can review the additions and apply them. Nothing changes automatically."],
      ["Can I bring my tasks from a spreadsheet?", "Yes. Import a CSV into any board and map your columns to task fields, including custom fields. You can export any board back to CSV."],
      ["Who can see a board?", "By default, everyone in the workspace. Restricted boards are visible only to the people added to them, each with a Viewer, Editor or Manager role."],
      ["Does Kelbara work on my phone?", "Yes. Kelbara runs in any modern mobile browser, with layouts designed for small screens."],
    ];
    return '<div class="faq">' + qa.map(([q, a], i) => "<details" + (i === 0 ? " open" : "") + "><summary>" + q + icon("plus") + "</summary><p>" + a + "</p></details>").join("") + "</div>";
  }

  function footer() {
    const col = (h, items) => "<div><h4>" + h + "</h4><ul>" + items.map((x) => '<li><a href="#">' + x + "</a></li>").join("") + "</ul></div>";
    return '<footer class="foot"><div class="site-wrap"><div class="foot-grid"><div style="display:grid;gap:12px;align-content:start">' + logo() + '<p class="muted" style="font-size:14px;max-width:32ch">Adaptive work management for teams that don\'t all work the same way.</p></div>' +
      col("Product", ["Boards & views", "Tasks", "Dashboards", "My Work", "Security"]) + col("Solutions", ["Construction", "Software development", "Project management", "Business operations"]) + col("Resources", ["Getting started", "Help centre", "What's new", "Templates"]) + col("Company", ["About", "Contact", "Privacy", "Terms"]) +
      '</div><div class="foot-base"><span>© 2026 Kelbara</span><span>Privacy and Terms are being reviewed before publication.</span></div></div></footer>';
  }

  K.R.site = function () {
    return '<div class="site">' + nav() +
      '<section class="hero"><div class="hero-strata"></div><div class="site-wrap"><div class="hero-copy">' +
        '<span class="hero-pill"><span class="tag brand">New</span>Templates for construction, software and project teams</span>' +
        "<h1>Work, shaped<br>to <em>fit</em>.</h1>" +
        '<p class="lede">Plan, track and sign off work on boards built for the job. Start from a construction, software or project template, then shape the columns, task types and fields around how your team already works.</p>' +
        '<div class="ctas"><button class="btn primary lg" data-act="to-auth" data-v="signup">Get started free</button><button class="btn secondary lg" data-act="scroll" data-to="demo">Explore the platform</button></div>' +
        '<p class="fine">Free to use · No credit card required</p></div>' + showcase() + "</div></section>" +
      '<section class="band"><div class="site-wrap"><div class="band-head center"><span class="eyebrow">Same board. Different job.</span><h2>One platform for every kind of team</h2><p>The same task card adapts to what your team tracks. Trades and costs on a building site. Story points and environments in software. Stakeholders and decisions in operations.</p></div>' + trio() + "</div></section>" +
      '<section class="band tint"><div class="site-wrap"><div class="band-head"><span class="eyebrow">Why teams choose Kelbara</span><h2>Clarity from the first task to the final sign-off</h2></div>' + outcomes() + "</div></section>" +
      '<section class="band" id="templates"><div class="site-wrap"><div class="band-head"><span class="eyebrow">Templates</span><h2>Start with a board that already fits</h2><p>Each template comes with a workflow, task types, workstreams and fields for the job. Look inside before you sign up.</p></div>' + templatesBand() + "</div></section>" +
      '<section class="band tint"><div class="site-wrap"><div class="band-head"><span class="eyebrow">Security & control</span><h2>Built for work you need to trust</h2><p>The controls teams ask for before they move real projects in.</p></div>' + security() + "</div></section>" +
      '<section class="band"><div class="site-wrap"><div class="band-head center"><span class="eyebrow">FAQ</span><h2>Questions, answered</h2></div>' + faq() + "</div></section>" +
      '<section class="cta-final"><svg class="cta-mark" viewBox="0 0 32 32" aria-hidden="true">' + K.logoMark(S.logo, { c1: "currentColor", c2: "currentColor" }).replace(/^<svg[^>]*>|<\/svg>$/g, "") + '</svg><div class="site-wrap"><div class="inner"><h2>Great work starts here.</h2><p>Create a workspace and your first board in under a minute.</p><div class="t-row" style="flex-wrap:wrap;justify-content:center"><button class="btn primary lg" data-act="to-auth" data-v="signup">Get started free</button><button class="btn secondary lg" data-act="scroll" data-to="templates">Browse templates</button></div></div></div></section>' +
      footer() + "</div>";
  };

  on("menu", (el) => { const k = el.getAttribute("data-k"); S.site.menu = S.site.menu === k ? null : k; });
  on("menu-go", (el) => { S.site.menu = null; K.toast(el.getAttribute("data-t") + " page"); });
  on("mmenu", () => { S.site.mobileMenu = !S.site.mobileMenu; });
  on("sc-ind", (el) => { S.site.industry = el.getAttribute("data-k"); S.site.peek = null; });
  on("sc-view", (el) => { S.site.sview = el.getAttribute("data-k"); S.site.peek = null; });
  on("peek-close", (el, e) => { if (e.target === el || el.tagName === "BUTTON") S.site.peek = null; });
  on("site-tpl", (el) => { S.site.tpl = Number(el.getAttribute("data-i")); });
  on("to-auth", (el) => { S.auth = el.getAttribute("data-v"); K.go("auth"); });
  on("scroll", (el) => {
    const id = el.getAttribute("data-to");
    setTimeout(() => { const t = document.getElementById(id); if (t) t.scrollIntoView({ behavior: "smooth", block: "start" }); }, 0);
  });
})();
