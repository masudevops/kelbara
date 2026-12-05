/* Kelbara Phase 4 prototype: the 4.11 design proposal document. */
(function () {
  "use strict";
  const K = window.KB;
  const { S, icon, esc, on } = K;

  const DIRS = {
    a: { name: "A · Tidewater", tag: "Recommended", sw: ["#0f1d24", "#0e6e6c", "#3bb7b0", "#e9a23b", "#f5f7f6"], text: "Deep teal on ink with a warm amber signal. Calm and credible like an enterprise tool, but no other major work-management brand owns this colour. Works for a building site and a software team alike." },
    b: { name: "B · Blueprint", tag: "Continuity", sw: ["#123f5c", "#1d5c8a", "#5fb4e0", "#d3dbd8", "#f5f7f4"], text: "Today's navy and blueprint blue, refined and applied consistently. Lowest change for current users. It sits close to Jira's blue, which makes Kelbara harder to tell apart." },
    c: { name: "C · Signal", tag: "Bold", sw: ["#18181b", "#f2b705", "#ffffff", "#efefec", "#55555c"], text: "Graphite with saffron as the brand colour. Energetic and memorable, with a rounder, friendlier type pairing. Yellow reads as construction-led and needs care to stay accessible in the app." },
  };

  const LOGOS = [
    { k: "keystone", name: "Keystone", rec: true,
      idea: "An arch held up by its keystone. Two sides of the work meet at the top, and the keystone is the piece shaped to fit between them, so the whole structure stands. The keystone sits slightly proud, in the accent colour.",
      pros: ["Carries “Work, shaped to fit.” literally", "Distinct silhouette; no work-management brand uses an arch", "Reads at 16 px and in one colour"],
      cons: ["Architectural roots must not tip into construction-only", "The arch also suggests a doorway, which works for “get started” but should stay secondary"] },
    { k: "pivot", name: "Pivot K", rec: false,
      idea: "A K made of a stem and two cards. The lower card is caught mid-move, like a task being dragged to its next column.",
      pros: ["Instantly reads as K", "Suggests movement and progress"],
      cons: ["Letter monograms are common", "Angled strokes sit close to other chevron-style marks"] },
    { k: "tiles", name: "Fitted Tiles", rec: false,
      idea: "Three square modules and one that changes shape to fill its corner. Modular work, adapted to fit the space it's in.",
      pros: ["Very simple and scalable", "Friendly; suits Direction C"],
      cons: ["Grid-of-squares marks are widespread", "Less ownable as Kelbara's own"] },
  ];

  function logoCard(L) {
    const m = (o) => K.logoMark(L.k, o || { c2: L.k === "pivot" ? "var(--brand)" : "var(--accent)" });
    return '<article class="card-s logo-card' + (L.rec ? " rec" : "") + '">' +
      '<div class="art"><div class="lockup">' + m() + "<b>kelbara</b></div></div>" +
      '<div class="art inv" style="min-height:120px;padding:24px"><div class="lockup">' + m({ c1: "var(--hero-ink)", c2: L.k === "pivot" ? "var(--hero-ink)" : "var(--accent)" }) + '<b style="color:var(--hero-ink)">kelbara</b></div></div>' +
      '<div class="sizes">' + [16, 24, 32].map((s) => '<span style="width:' + s + "px;height:" + s + 'px;display:inline-grid">' + m() + "</span>").join("") +
        '<span class="app-ic" style="width:48px;height:48px;margin-left:auto"><span style="width:30px;height:30px;display:grid">' + m({ c1: "var(--brand-ink)", c2: L.k === "pivot" ? "var(--brand-ink)" : "var(--accent)" }) + "</span></span>" +
        '<span class="app-ic" style="width:48px;height:48px;background:var(--ink)"><span style="width:30px;height:30px;display:grid">' + m({ c1: "var(--bg)", c2: "var(--bg)" }) + "</span></span></div>" +
      '<div class="meta"><h3>' + L.name + (L.rec ? '<span class="tag brand">Recommended</span>' : "") + "</h3><p>" + L.idea + '</p><ul style="padding-left:18px;font-size:13.5px">' + L.pros.map((p) => "<li>" + p + "</li>").join("") + L.cons.map((p) => '<li class="faint">' + p + "</li>").join("") + "</ul>" +
      '<button class="btn ' + (S.logo === L.k ? "primary" : "secondary") + ' sm" data-act="use-logo" data-k="' + L.k + '">' + (S.logo === L.k ? icon("tick", "sm") + "Shown in prototype" : "Preview in prototype") + "</button></div></article>";
  }

  function swatches() {
    const toks = [["--brand", "Brand", "Primary actions, selection"], ["--brand-soft", "Brand soft", "Selected rows, highlights"], ["--accent", "Accent", "Logo centre stone, rare emphasis"], ["--ink", "Ink", "Primary text"], ["--ink-2", "Ink 2", "Secondary text"], ["--bg", "Canvas", "App and page background"], ["--surface", "Surface", "Cards, panels"], ["--sunken", "Sunken", "Columns, table headers"], ["--line", "Line", "Borders, dividers"], ["--danger", "Danger", "Blocked, overdue, urgent"], ["--warn", "Warning", "Due soon, high priority"], ["--ok", "Success", "Complete"], ["--review", "Review", "Sign-off, in review"], ["--info", "Info", "In progress, medium"]];
    return '<div class="swatches">' + toks.map(([v, n, u]) => '<div class="swatch"><div class="chip-c" style="background:var(' + v + ')"></div><div class="t"><b>' + n + '</b><span class="mono" data-tok="' + v + '"></span><span class="faint" style="font-size:12px">' + u + "</span></div></div>").join("") + "</div>";
  }

  function typeSpec() {
    const rows = [
      ["Display · 72/76", "font-family:var(--f-display);font-weight:var(--display-weight);letter-spacing:var(--display-track);font-size:clamp(40px,6cqi,72px);line-height:1", "Work, shaped to fit."],
      ["Heading 1 · 40/44", "font-family:var(--f-display);font-weight:var(--display-weight);letter-spacing:var(--display-track);font-size:clamp(28px,3.4cqi,40px);line-height:1.1", "Start with a board that already fits"],
      ["Heading 2 · 24/30", "font-family:var(--f-display);font-weight:var(--display-weight);letter-spacing:var(--display-track);font-size:24px;line-height:1.25", "Riverside Clinic Fit-out"],
      ["Body large · 17/27", "font-size:17px;line-height:1.6", "Plan, track and sign off work on boards built for the job."],
      ["UI · 14/20", "font-size:14px;line-height:1.45;font-weight:550", "Electrical rough-in, east wing"],
      ["UI small · 12.5/18", "font-size:12.5px;color:var(--ink-2)", "Due tomorrow · 5/8 checklist · Whitfield Electric"],
      ["Mono · IDs & data", "font-family:var(--f-mono);font-size:13px", "CON-22   DEV-101   £14,500   2026-12-09"],
    ];
    return '<div class="card-s" style="padding:6px 20px">' + rows.map(([s, st, t]) => '<div class="type-row"><span class="spec">' + s + '</span><span style="' + st + ';min-width:0;overflow-wrap:anywhere">' + t + "</span></div>").join("") + "</div>";
  }

  function screens() {
    const list = [
      ["monitor", "Landing page · desktop", "site", { device: "desktop" }],
      ["phone", "Landing page · mobile", "site", { device: "mobile" }],
      ["dashboard", "Workspace dashboard", "app", { page: "home" }],
      ["board", "Kanban board", "app", { page: "board", bview: "board" }],
      ["list", "List / table view", "app", { page: "board", bview: "list" }],
      ["columns", "Task detail panel", "app", { page: "board", bview: "board", panel: "CON-22" }],
      ["mywork", "My Work", "app", { page: "mywork" }],
      ["calendar", "Calendar & timeline", "app", { page: "board", bview: "calendar" }],
      ["building", "Workspace settings", "app", { page: "settings", scope: "workspace", sec: "general" }],
      ["globe", "Regional preferences", "app", { page: "settings", scope: "workspace", sec: "prefs" }],
      ["lock", "Board settings · access", "app", { page: "settings", scope: "board", sec: "access" }],
      ["user", "Personal settings", "app", { page: "settings", scope: "personal", sec: "profile" }],
      ["mail", "Log in", "auth", { auth: "login" }],
      ["plus", "Sign up", "auth", { auth: "signup" }],
      ["grid", "Onboarding", "auth", { auth: "onb1" }],
      ["phone", "App on mobile", "app", { page: "board", bview: "board", device: "mobile" }],
    ];
    return '<div class="screens">' + list.map(([ic, l, v, o], i) => '<button data-act="jump" data-i="' + i + '">' + icon(ic) + l + "</button>").join("") + "</div>";
  }
  const JUMPS = [];
  (function () {
    // Kept in the same order as screens().
    const def = [["site", { device: "desktop" }], ["site", { device: "mobile" }], ["app", { page: "home" }], ["app", { page: "board", bview: "board" }], ["app", { page: "board", bview: "list" }], ["app", { page: "board", bview: "board", panel: "CON-22" }], ["app", { page: "mywork" }], ["app", { page: "board", bview: "calendar" }], ["app", { page: "settings", scope: "workspace", sec: "general" }], ["app", { page: "settings", scope: "workspace", sec: "prefs" }], ["app", { page: "settings", scope: "board", sec: "access" }], ["app", { page: "settings", scope: "personal", sec: "profile" }], ["auth", { auth: "login" }], ["auth", { auth: "signup" }], ["auth", { auth: "onb1" }], ["app", { page: "board", bview: "board", device: "mobile" }]];
    def.forEach((d) => JUMPS.push(d));
  })();

  const BA = [
    ["landing", "Landing page", "Short page, no navigation menu, a small static demo.", "Full navigation, interactive product showcase, outcomes, templates, security, FAQ."],
    ["login", "Log in", "A centred form on a blank page.", "Split layout: the form beside a product preview and what Kelbara does."],
    ["dashboard", "Dashboard", "Accurate numbers; every section carries the same weight.", "Summary first, then what needs attention, progress by stage, deadlines and activity."],
    ["board", "Kanban board", "Filters take three rows; uppercase mono headers; dense cards.", "One-line toolbar, clear card hierarchy, blocked stripe, sign-off state, density toggle."],
    ["panel", "Task panel", "Every property is an open form field, so the panel reads like a form.", "Title first, properties as quiet rows, empty fields tucked away, tabs for comments and activity."],
    ["list", "List view", "Functional table with filters above it.", "Spreadsheet feel: sticky header, grouped rows, inline status and title edits, bulk bar."],
    ["settings", "Workspace settings", "Rename only.", "Admin area with 11 sections, its own navigation and unsaved-change protection."],
  ];

  K.R.proposal = function () {
    const sec = (id, n, title, lead, body) => '<section id="' + id + '"><header><span class="eyebrow">' + n + "</span><h2>" + title + "</h2>" + (lead ? '<p class="lead">' + lead + "</p>" : "") + "</header>" + body + "</section>";
    const toc = [["s-rec", "Recommendation"], ["s-comp", "Competitive analysis"], ["s-audit", "Current design audit"], ["s-logo", "Logo concepts"], ["s-mark", "Recommended logo"], ["s-color", "Colour"], ["s-type", "Typography"], ["s-msg", "Messaging"], ["s-map", "Navigation & sitemap"], ["s-screens", "Screens"], ["s-ba", "Before & after"], ["s-settings", "Settings redesign"], ["s-system", "Design system"], ["s-plan", "Delivery plan"], ["s-decide", "Your decision"]];
    return '<article class="doc">' +
      '<div class="doc-hero"><span class="eyebrow">Phase 4 · Design approval (4.11) · 9 December 2026 prototype data</span><h1>Kelbara brand and product design proposal</h1>' +
        "<p>A recommended brand, visual system and product redesign for kelbara.com and the whole app, built as a working prototype with sample data. Use the bar at the top to switch between the website, sign-up and the app, compare the three directions, and check light, dark, tablet and mobile.</p>" +
        '<div class="t-row" style="flex-wrap:wrap"><button class="btn primary" data-act="jump" data-i="0">' + icon("monitor", "sm") + 'Open the website</button><button class="btn secondary" data-act="jump" data-i="2">' + icon("dashboard", "sm") + 'Open the app</button><button class="btn secondary" data-act="jump" data-i="13">' + icon("plus", "sm") + "Try sign-up</button></div>" +
        '<nav class="toc" aria-label="Contents">' + toc.map(([h, t]) => '<a href="#' + h + '" data-act="toc" data-to="' + h + '">' + t + "</a>").join("") + "</nav></div>" +

      sec("s-rec", "Summary", "The recommendation", null,
        '<div class="callout"><p><b>Direction A, Tidewater, with the Keystone mark and the line “Work, shaped to fit.”</b></p><p>Deep teal and ink give Kelbara the calm, trustworthy feel of an enterprise tool without borrowing Jira\'s blue, Asana\'s coral or monday.com\'s rainbow. The Keystone mark carries the brand idea: the piece shaped to fit is what holds the whole structure up. The product leads with what it does today: boards that fit the job, clear ownership, blockers and sign-off. It makes no AI claims and shows no borrowed social proof.</p></div>' +
        '<div class="grid3">' + [["layers", "One system, site and app", "The same tokens, type and components drive the website and the product, so signing up feels like stepping into the page you just saw."], ["eye", "Show, don't claim", "The hero is a working product with sample data. Credibility comes from what visitors can try, not from logos or numbers we don't have."], ["sliders", "Built on what exists", "The redesign reskins today's components and tokens. Only the settings redesign needs a small additive migration."]].map(([ic, h, p]) => '<div class="card-s find"><h3>' + icon(ic) + h + "</h3><p>" + p + "</p></div>").join("") + "</div>") +

      sec("s-comp", "1 · Research", "Competitive analysis", "Reviewed the current home pages of Jira, Asana, monday.com, Linear and Notion on 5 December 2026. They are benchmarks for quality, not templates.",
        '<div class="tbl-doc-wrap"><table class="tbl-doc"><thead><tr><th>Product</th><th>How it positions itself</th><th>How it shows the product</th><th>How it earns trust</th><th>What Kelbara takes</th></tr></thead><tbody>' +
        [["Jira", "“Turn plans into agent-ready tasks.” Work for teams and AI agents.", "Static screenshots, linked videos", "Fortune 500 share, customer logos, 300,000+ companies", "Enterprise calm: restrained colour, dense but orderly"],
         ["Asana", "“Supercharge your teams with AI.” Human and agent teams.", "Animated diagrams and UI screenshots", "Fortune 100 share, logo carousel, named executive quote", "Outcome-led sections that name a problem, then show the fix"],
         ["monday.com", "“The AI workspace for people and agents.”", "Auto-playing videos, tabbed use-case carousel", "Fortune 500 share, Gartner and Forrester, compliance badges", "Switching between industries and teams inside one demo"],
         ["Linear", "“The product development system for teams and agents.”", "Real issue UI, code diffs, changelog", "Customer quotes, design quality itself", "Precision: tight type, exact spacing, product UI as the hero"],
         ["Notion", "“A shared brain for your team and agents.”", "Static hero image, integration icons", "Customer logos and photography", "Simplicity: one idea per section, generous whitespace"],
        ].map((r) => "<tr>" + r.map((c) => "<td>" + c + "</td>").join("") + "</tr>").join("") +
        '<tr class="us"><td>Kelbara (proposed)</td><td>“Work, shaped to fit.” Adaptive work management for teams that don\'t all work the same way.</td><td>A live, clickable product in the hero, with industry and view switching</td><td>Transparency: real features, explorable templates, plain security facts</td><td>A distinct teal identity and a product-first page</td></tr>' +
        "</tbody></table></div>" +
        '<div class="grid3">' + [["All five now lead with AI agents", "Kelbara has no AI features and shouldn't imply any. Leading with fit, clarity and ownership is honest, and it now stands out."], ["Their trust signals aren't available to us", "No customer logos, user counts or analyst badges until they're real. The working demo, the template previews and plain security facts carry credibility instead."], ["Two techniques worth adopting", "monday.com's industry switcher inside one demo, and Linear's use of real product UI as the hero. Both suit a product whose strength is adapting to different jobs."]].map(([h, p]) => '<div class="card-s find"><h3>' + h + "</h3><p>" + p + "</p></div>").join("") + "</div>") +

      sec("s-audit", "2 · Audit", "Current design audit", "Reviewed kelbara.com, the sign-in pages and the app (local copy with sample data), plus the token and theme code.",
        '<div class="grid2"><div class="card-s find"><h3>' + icon("tick") + 'Strengths to keep</h3><ul><li>A semantic colour token system (ink, line, canvas, surface, accent) with a no-flash light/dark switch.</li><li>A real feature set worth showing: templates, workstreams, sub-tasks, dependencies, sign-off, restricted boards, My Work.</li><li>IBM Plex Mono for task IDs, which keeps them scannable. Kept in every direction.</li><li>The blueprint idea: a precise, engineered feel. Direction A keeps the precision and drops the literal grid.</li></ul></div>' +
        '<div class="card-s find"><h3>' + icon("alert") + "Gaps</h3><ul>" +
        ["<b>No logo.</b> The wordmark is uppercase mono text and the icon (a chevron and bar) reads as a terminal prompt.", "<b>The landing page is thin.</b> No navigation, three short sections and a small demo. The “Rev. 01” stamp in the footer reads as a personal project.", "<b>Typography lacks range.</b> One family, mostly 13–15 px, with secondary text at 60–75% opacity. Headings and body don't separate.", "<b>Colour drifts from the tokens.</b> 180 hard-coded hex colours across 41 components, so dark mode and focus rings vary between screens.", "<b>Workspace settings are a rename form.</b> Members, templates and labels live in separate places; there are no regional preferences.", "<b>Mobile is a squeezed desktop.</b> No mobile navigation pattern, and the board doesn't snap column by column.", "<b>Controls crowd the work.</b> The board's filters take three rows before the first card, and the task panel shows every property as an open form field."].map((x) => "<li>" + x + "</li>").join("") + "</ul></div></div>") +

      sec("s-logo", "3 · Brand", "Three logo concepts", "Each concept is shown on light and dark, at favicon sizes and as an app icon. Use “Preview in prototype” to see any of them across the website and the app.",
        '<div class="grid3">' + LOGOS.map(logoCard).join("") + "</div>") +

      sec("s-mark", "4 · Brand", "Recommended logo and wordmark", "Keystone, with a lowercase wordmark set in the display face. The keystone takes the accent colour; in one-colour use the whole arch shares one colour.",
        '<div class="grid2"><div class="card-s" style="padding:28px;display:grid;gap:22px;justify-items:start">' +
          '<div class="logo" style="gap:14px"><span style="width:64px;height:64px;display:grid">' + K.logoMark("keystone", { c2: "var(--accent)" }) + '</span><span class="word" style="font-size:52px">kelbara</span></div>' +
          '<div class="t-row" style="gap:28px;flex-wrap:wrap"><span class="logo"><span style="width:32px;height:32px;display:grid">' + K.logoMark("keystone", { c1: "var(--ink)", c2: "var(--ink)" }) + '</span><span class="word">kelbara</span></span><span class="logo" style="padding:10px 14px;border-radius:10px;background:var(--hero-bg)"><span style="width:28px;height:28px;display:grid">' + K.logoMark("keystone", { c1: "var(--hero-ink)", c2: "var(--accent)" }) + '</span><span class="word" style="color:var(--hero-ink)">kelbara</span></span></div>' +
          '<ul style="padding-left:18px"><li>Clear space: the width of the keystone on every side.</li><li>Smallest size: 16 px for the symbol, 80 px wide for the lockup.</li><li>Colours: brand plus accent, one-colour ink, or reversed on dark. Never other colours or effects.</li><li>Before launch, the wordmark gets small hand adjustments (the k and a) so it isn\'t just typed text.</li></ul></div>' +
        '<div style="display:grid;gap:16px;align-content:start"><div class="card-s" style="overflow:hidden"><div style="aspect-ratio:1200/630;max-width:100%;background:var(--hero-bg);color:var(--hero-ink);padding:8%;display:grid;align-content:space-between;position:relative;overflow:hidden"><span class="logo"><span style="width:28px;height:28px;display:grid">' + K.logoMark("keystone", { c1: "var(--hero-ink)", c2: "var(--accent)" }) + '</span><span class="word" style="color:var(--hero-ink)">kelbara</span></span><b class="display" style="font-size:clamp(20px,3.4cqi,34px);line-height:1.05;max-width:12ch">Work, shaped to fit.</b><span style="position:absolute;right:-8%;bottom:-20%;width:55%;opacity:.1;display:grid">' + K.logoMark("keystone", { c1: "var(--hero-ink)", c2: "var(--hero-ink)" }) + '</span></div><p class="faint" style="font-size:12.5px;padding:10px 14px">Social sharing image, 1200 × 630</p></div>' +
          '<div class="card-s" style="padding:14px 16px;display:flex;gap:14px;align-items:center;flex-wrap:wrap"><span style="display:flex;align-items:center;gap:8px;padding:6px 12px;border-radius:8px 8px 0 0;background:var(--sunken);font-size:12.5px"><span style="width:16px;height:16px;display:grid">' + K.logoMark("keystone", { c2: "var(--accent)" }) + '</span>Kelbara · Riverside Clinic</span><span class="faint" style="font-size:12.5px">Favicon at 16 px in a browser tab</span></div></div></div>') +

      sec("s-color", "5 · Visual system", "Directions and colour", "Pick a direction to restyle the whole prototype. Each one has a full light and dark palette; semantic colours (blocked, due soon, complete, sign-off) stay the same across directions.",
        '<div class="dir-cards">' + Object.entries(DIRS).map(([k, d]) => '<button class="dir-card" aria-pressed="' + (S.dir === k) + '" data-act="set-dir" data-k="' + k + '"><span class="sw">' + d.sw.map((c) => '<i style="background:' + c + '"></i>').join("") + '</span><span class="body"><b>' + d.name + '<span class="tag ' + (k === "a" ? "brand" : "plain") + '">' + d.tag + '</span></b><p class="muted">' + d.text + "</p></span></button>").join("") + "</div>" +
        "<h3>Palette for " + DIRS[S.dir].name + " · " + (S.mode === "dark" ? "dark" : "light") + " theme</h3>" + swatches() +
        '<p class="faint" style="font-size:13px">Text colours meet WCAG AA (4.5:1) on their backgrounds in both themes; the values are checked again during implementation.</p>') +

      sec("s-type", "6 · Visual system", "Typography", S.dir === "a" ? "Schibsted Grotesk for display, Instrument Sans for the interface, IBM Plex Mono for IDs and figures. All free under the SIL Open Font License and served through next/font, at no cost." : S.dir === "b" ? "IBM Plex Sans throughout with Plex Mono for IDs, as today, with a wider size range and stronger weights." : "Bricolage Grotesque for display, Figtree for the interface, JetBrains Mono for IDs. All free under the SIL Open Font License.",
        typeSpec() + '<p class="faint" style="font-size:13px">App text never goes below 12 px. Secondary text uses its own colour token instead of reduced opacity, so contrast stays predictable.</p>') +

      sec("s-msg", "7 · Brand", "Messaging and tagline", "Professional, plain and specific. Every line describes something the product does today.",
        '<div class="msg-grid">' + [["Category", "Adaptive work management"], ["Tagline", '<span class="big">Work, shaped to fit.</span>'], ["Hero", "Plan, track and sign off work on boards built for the job. Start from a construction, software or project template, then shape the columns, task types and fields around how your team already works."], ["Promise", "One platform. Every team. Your way."], ["Philosophy", "Same board. Different job."], ["Calls to action", "Get started free · Explore the platform"], ["Closing line", "Great work starts here."]].map(([k, v]) => "<div>" + k + "</div><div>" + v + "</div>").join("") + "</div>" +
        '<div class="grid2"><div class="card-s find"><h3>Alternatives considered</h3><ul><li><b>“The way you work. Reimagined.”</b> Familiar SaaS phrasing; “reimagined” makes a claim without saying anything specific.</li><li><b>“Your work. Your workflow.”</b> Clear, and a good secondary line for the templates section.</li></ul></div><div class="card-s find"><h3>Voice</h3><ul><li>Name real features and real situations: punch lists, code review, sign-off.</li><li>Confident, never hyped. No “revolutionary”, no AI claims.</li><li>Social proof only once it is real and permitted.</li></ul></div></div>') +

      sec("s-map", "10 · Website", "Navigation and sitemap", "Five top-level areas, consolidated so that every page has real content at launch. Company lives in the footer.",
        '<div class="sitemap">' + [["Product", ["Overview", "Boards & views", "Tasks & ownership", "Dashboards & My Work", "Sign-off & collaboration", "Security & permissions"]], ["Solutions", ["Construction", "Software development", "Project management", "Business operations", "IT, marketing and others: sections on the project management page until they have their own templates"]], ["Templates", ["Gallery", "Construction", "Software Development", "General Project Management", "Blank and custom templates"]], ["Resources", ["Getting started", "Help centre", "What's new", "FAQ"]], ["Company", ["About", "Contact", "Privacy (legal review)", "Terms (legal review)"]]].map(([h, items]) => "<div><b>" + h + "</b><ul>" + items.map((x) => "<li>" + x + "</li>").join("") + "</ul></div>").join("") + "</div>") +

      sec("s-screens", "8, 9, 11–16 · Prototype", "Every screen in the prototype", "Each button opens the working prototype at that screen. Switch theme and device from the top bar at any point.", screens()) +

      sec("s-ba", "17 · Comparison", "Before and after", "Today's screens on the left, the proposed design on the right.",
        BA.map(([k, t, bt, at]) => '<div style="display:grid;gap:10px"><h3>' + t + '</h3><div class="ba"><figure><img src="before/' + k + '.png" alt="Current ' + t + '" loading="lazy" data-act="zoom" style="cursor:zoom-in"><figcaption><b>Before</b><span>' + bt + '</span></figcaption></figure><figure><img src="after/' + k + "-" + S.dir + (S.mode === "dark" ? "-dark" : "") + '.jpg" alt="Proposed ' + t + '" loading="lazy" onerror="this.onerror=null;this.src=\'after/' + k + '-a.jpg\'" data-act="zoom" style="cursor:zoom-in"><figcaption><b>After</b><span>' + at + "</span></figcaption></figure></div></div>").join("")) +

      sec("s-settings", "4.13 · Administration", "Workspace, personal and board settings", "Three clearly separated scopes. Each section is tagged with what it takes to ship; the prototype shows the same tags in each section's header.",
        '<div class="tbl-doc-wrap"><table class="tbl-doc"><thead><tr><th>Section</th><th>Today</th><th>Proposed</th><th>Delivery</th></tr></thead><tbody>' +
        [["General", "Rename only", "Logo, name, description, URL", '<span class="tag warn">Additive migration</span>'], ["Preferences", "None", "Time zone, date format, start of week; used by dashboards, calendars, due dates and reminders", '<span class="tag warn">Additive migration</span>'], ["Members & access", "Separate Members page", "Members, invitations and roles in settings", '<span class="tag ok">Redesign only</span>'], ["Boards", "Board list in sidebar", "Active and restricted boards in one place", '<span class="tag ok">Redesign only</span> (archived boards: Phase 5)'], ["Templates", "In New Board page", "Workspace templates managed centrally", '<span class="tag ok">Redesign only</span>'], ["Labels", "Created from tasks", "Rename, recolour, delete in one place", '<span class="tag info">Small API</span>'], ["Notifications", "Fixed reminders", "Workspace reminder defaults and time", '<span class="tag plain">Phase 5 (5.7)</span>'], ["Security", "Not shown", "Read-only summary now; invitation policy later", '<span class="tag plain">Phase 6 (6.6)</span>'], ["Activity log", "Per task", "Searchable admin view of the existing audit log", '<span class="tag info">Read API</span>'], ["Data & storage", "None", "This workspace\'s usage only; CSV exports", '<span class="tag info">Read API</span>'], ["Advanced", "Delete board only", "Typed confirmation for deletion; ownership transfer later", '<span class="tag plain">Phase 6 (6.6)</span>']].map((r) => "<tr>" + r.map((c) => "<td>" + c + "</td>").join("") + "</tr>").join("") +
        "</tbody></table></div>" +
        '<div class="callout"><p><b>Room for Phase 7 without building it.</b> The settings navigation has space for a future “Plan & usage” section, and Data & storage already reports usage per workspace. Nothing is limited, priced or gated, and no billing code is added.</p></div>') +

      sec("s-system", "4.3 · Design system", "Principles for every screen", null,
        '<div class="grid3">' + [["Density", "Comfortable by default, compact for boards and lists. 32–36 px controls, 14 px interface text, 12 px minimum."], ["Shape", "Radius 6 / 8 / 12 px by role. Borders separate; shadows mean something floats (menus, panels, dragged cards)."], ["Colour", "Brand colour marks actions and selection only. State uses semantic colours with a shape or label, never colour alone."], ["Motion", "150–220 ms, only for state changes: panels sliding in, cards lifting when dragged. Turned off with reduced motion."], ["Icons", "Lucide (already installed), 1.8 px stroke on a 24 px grid. Workflow stages get their own filled-circle indicator."], ["Accessibility", "AA contrast in both themes, visible focus rings, full keyboard support, 44 px touch targets on mobile, labelled controls."]].map(([h, p]) => '<div class="card-s find"><h3>' + h + "</h3><p>" + p + "</p></div>").join("") + "</div>") +

      sec("s-plan", "4.12 · Delivery", "How it ships after approval", "Small, independently tested releases through the usual workflow: implement, test, PR, merge, deploy, authenticated production smoke. No new services, no paid fonts, no cost.",
        '<div class="tbl-doc-wrap"><table class="tbl-doc"><thead><tr><th>Release</th><th>What changes</th><th>Database</th></tr></thead><tbody>' +
        [["R1 Foundations", "Tokens for both themes, fonts, logo, favicon, app icon, social images; replace hard-coded colours", "None"], ["R2 Website", "New landing page, navigation, templates and solutions pages, FAQ, footer, SEO metadata", "None"], ["R3 Showcase", "Interactive product demo on the site, built from the app's own components with sample data", "None"], ["R4 App shell", "Sidebar, top bar, mobile navigation, dashboard, My Work, inbox, search", "None"], ["R5 Board, list, panel", "Kanban cards and density, list/table, task panel, calendar and timeline", "None"], ["R6 Auth & onboarding", "Log in, sign up, reset, onboarding steps, first-run checklist, blank-board column suggestions", "None"], ["R7 Settings", "Personal, workspace and board settings; regional preferences honoured across the app", "Additive: workspace logo, description, time zone, date format, week start"], ["R8 Polish", "Accessibility audit, performance, visual regression across themes and devices", "None"]].map((r) => "<tr>" + r.map((c) => "<td>" + c + "</td>").join("") + "</tr>").join("") +
        "</tbody></table></div>") +

      sec("s-decide", "Approval", "What I need from you", null,
        '<div class="card-s find" style="padding:20px 22px"><ul><li><b>Approve the direction:</b> A · Tidewater, the Keystone mark and “Work, shaped to fit.” Or name the alternative you prefer.</li><li><b>Optional preferences:</b> lowercase or title-case wordmark; light sidebar (as shown in A) or the dark sidebar used in B and C.</li><li>Anything you want changed in the landing copy before it goes live.</li></ul><p>After approval I implement it release by release, in the order above, under the standing release policy.</p></div>') +
      "</article>" +
      (S.zoom ? '<div class="dlg-scrim" style="position:fixed" data-act="unzoom" role="dialog" aria-label="Enlarged screenshot"><img src="' + esc(S.zoom) + '" alt="" style="max-width:min(1280px,100%);max-height:90vh;border-radius:10px;box-shadow:var(--shadow-pop)"></div>' : "");
  };

  K.R.after = function () {
    // Fill token hex values in the palette from the live computed styles.
    const kb = document.getElementById("kb");
    const cs = getComputedStyle(kb);
    kb.querySelectorAll("[data-tok]").forEach((el) => { el.textContent = cs.getPropertyValue(el.getAttribute("data-tok")).trim(); });
    // Keep the active settings section visible in the horizontal mobile nav.
    const cur = kb.querySelector('.set-nav [aria-current="page"]');
    const nav = cur && cur.closest(".set-nav");
    if (nav && nav.scrollWidth > nav.clientWidth) nav.scrollLeft = cur.offsetLeft - nav.clientWidth / 2 + cur.clientWidth / 2;
  };

  on("zoom", (el) => { S.zoom = el.currentSrc || el.src; });
  on("unzoom", () => { S.zoom = null; });
  on("use-logo", (el) => { S.logo = el.getAttribute("data-k"); K.store.set("logo", S.logo); });
  on("set-dir", (el) => { S.dir = el.getAttribute("data-k"); K.store.set("dir", S.dir); });
  on("toc", (el) => { const id = el.getAttribute("data-to"); setTimeout(() => { const t = document.getElementById(id); if (t) t.scrollIntoView({ behavior: "smooth", block: "start" }); }, 0); });
  on("jump", (el) => {
    const [view, o] = JUMPS[Number(el.getAttribute("data-i"))];
    if (o.device) S.device = o.device;
    if (view === "app") {
      if (o.page) S.app.page = o.page;
      if (o.bview) S.app.bview = o.bview;
      S.app.panel = o.panel || null;
      if (o.scope) { S.set.scope = o.scope; S.set.sec = o.sec; }
      S.app.board = "CON";
    }
    if (view === "auth") S.auth = o.auth;
    K.go(view);
  });
})();
