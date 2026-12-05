/* Kelbara Phase 4 prototype: product views (shared by the website
   showcase and the app), the app shell, task panel, settings and auth. */
(function () {
  "use strict";
  const K = window.KB;
  const { D, S, boards, icon, esc, av, person, due, fmtDate, dayFromOffset, prio, catDot, cardKey, findCard, allCards, isDone, logo, on } = K;

  const LABEL_COLORS = { Safety: "#C1440E", "Weather delay": "#2F6F9F", "Customer-reported": "#D98324", Regression: "#C1440E", Risk: "#C1440E" };
  const CAT_LABEL = { NOT_STARTED: "Not started", IN_PROGRESS: "In progress", IN_REVIEW: "In review", COMPLETED: "Completed" };

  /* ---------- Filters ---------- */
  function visibleCards(b, scope) {
    const f = scope === "app" ? S.app.filter : { mine: false, blocked: false };
    const q = scope === "app" ? S.app.q.trim().toLowerCase() : "";
    return b.cards.filter((c) => {
      if (f.mine && c.owner !== "JE" && !(c.collab || []).includes("JE") && c.approver !== "JE") return false;
      if (f.blocked && !c.blocked) return false;
      if (q && !(c.t.toLowerCase().includes(q) || cardKey(b, c).toLowerCase().includes(q))) return false;
      return true;
    });
  }

  /* ---------- Card ---------- */
  function cardHTML(b, c, scope) {
    const done = isDone(b, c);
    const d = due(c.due, done);
    const key = cardKey(b, c);
    const tc = b.types[c.type] || "#6B7280";
    const labels = (c.labels || []).map((l) => '<span class="lbl-chip" style="--lc:' + (LABEL_COLORS[l] || "#5B6472") + '">' + esc(l) + "</span>").join("");
    const collab = [c.owner].concat(c.collab || []).map((p) => av(p)).join("");
    const meta = [];
    if (d) meta.push('<span class="' + d.cls + '">' + icon("clock", "sm") + d.label + "</span>");
    if (c.check) meta.push('<span title="Checklist">' + icon("check", "sm") + c.check[0] + "/" + c.check[1] + "</span>");
    if (c.sub) meta.push('<span title="Sub-tasks">' + icon("sub", "sm") + c.sub[0] + "/" + c.sub[1] + "</span>");
    if (c.att) meta.push('<span class="opt" title="Attachments">' + icon("clip", "sm") + c.att + "</span>");
    if (c.comments) meta.push('<span class="opt" title="Comments">' + icon("msg", "sm") + c.comments + "</span>");
    if (c.deps) meta.push('<span class="opt" title="Depends on ' + c.deps.join(", ") + '">' + icon("link", "sm") + c.deps.length + "</span>");
    return (
      '<div class="tcard' + (c.blocked ? " blocked" : "") + (done ? " done" : "") + '" role="button" tabindex="0" draggable="true" data-drag="' + key + '" data-act="open" data-card="' + key + '" data-scope="' + scope + '" aria-label="' + esc(key + " " + c.t) + '">' +
        '<div class="t-row"><span class="t-type"><i style="background:' + tc + '"></i>' + esc(c.type) + '</span><span class="t-id" style="margin-left:auto">' + key + "</span></div>" +
        '<div class="t-title">' + esc(c.t) + "</div>" +
        (labels ? '<div class="t-row" style="flex-wrap:wrap">' + labels + "</div>" : "") +
        (c.blocked ? '<div class="t-block">' + icon("blocked", "sm") + '<span><b>Blocked</b><span class="reason"> · ' + esc(c.blocked) + "</span></span></div>" : "") +
        (c.signoff && !done ? '<div class="t-sign">' + icon("badge", "sm") + "Awaiting sign-off · " + esc(person(c.approver).name.split(" ")[0]) + "</div>" : "") +
        (meta.length ? '<div class="t-meta">' + meta.join("") + "</div>" : "") +
        '<div class="t-foot"><span class="ws-chip">' + (c.ws ? '<i style="background:' + (b.workstreams[c.ws] || "#999") + '"></i>' + esc(c.ws) : "") + '</span><span class="t-row" style="gap:8px">' + prio(c.p) + '<span class="stack">' + collab + "</span></span></div>" +
      "</div>"
    );
  }

  /* ---------- Board view ---------- */
  function boardView(b, scope, compact) {
    if (!b.columns.length) return blankBoard();
    const cards = visibleCards(b, scope);
    const cols = b.columns.map((col, i) => {
      const list = cards.filter((c) => c.col === i);
      return (
        '<section class="col" data-drop="' + b.key + ":" + i + '" aria-label="' + esc(col.name) + '">' +
          '<header class="col-head">' + catDot(col.category) + "<h3>" + esc(col.name) + '</h3><span class="n">' + list.length + "</span>" +
            (col.signoff ? '<span class="tag review so" title="Tasks need sign-off to enter this column">' + icon("badge", "sm") + "Sign-off</span>" : "") +
            '<button class="btn ghost icon sm" aria-label="Column options">' + icon("more") + "</button></header>" +
          '<div class="col-body">' + list.map((c) => cardHTML(b, c, scope)).join("") + "</div>" +
          (scope === "app" && col.category !== "COMPLETED" ? '<button class="col-add" data-act="quick-add" data-col="' + i + '">' + icon("plus", "sm") + "Add task</button>" : "") +
        "</section>"
      );
    }).join("");
    return '<div class="board' + (compact || S.app.density === "compact" && scope === "app" ? " compact" : "") + '" data-sk="board-' + scope + '">' + cols + "</div>";
  }

  function blankBoard() {
    const sets = [
      ["To Do", "In Progress", "Done"],
      ["Backlog", "In Progress", "Review", "Done"],
      ["Requested", "Approved", "In Progress", "Delivered"],
    ];
    return '<div class="page-pad" style="display:grid;place-items:center;min-height:100%"><div class="card-s" style="max-width:560px;padding:28px;display:grid;gap:16px;text-align:center;justify-items:center">' +
      '<div style="width:48px;height:48px;border-radius:12px;display:grid;place-items:center;background:var(--brand-soft);color:var(--brand-text)">' + icon("columns", "lg") + "</div>" +
      '<h2 class="display" style="font-size:22px">Shape your workflow</h2><p class="muted">A blank board starts with nothing. Pick a set of columns to begin with, or add your own. You can rename, reorder and categorise them at any time.</p>' +
      '<div style="display:grid;gap:8px;width:100%">' + sets.map((s, i) => '<button class="btn secondary" style="justify-content:flex-start;height:auto;padding:10px 14px" data-act="blank-cols" data-i="' + i + '"><span class="flow">' + s.map((n, j) => (j ? '<span class="arrow">' + icon("right", "sm") + "</span>" : "") + '<span class="step" style="height:26px">' + n + "</span>").join("") + "</span></button>").join("") + "</div>" +
      '<button class="btn ghost" data-act="toast" data-msg="Column added">' + icon("plus") + "Add a column myself</button></div></div>";
  }

  /* ---------- List / table ---------- */
  function listView(b, scope) {
    const fields = b.fieldNames.slice(0, 2);
    let rows = visibleCards(b, scope).slice();
    const sort = S.app.sort;
    const pri = { URGENT: 0, HIGH: 1, MEDIUM: 2, LOW: 3 };
    if (sort) {
      const dir = sort.dir === "desc" ? -1 : 1;
      rows.sort((x, y) => {
        const v = (c) => sort.key === "due" ? (c.due ?? 999) : sort.key === "p" ? pri[c.p] : sort.key === "n" ? c.n : sort.key === "owner" ? person(c.owner).name : String(c[sort.key] || "");
        return v(x) > v(y) ? dir : v(x) < v(y) ? -dir : 0;
      });
    }
    const groupBy = scope === "app" ? S.app.group : "status";
    const groups = [];
    if (groupBy === "status") b.columns.forEach((col, i) => groups.push({ label: col.name, cat: col.category, rows: rows.filter((c) => c.col === i) }));
    else if (groupBy === "workstream") Object.keys(b.workstreams).forEach((w) => groups.push({ label: w, color: b.workstreams[w], rows: rows.filter((c) => c.ws === w) }));
    else groups.push({ label: null, rows });
    const th = (key, label, cls) => '<th class="' + (cls || "") + '"><button data-act="sort" data-key="' + key + '">' + label + (sort && sort.key === key ? icon(sort.dir === "desc" ? "down" : "sort", "sm") : "") + "</button></th>";
    const sel = S.app.sel;
    const head = "<tr>" + '<th class="sticky-l" style="width:40px"><input type="checkbox" class="chk" aria-label="Select all" data-act="sel-all"' + (sel.length && sel.length === rows.length ? " checked" : "") + "></th>" +
      th("n", "ID") + th("t", "Task") + th("col", "Status") + th("type", "Type") + th("p", "Priority") + th("owner", "Owner") + th("due", "Due") + th("ws", "Workstream") +
      fields.map((f) => '<th class="' + (/Cost|Points|Effort/.test(f) ? "r" : "") + '">' + esc(f) + "</th>").join("") + "</tr>";
    const body = groups.filter((g) => g.rows.length || groupBy === "status").map((g) => {
      const gh = g.label ? '<tr class="grp"><td colspan="' + (9 + fields.length) + '"><span class="t-row">' + (g.cat ? catDot(g.cat) : '<span class="catdot" style="background:' + g.color + '"></span>') + esc(g.label) + ' <span class="faint" style="font-weight:500">' + g.rows.length + "</span></span></td></tr>" : "";
      return gh + g.rows.map((c) => {
        const key = cardKey(b, c);
        const d = due(c.due, isDone(b, c));
        const on = sel.includes(key);
        return '<tr class="' + (on ? "sel" : "") + '">' +
          '<td class="sticky-l"><input type="checkbox" class="chk" aria-label="Select ' + key + '" data-act="sel" data-card="' + key + '"' + (on ? " checked" : "") + "></td>" +
          '<td class="mono faint">' + key + "</td>" +
          '<td class="title"><div class="tcell"><span contenteditable="true" spellcheck="false" data-input="rename" data-card="' + key + '">' + esc(c.t) + "</span>" + (c.blocked ? ' <span class="tag danger" style="margin-left:6px">Blocked</span>' : "") + ' <button class="btn ghost icon sm" aria-label="Open ' + key + '" data-act="open" data-card="' + key + '" data-scope="' + scope + '">' + icon("right", "sm") + "</button></div></td>" +
          '<td><span class="t-row">' + catDot(b.columns[c.col].category) + '<select class="cellsel" aria-label="Status" data-change="set-col" data-card="' + key + '">' + b.columns.map((col, i) => "<option value=\"" + i + "\"" + (i === c.col ? " selected" : "") + ">" + esc(col.name) + "</option>").join("") + "</select></span></td>" +
          '<td><span class="t-type"><i style="background:' + b.types[c.type] + '"></i>' + esc(c.type) + "</span></td>" +
          '<td><span class="t-row">' + prio(c.p) + '<span class="muted">' + c.p.charAt(0) + c.p.slice(1).toLowerCase() + "</span></span></td>" +
          '<td><span class="t-row">' + av(c.owner) + esc(person(c.owner).name) + "</span></td>" +
          '<td class="num ' + (d && d.over ? "" : "") + '" style="' + (d && d.over ? "color:var(--danger);font-weight:600" : "") + '">' + (d ? d.label : "") + "</td>" +
          "<td>" + (c.ws ? '<span class="ws-chip"><i style="background:' + b.workstreams[c.ws] + '"></i>' + esc(c.ws) + "</span>" : "") + "</td>" +
          fields.map((f) => { const v = (c.f || {})[f]; const num = typeof v === "number"; return '<td class="' + (num ? "r num" : "") + '">' + (v == null ? '<span class="faint">—</span>' : num && /Cost/.test(f) ? "£" + v.toLocaleString("en-GB") : esc(v)) + "</td>"; }).join("") +
          "</tr>";
      }).join("");
    }).join("");
    return '<div class="tbl-wrap" data-sk="list-' + scope + '"><table class="tbl"><thead>' + head + "</thead><tbody>" + body + "</tbody></table></div>" +
      (scope === "app" && sel.length ? '<div class="bulk" role="toolbar" aria-label="Bulk actions"><b>' + sel.length + ' selected</b><button class="btn ghost sm" data-act="bulk" data-msg="Moved ' + sel.length + ' tasks">' + icon("arrow", "sm") + "Move</button><button class=\"btn ghost sm\" data-act=\"bulk\" data-msg=\"Owner updated\">" + icon("user", "sm") + "Assign</button><button class=\"btn ghost sm\" data-act=\"bulk\" data-msg=\"Archived " + sel.length + ' tasks">' + icon("archive", "sm") + 'Archive</button><button class="btn ghost icon sm" aria-label="Clear selection" data-act="sel-clear">' + icon("x", "sm") + "</button></div>" : "");
  }

  function backlogView(b, scope) {
    const rows = visibleCards(b, scope).filter((c) => b.columns[c.col].category === "NOT_STARTED");
    return '<div class="page-pad" data-sk="backlog"><div class="panel-s"><header><h2>Backlog</h2><span class="faint">' + rows.length + ' tasks not started · drag to rank</span></header>' +
      rows.map((c) => '<div class="row-item" data-act="open" data-card="' + cardKey(b, c) + '" data-scope="' + scope + '" role="button" tabindex="0">' + icon("more", "sm") + '<span class="mono faint" style="width:64px">' + cardKey(b, c) + '</span><span class="t-type" style="width:110px"><i style="background:' + b.types[c.type] + '"></i>' + esc(c.type) + '</span><span class="grow">' + esc(c.t) + "</span>" + prio(c.p) + av(c.owner) + "</div>").join("") + "</div></div>";
  }

  /* ---------- Calendar ---------- */
  function calendarView(b, scope) {
    const first = new Date(2026, 11, 1);
    const ws = S.prefs.weekStart === "Sun" ? 0 : 1;
    const lead = (first.getDay() - ws + 7) % 7;
    const start = new Date(first); start.setDate(1 - lead);
    const order = ws ? [1, 2, 3, 4, 5, 6, 0] : [0, 1, 2, 3, 4, 5, 6];
    let html = order.map((d) => '<div class="dow">' + K.DOW[d] + "</div>").join("");
    const cards = visibleCards(b, scope);
    for (let i = 0; i < 35; i++) {
      const day = new Date(start); day.setDate(start.getDate() + i);
      const off = Math.round((day - D.TODAY) / 864e5);
      const evs = cards.filter((c) => c.due === off);
      html += '<div class="day' + (day.getMonth() !== 11 ? " out" : "") + (off === 0 ? " today" : "") + '"><span class="d">' + day.getDate() + "</span>" +
        evs.slice(0, 3).map((c) => '<div class="ev" style="border-left-color:' + b.types[c.type] + '" data-act="open" data-card="' + cardKey(b, c) + '" data-scope="' + scope + '" role="button" tabindex="0">' + esc(c.t) + "</div>").join("") +
        (evs.length > 3 ? '<span class="faint" style="font-size:11px">+' + (evs.length - 3) + " more</span>" : "") + "</div>";
    }
    return '<div data-sk="cal-' + scope + '" style="overflow:auto;height:100%"><div style="display:flex;align-items:center;gap:10px;padding:16px 20px 0"><h3 class="display" style="font-size:18px">December 2026</h3><span class="faint" style="font-size:12.5px">Week starts ' + (ws ? "Monday" : "Sunday") + " · " + esc(S.prefs.tz) + '</span></div><div class="cal">' + html + "</div></div>";
  }

  /* ---------- Timeline ---------- */
  function timelineView(b, scope) {
    const startOff = -5, days = 21;
    let head = '<div class="hd" style="justify-content:flex-start;padding-left:12px">Task</div>';
    for (let i = 0; i < days; i++) { const d = dayFromOffset(startOff + i); head += '<div class="hd' + (startOff + i === 0 ? " today" : "") + '">' + K.DOW[d.getDay()].charAt(0) + d.getDate() + "</div>"; }
    const rows = visibleCards(b, scope).filter((c) => c.due != null && c.due >= startOff - 2 && c.due <= startOff + days).slice(0, 12).map((c) => {
      const len = 2 + (c.n % 5);
      const s = Math.max(c.due - len, startOff), e = Math.min(c.due, startOff + days - 1);
      const col0 = s - startOff + 2, span = Math.max(1, e - s + 1);
      return '<div class="nm"><span class="mono faint" style="font-size:11px">' + cardKey(b, c) + "</span>" + esc(c.t) + "</div>" +
        '<div style="grid-column:' + col0 + " / span " + span + ';padding:0 2px"><div class="tl-bar" style="background:' + (b.workstreams[c.ws] || "#5B6472") + ';width:100%" data-act="open" data-card="' + cardKey(b, c) + '" data-scope="' + scope + '" role="button" tabindex="0">' + esc(person(c.owner).name.split(" ")[0]) + "</div></div>" +
        '<div style="grid-column:' + (col0 + span) + ' / -1"></div>';
    }).join("");
    return '<div data-sk="tl-' + scope + '" style="height:100%;overflow:auto"><div class="tl"><div class="tl-grid">' + head + rows + "</div></div></div>";
  }

  /* ---------- Dashboard ---------- */
  function stats() {
    const all = allCards().filter(({ b, c }) => !isDone(b, c));
    return {
      open: all.length,
      week: all.filter(({ c }) => c.due >= 0 && c.due <= 6).length,
      over: all.filter(({ c }) => c.due < 0).length,
      blocked: all.filter(({ c }) => c.blocked).length,
      signoff: all.filter(({ c }) => c.signoff).length,
      mine: all.filter(({ c }) => c.signoff && c.approver === "JE").length,
    };
  }
  function dashboardView(scope) {
    const s = stats();
    const all = allCards();
    const attention = all.filter(({ b, c }) => !isDone(b, c) && (c.due < 0 || c.blocked || (c.signoff && c.approver === "JE")));
    const upcoming = all.filter(({ b, c }) => !isDone(b, c) && c.due >= 0 && c.due <= 7).sort((x, y) => x.c.due - y.c.due).slice(0, 6);
    const reason = (b, c) => c.signoff && c.approver === "JE" ? '<span class="tag review">Needs your sign-off</span>' : c.due < 0 ? '<span class="tag danger">Overdue</span>' : '<span class="tag danger">Blocked</span>';
    const row = (b, c, right) => '<div class="row-item" role="button" tabindex="0" data-act="open" data-card="' + cardKey(b, c) + '" data-scope="' + scope + '"><span class="board-key" style="background:' + b.color + '">' + b.key + '</span><span class="mono faint" style="font-size:12px">' + cardKey(b, c) + '</span><span class="grow">' + esc(c.t) + "</span>" + right + av(c.owner) + "</div>";
    const stat = (k, v, d, ic, tone) => '<button class="stat" data-act="go-page" data-page="mywork"><span class="k">' + icon(ic, "sm") + k + '</span><span class="v" style="' + (tone ? "color:var(--" + tone + ")" : "") + '">' + v + '</span><span class="d">' + d + "</span></button>";
    const prog = Object.values(boards).map((b) => {
      const tot = b.cards.length || 1;
      const by = (cat) => b.cards.filter((c) => b.columns[c.col].category === cat).length;
      const done = by("COMPLETED");
      return '<div class="prog-row"><div class="t-row"><span class="board-key" style="background:' + b.color + '">' + b.key + '</span><b style="font-size:13.5px">' + esc(b.name) + '</b><span class="faint num" style="margin-left:auto;font-size:12.5px">' + done + " of " + b.cards.length + " complete</span></div>" +
        '<div class="seg-bar">' + ["COMPLETED", "IN_REVIEW", "IN_PROGRESS", "NOT_STARTED"].map((cat) => '<i style="width:' + (by(cat) / tot * 100) + "%;background:var(--cat-" + { COMPLETED: "done", IN_REVIEW: "rv", IN_PROGRESS: "ip", NOT_STARTED: "ns" }[cat] + ')" title="' + CAT_LABEL[cat] + ": " + by(cat) + '"></i>').join("") + "</div></div>";
    }).join("");
    return (
      '<div class="page-pad" data-sk="dash-' + scope + '">' +
        (scope === "app" ? '<div class="greet"><div><p class="faint" style="font-size:13px">Wednesday, ' + fmtDate(D.TODAY) + '</p><h1>Good morning, Jordan</h1></div><div class="t-row"><button class="btn secondary sm hide-m" data-act="go-page" data-page="mywork">' + icon("mywork", "sm") + 'Open My Work</button><button class="btn primary sm" data-act="toast" data-msg="New task dialog">' + icon("plus", "sm") + "New task</button></div></div>" : "") +
        '<div class="stats">' + stat("Open tasks", s.open, "Across 3 boards", "board") + stat("Due this week", s.week, "Next 7 days", "calendar") + stat("Overdue", s.over, "Past due date", "clock", "danger") + stat("Blocked", s.blocked, "Flagged with a reason", "blocked", "danger") + stat("Awaiting sign-off", s.signoff, s.mine + " waiting on you", "badge", "review") + "</div>" +
        '<div class="dash"><div style="display:grid;gap:20px;align-content:start;min-width:0">' +
          '<section class="panel-s"><header><h2>Needs attention</h2><span class="tag danger">' + attention.length + '</span><button class="btn ghost sm" data-act="go-page" data-page="mywork">View all</button></header>' + attention.map(({ b, c }) => row(b, c, reason(b, c))).join("") + "</section>" +
          '<section class="panel-s"><header><h2>Board progress</h2><div class="legend" style="margin-left:auto"><span>' + catDot("COMPLETED") + "Complete</span><span>" + catDot("IN_REVIEW") + "Review</span><span>" + catDot("IN_PROGRESS") + "In progress</span><span>" + catDot("NOT_STARTED") + "Not started</span></div></header>" + prog + "</section>" +
        "</div><div style=\"display:grid;gap:20px;align-content:start;min-width:0\">" +
          '<section class="panel-s"><header><h2>Upcoming deadlines</h2></header>' + upcoming.map(({ b, c }) => { const d = due(c.due); return row(b, c, '<span class="num ' + "" + '" style="font-size:12.5px;' + (d.cls === "soon" ? "color:var(--warn);font-weight:600" : "color:var(--ink-3)") + '">' + d.label + "</span>"); }).join("") + "</section>" +
          '<section class="panel-s"><header><h2>Recent activity</h2></header>' + D.activity.map((a) => '<div class="row-item" style="align-items:flex-start">' + av(a.who) + '<span style="flex:1;min-width:0;font-size:13px;line-height:1.45"><b>' + esc(person(a.who).name) + "</b> " + a.what + ' <span class="mono" style="font-size:12px">' + a.card + "</span> " + esc(a.detail) + '<br><span class="faint" style="font-size:12px">' + a.ago + " ago</span></span></div>").join("") + "</section>" +
        "</div></div></div>"
    );
  }

  /* ---------- My Work ---------- */
  function myWorkView() {
    const mine = allCards().filter(({ c }) => c.owner === "JE" || (c.collab || []).includes("JE") || c.approver === "JE");
    const sec = (c, done) => {
      if (done) return "completed";
      if (c.signoff && c.approver === "JE") return "signoff";
      if (c.due < 0) return "overdue";
      if (c.due === 0) return "today";
      if (c.blocked) return "blocked";
      if (c.due <= 7) return "upcoming";
      return "later";
    };
    const SECS = [["signoff", "Awaiting your sign-off", "review"], ["overdue", "Overdue", "danger"], ["today", "Due today", "warn"], ["blocked", "Blocked", "danger"], ["upcoming", "Next 7 days", "info"], ["later", "Later", "plain"], ["completed", "Completed in the last 7 days", "ok"]];
    return '<div class="page-pad" data-sk="mywork" style="max-width:980px"><div class="greet"><div><h1>My Work</h1><p class="muted">Tasks you own, collaborate on or need to sign off, across every board.</p></div><div class="seg" role="group" aria-label="Role"><button aria-pressed="true">All</button><button aria-pressed="false">Owner</button><button aria-pressed="false">Sign-off</button></div></div>' +
      SECS.map(([k, label, tone]) => {
        const items = mine.filter(({ b, c }) => sec(c, isDone(b, c)) === k);
        const open = S.app.mw[k];
        return '<div class="mw-sec"><button data-act="mw-toggle" data-k="' + k + '" aria-expanded="' + open + '">' + icon(open ? "down" : "right", "sm") + label + ' <span class="tag ' + tone + '">' + items.length + "</span></button>" +
          (open ? '<div class="panel-s">' + (items.length ? items.map(({ b, c }) => { const d = due(c.due, isDone(b, c)); return '<div class="row-item" role="button" tabindex="0" data-act="open" data-card="' + cardKey(b, c) + '" data-scope="app">' + catDot(b.columns[c.col].category) + '<span class="mono faint" style="font-size:12px;width:58px">' + cardKey(b, c) + '</span><span class="grow">' + esc(c.t) + '</span><span class="faint hide-m" style="font-size:12.5px">' + esc(b.name) + "</span>" + (c.approver === "JE" && c.signoff ? '<span class="tag review">Sign-off</span>' : c.owner === "JE" ? '<span class="tag plain">Owner</span>' : '<span class="tag plain">Collaborator</span>') + '<span class="num" style="font-size:12.5px;width:72px;text-align:right;' + (d && d.over ? "color:var(--danger);font-weight:600" : "color:var(--ink-3)") + '">' + (d ? d.label : "") + "</span></div>"; }).join("") : '<p class="faint" style="padding:14px 16px;font-size:13px">Nothing here.</p>') + "</div>" : "") + "</div>";
      }).join("") + "</div>";
  }

  /* ---------- Task panel ---------- */
  const DESCS = {
    default: "Coordinate with the owner before starting. Attach photos or documents as evidence, and tick off the checklist as each item is verified.",
  };
  function taskPanel(key, scope) {
    const fc = findCard(key);
    if (!fc) return "";
    const { b, c } = fc;
    const done = isDone(b, c);
    const d = due(c.due, done);
    const tab = S.app.ptab;
    const filled = Object.entries(c.f || {});
    const empty = b.fieldNames.filter((f) => !(c.f || {})[f]);
    const checklist = c.check ? Array.from({ length: c.check[1] }, (_, i) => ({ t: ["Confirm drawings are current", "Isolate circuits", "Install back boxes", "Pull cable to panel", "Label circuits", "Photo evidence uploaded", "Contractor walk-through", "Snag list cleared", "Final check"][i % 9], dn: i < c.check[0] })) : [];
    const subs = c.sub ? Array.from({ length: c.sub[1] }, (_, i) => ({ k: b.key + "-" + (c.n + 40 + i), t: ["Level 1 east corridor", "Treatment rooms 5–8", "Plant room connections", "Design review", "Load test"][i % 5], dn: i < c.sub[0] })) : [];
    const sel = (opts, cur, act) => '<select class="cellsel" data-change="' + act + '" data-card="' + key + '">' + opts.map(([v, l]) => '<option value="' + v + '"' + (String(v) === String(cur) ? " selected" : "") + ">" + esc(l) + "</option>").join("") + "</select>";
    const prop = (ic, k, v) => '<div class="pk">' + icon(ic, "sm") + k + '</div><div class="pv">' + v + "</div>";
    const details =
      '<div class="tp-sec"><h3>Description</h3><p style="font-size:14px;line-height:1.6;color:var(--ink-2)">' + esc(c.desc || DESCS.default) + "</p></div>" +
      '<div class="tp-sec"><h3>' + icon("sub", "sm") + "Sub-tasks " + (subs.length ? '<span class="faint">' + c.sub[0] + " of " + c.sub[1] + "</span>" : "") + "</h3>" +
        (subs.length ? '<div class="bar" style="flex:none"><i style="width:' + (c.sub[0] / c.sub[1] * 100) + '%"></i></div>' : "") +
        '<div style="display:grid">' + subs.map((s) => '<div class="sub-row">' + catDot(s.dn ? "COMPLETED" : "IN_PROGRESS") + '<span class="mono faint" style="font-size:12px">' + s.k + "</span><span>" + esc(s.t) + "</span></div>").join("") + "</div>" +
        '<input class="input" placeholder="Add a sub-task and press Enter" aria-label="Add a sub-task" style="height:32px"></div>' +
      (checklist.length ? '<div class="tp-sec"><h3>' + icon("check", "sm") + 'Checklist <span class="faint">' + c.check[0] + " of " + c.check[1] + '</span></h3><div class="bar" style="flex:none"><i style="width:' + (c.check[0] / c.check[1] * 100) + '%"></i></div><div>' + checklist.map((it, i) => '<label class="chk-row' + (it.dn ? " dn" : "") + '"><input type="checkbox"' + (it.dn ? " checked" : "") + ' data-change="chk" data-card="' + key + '" data-i="' + i + '"><span>' + esc(it.t) + "</span></label>").join("") + "</div></div>" : "") +
      '<div class="tp-sec"><h3>' + icon("link", "sm") + "Dependencies</h3>" + (c.deps ? c.deps.map((dk) => { const x = findCard(dk); return x ? '<div class="sub-row">' + catDot(x.b.columns[x.c.col].category) + '<span class="faint" style="font-size:12.5px">Blocked by</span><span class="mono" style="font-size:12px">' + dk + "</span><span>" + esc(x.c.t) + "</span></div>" : ""; }).join("") : '<p class="faint" style="font-size:13px">No dependencies. Link a task this one waits on.</p>') + "</div>" +
      '<div class="tp-sec"><h3>' + icon("clip", "sm") + "Attachments " + (c.att ? '<span class="faint">' + c.att + "</span>" : "") + '</h3><div style="display:flex;gap:8px;flex-wrap:wrap">' + Array.from({ length: c.att || 0 }, (_, i) => '<div class="card-s" style="width:132px;padding:8px;display:grid;gap:6px"><div style="height:64px;border-radius:6px;background:var(--sunken);display:grid;place-items:center;color:var(--ink-3)">' + icon(i % 2 ? "folder" : "clip") + '</div><span style="font-size:12px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap">' + ["drawing-rev-C.pdf", "site-photo-0412.jpg", "spec-sheet.pdf"][i % 3] + "</span></div>").join("") + '<button class="card-s" style="width:132px;min-height:96px;display:grid;place-items:center;border-style:dashed;color:var(--ink-3);background:transparent;font-size:12.5px">' + icon("upload") + "Add files</button></div></div>";
    const comments = '<div style="display:grid;gap:14px">' +
      [["AO", "Can we confirm the panel schedule matches revision C before we close this out?", "2 h"], ["SW", "Yes, checked on site this morning. Photos attached. @Daniel can you book the inspector?", "1 h"], ["DR", "Booked for Thursday 8am.", "35 min"]].map(([w, t, ago]) => '<div class="comment">' + av(w) + '<div><div class="who"><b>' + esc(person(w).name) + '</b> <span class="faint">' + ago + ' ago</span></div><div class="bubble">' + esc(t).replace(/@(\w+)/, '<b style="color:var(--brand-text)">@$1</b>') + "</div></div></div>").join("") +
      '<div class="comment">' + av("JE") + '<div style="display:grid;gap:8px"><textarea class="input" placeholder="Write a comment. Type @ to mention someone." aria-label="Comment" style="min-height:70px"></textarea><div><button class="btn primary sm" data-act="toast" data-msg="Comment posted">Comment</button></div></div></div></div>';
    const activity = '<div>' + [["SW", "moved this to In Progress", "12 min"], ["DR", "added 2 sub-tasks", "3 h"], ["AO", "set the due date to " + (d ? d.label : "—"), "Yesterday"], ["AO", "created this task", "4 days"]].map(([w, t, ago]) => '<div class="act-row">' + av(w) + "<span><b>" + esc(person(w).name.split(" ")[0]) + "</b> " + esc(t) + '</span><span class="faint" style="margin-left:auto;font-size:12px">' + ago + "</span></div>").join("") + "</div>";
    return (
      '<div class="scrim" data-act="close-panel"></div>' +
      '<aside class="tpanel" role="dialog" aria-label="' + esc(key) + ' details">' +
        '<div class="tp-head"><span class="board-key" style="background:' + b.color + '">' + b.key + '</span><span class="crumbs" style="min-width:0"><span style="white-space:nowrap;overflow:hidden;text-overflow:ellipsis">' + esc(b.name) + '</span>' + icon("right", "sm") + '<span class="mono">' + key + '</span></span><span style="flex:1"></span>' +
          '<button class="btn ghost icon sm" aria-label="Copy task ID" data-act="toast" data-msg="Copied ' + key + '">' + icon("copy", "sm") + '</button><button class="btn ghost icon sm" aria-label="More actions">' + icon("more") + '</button><button class="btn ghost icon sm" aria-label="Close" data-act="close-panel">' + icon("x") + "</button></div>" +
        '<div class="tp-body" data-sk="panel">' +
          '<div style="display:grid;gap:10px"><div class="t-row" style="flex-wrap:wrap;gap:8px"><span class="t-type"><i style="background:' + b.types[c.type] + '"></i>' + esc(c.type) + "</span>" + (c.labels || []).map((l) => '<span class="lbl-chip" style="--lc:' + (LABEL_COLORS[l] || "#5B6472") + '">' + esc(l) + "</span>").join("") + '</div><h2 class="tp-title" contenteditable="true" spellcheck="false" data-input="rename" data-card="' + key + '">' + esc(c.t) + "</h2></div>" +
          (c.signoff && !done ? '<div class="signoff-banner">' + icon("badge", "lg") + '<div style="flex:1;font-size:13.5px"><b>Waiting for ' + esc(person(c.approver).name) + "</b><br><span class=\"muted\">This task moves to " + esc(b.columns[b.columns.length - 1].name) + " once it is signed off.</span></div>" + (c.approver === "JE" ? '<div class="t-row"><button class="btn secondary sm" data-act="toast" data-msg="Changes requested">Request changes</button><button class="btn primary sm" data-act="approve" data-card="' + key + '">Approve</button></div>' : "") + "</div>" : "") +
          (c.blocked ? '<div class="block-banner">' + icon("blocked") + '<div style="flex:1"><b>Blocked</b> · ' + esc(c.blocked) + '</div><button class="btn ghost sm" style="color:inherit" data-act="unblock" data-card="' + key + '">Clear</button></div>' : "") +
          '<div class="props">' +
            prop("columns", "Status", '<span class="status">' + catDot(b.columns[c.col].category) + sel(b.columns.map((col, i) => [i, col.name]), c.col, "set-col") + "</span>") +
            prop("user", "Owner", '<button class="pv-btn">' + av(c.owner) + esc(person(c.owner).name) + "</button>") +
            prop("users", "Collaborators", (c.collab || []).map((p) => '<button class="pv-btn">' + av(p) + esc(person(p).name.split(" ")[0]) + "</button>").join("") + '<button class="btn ghost icon sm" aria-label="Add collaborator">' + icon("plus", "sm") + "</button>") +
            prop("flag", "Priority", '<span class="t-row">' + prio(c.p) + sel([["URGENT", "Urgent"], ["HIGH", "High"], ["MEDIUM", "Medium"], ["LOW", "Low"]], c.p, "set-prio") + "</span>") +
            prop("calendar", "Due date", '<button class="pv-btn" style="' + (d && d.over ? "color:var(--danger);font-weight:600" : "") + '">' + (d ? d.label + (d.over ? " · overdue" : "") : "Add a date") + "</button>") +
            prop("layers", "Workstream", c.ws ? '<span class="ws-chip" style="font-size:13px"><i style="background:' + b.workstreams[c.ws] + '"></i>' + esc(c.ws) + "</span>" : '<span class="faint">None</span>') +
            (c.approver ? prop("badge", "Sign-off by", '<button class="pv-btn">' + av(c.approver) + esc(person(c.approver).name) + "</button>") : "") +
            filled.map(([k, v]) => prop("hash", esc(k), typeof v === "number" && /Cost/.test(k) ? '<span class="num">£' + v.toLocaleString("en-GB") + "</span>" : esc(v))).join("") +
          "</div>" +
          (empty.length ? '<button class="more-fields" data-act="toast" data-msg="Field menu">' + icon("plus", "sm") + " Add " + empty.map(esc).join(", ") + "</button>" : "") +
          '<div><div class="tp-tabs" role="tablist">' +
            [["details", "Details"], ["comments", "Comments", c.comments || 3], ["activity", "Activity"]].map(([k, l, n]) => '<button role="tab" aria-pressed="' + (tab === k) + '" data-act="ptab" data-k="' + k + '">' + l + (n ? ' <span class="tag plain">' + n + "</span>" : "") + "</button>").join("") +
          '</div><div style="display:grid;gap:22px;padding-top:18px">' + (tab === "comments" ? comments : tab === "activity" ? activity : details) + "</div></div>" +
        "</div>" +
      "</aside>"
    );
  }

  /* ---------- App shell ---------- */
  function sidebar() {
    const s = stats();
    const mwCount = allCards().filter(({ b, c }) => !isDone(b, c) && (c.owner === "JE" || c.approver === "JE")).length;
    const item = (page, ic, label, extra, cur) => '<button class="side-item" data-act="go-page" data-page="' + page + '"' + ((cur != null ? cur : S.app.page === page) ? ' aria-current="page"' : "") + ">" + icon(ic) + label + (extra || "") + "</button>";
    return (
      '<aside class="side' + (S.app.side ? " open" : "") + '" aria-label="Workspace navigation">' +
        '<div class="side-top"><button class="ws-switch" aria-label="Switch workspace"><span class="ws-logo">AG</span><span style="flex:1;min-width:0"><b>' + esc(D.workspace.name) + "</b><span>9 members</span></span>" + icon("down", "sm") + "</button>" +
        '<button class="side-search" data-act="palette">' + icon("search", "sm") + 'Search<span class="kbd">⌘K</span></button></div>' +
        '<nav class="side-nav">' +
          item("home", "home", "Home") +
          item("mywork", "mywork", "My Work", '<span class="count">' + mwCount + "</span>") +
          item("inbox", "bell", "Inbox", '<span class="count hot">2</span>') +
          '<div class="grp">Boards<button aria-label="New board" data-act="go-page" data-page="newboard">' + icon("plus", "sm") + "</button></div>" +
          Object.values(boards).map((b) => '<button class="side-item" data-act="go-board" data-board="' + b.key + '"' + (S.app.page === "board" && S.app.board === b.key ? ' aria-current="page"' : "") + '><span class="board-key" style="background:' + b.color + '">' + b.key + '</span><span style="flex:1;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap">' + esc(b.name) + "</span>" + (b.visibility === "Restricted" ? icon("lock", "sm") : "") + "</button>").join("") +
          '<div class="grp">Workspace</div>' +
          item("members", "users", "Members", "", S.app.page === "settings" && S.set.sec === "members") +
          item("settings", "settings", "Settings", "", S.app.page === "settings" && S.set.sec !== "members") +
        "</nav>" +
        '<div class="side-foot">' + av("JE", "lg") + '<div class="who"><b>Jordan Ellis</b><span>Admin</span></div><button class="btn ghost icon sm" aria-label="Switch theme" data-act="theme">' + icon(S.mode === "dark" ? "sun" : "moon") + "</button></div>" +
      "</aside>" + (S.app.side ? '<div class="scrim" style="z-index:44" data-act="side-close"></div>' : "")
    );
  }

  function mobileTop(title) {
    return '<div class="m-top"><button class="btn ghost icon" aria-label="Open navigation" data-act="side-open">' + icon("menu") + '</button><b style="flex:1;min-width:0;font-size:15px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis">' + esc(title) + '</b><button class="btn ghost icon" aria-label="Search" data-act="palette">' + icon("search") + "</button>" + av("JE") + "</div>";
  }
  function tabbar() {
    const t = (page, ic, label, badge) => '<button data-act="' + (page === "board" ? "go-board" : "go-page") + '" data-page="' + page + '" data-board="' + S.app.board + '"' + (S.app.page === page ? ' aria-current="page"' : "") + ">" + icon(ic, "lg") + label + (badge ? '<span class="badge">' + badge + "</span>" : "") + "</button>";
    return '<nav class="tabbar" aria-label="Primary">' + t("home", "home", "Home") + t("mywork", "mywork", "My Work") + t("board", "board", "Boards") + t("inbox", "bell", "Inbox", 2) + t("settings", "user", "Settings") + "</nav>";
  }

  function boardPage() {
    const b = boards[S.app.board];
    const v = S.app.bview;
    const views = [["board", "board", "Board"], ["list", "list", "List"], ["backlog", "backlog", "Backlog"], ["calendar", "calendar", "Calendar"], ["timeline", "timeline", "Timeline"]];
    const body = v === "list" ? listView(b, "app") : v === "backlog" ? backlogView(b, "app") : v === "calendar" ? calendarView(b, "app") : v === "timeline" ? timelineView(b, "app") : boardView(b, "app");
    return mobileTop(b.name) +
      '<header class="topbar"><div class="crumbs"><span class="board-key" style="background:' + b.color + '">' + b.key + "</span><b>" + esc(b.name) + "</b>" + (b.visibility === "Restricted" ? '<span class="tag plain hide-m">' + icon("lock", "sm") + "Restricted</span>" : "") + "</div>" +
        '<nav class="viewtabs" aria-label="Views">' + views.map(([k, ic, l]) => '<button aria-pressed="' + (v === k) + '" data-act="bview" data-v="' + k + '">' + icon(ic, "sm") + l + "</button>").join("") + "</nav>" +
        '<span class="spacer"></span><span class="stack hide-m">' + ["AO", "DR", "SW", "OH"].map((p) => av(p)).join("") + '</span><button class="btn secondary sm hide-m" data-act="go-settings" data-scope="board" data-sec="access">' + icon(b.visibility === "Restricted" ? "lock" : "users", "sm") + 'Share</button><button class="btn ghost icon sm hide-m" aria-label="Board settings" data-act="go-settings" data-scope="board" data-sec="bgeneral">' + icon("settings") + '</button><button class="btn primary sm" data-act="quick-add" data-col="0">' + icon("plus", "sm") + "New task</button></header>" +
      (S.firstRun === b.key ? firstRun() : "") +
      (b.columns.length ? '<div class="toolbar"><label class="search-in">' + icon("search", "sm") + '<input placeholder="Filter tasks" aria-label="Filter tasks" value="' + esc(S.app.q) + '" data-input="q"></label>' +
        '<button class="filter' + (S.app.filter.mine ? " on" : "") + '" data-act="filt" data-k="mine">' + icon("user", "sm") + "My tasks</button>" +
        '<button class="filter' + (S.app.filter.blocked ? " on" : "") + '" data-act="filt" data-k="blocked">' + icon("blocked", "sm") + "Blocked</button>" +
        '<button class="filter hide-m">' + icon("layers", "sm") + 'Workstream</button><button class="filter hide-m">' + icon("tag", "sm") + 'Type</button><button class="filter hide-m">' + icon("filter", "sm") + "More filters</button>" +
        '<span class="spacer" style="flex:1"></span>' +
        (v === "board" ? (function () { const dn = b.cards.filter((c) => b.columns[c.col].category === "COMPLETED").length; return '<span class="t-row hide-m" style="font-size:12.5px;color:var(--ink-3);width:150px" title="Board progress"><span class="bar"><i style="width:' + (dn / Math.max(1, b.cards.length) * 100) + '%;background:var(--cat-done)"></i></span><span class="num">' + dn + "/" + b.cards.length + " done</span></span>"; })() : "") +
        (v === "board" ? '<div class="seg hide-m" role="group" aria-label="Card density"><button aria-pressed="' + (S.app.density === "comfortable") + '" data-act="density" data-v="comfortable">' + icon("rows", "sm") + 'Comfortable</button><button aria-pressed="' + (S.app.density === "compact") + '" data-act="density" data-v="compact">' + icon("rows2", "sm") + "Compact</button></div>" : "") +
        (v === "list" ? '<label class="t-row hide-m" style="font-size:13px;color:var(--ink-2)">Group by <select class="select" style="height:28px;width:auto" data-change="group"><option value="status"' + (S.app.group === "status" ? " selected" : "") + '>Status</option><option value="workstream"' + (S.app.group === "workstream" ? " selected" : "") + '>Workstream</option><option value="none"' + (S.app.group === "none" ? " selected" : "") + '>None</option></select></label><button class="btn ghost sm hide-m" data-act="toast" data-msg="Exported CSV">' + icon("download", "sm") + "Export</button>" : "") +
      "</div>" : "") +
      '<div class="page">' + body + "</div>";
  }

  function firstRun() {
    const items = [["Create your first task", "plus", true], ["Invite your team", "users", false], ["Try the List view", "list", false], ["Set workspace time zone", "globe", false]];
    return '<div class="firstrun"><div class="t-row"><b>Your board is ready.</b><span class="faint" style="font-size:13px">A few things to try next. Hide this any time.</span><button class="btn ghost icon sm" style="margin-left:auto" aria-label="Hide" data-act="firstrun-off">' + icon("x", "sm") + '</button></div><div class="items">' + items.map(([t, ic, dn]) => '<button class="' + (dn ? "dn" : "") + '">' + icon(dn ? "tick" : ic, "sm") + t + "</button>").join("") + "</div></div>";
  }

  function inboxPage() {
    return mobileTop("Inbox") + '<header class="topbar"><div class="crumbs"><b>Inbox</b></div><span class="spacer"></span><button class="btn ghost sm" data-act="toast" data-msg="All marked as read">Mark all read</button></header><div class="page"><div class="page-pad" style="max-width:820px"><div class="panel-s">' +
      D.notifications.map((n) => '<div class="row-item" role="button" tabindex="0" data-act="open" data-card="' + n.card + '" data-scope="app" style="align-items:flex-start;padding:14px 16px">' + (n.unread ? '<span class="unread-dot"></span>' : '<span style="width:8px"></span>') + (n.who ? av(n.who) : '<span class="avatar" style="background:var(--warn)">' + "!" + "</span>") + '<span style="flex:1;min-width:0"><span class="t-row" style="font-size:12.5px"><b>' + esc(n.type) + '</b><span class="mono faint">' + n.card + '</span><span class="faint" style="margin-left:auto">' + n.ago + '</span></span><span style="display:block;font-size:13.5px;margin-top:2px" class="muted">' + esc(n.text) + "</span></span></div>").join("") +
      "</div></div></div>";
  }

  function newBoardPage() {
    return mobileTop("New board") + '<header class="topbar"><div class="crumbs"><b>New board</b></div></header><div class="page"><div class="page-pad" style="max-width:980px;display:grid;gap:20px"><div><h1 class="display" style="font-size:24px">Create a board</h1><p class="muted">Start from a template built for the job, or from a blank board. Everything stays editable afterwards.</p></div>' + K.R.templatePicker("app") + "</div></div>";
  }

  K.R.app = function () {
    let main;
    const p = S.app.page;
    if (p === "board") main = boardPage();
    else if (p === "mywork") main = mobileTop("My Work") + '<header class="topbar"><div class="crumbs"><b>My Work</b></div></header><div class="page">' + myWorkView() + "</div>";
    else if (p === "inbox") main = inboxPage();
    else if (p === "settings") main = K.R.settings();
    else if (p === "newboard") main = newBoardPage();
    else main = mobileTop("Home") + '<header class="topbar"><div class="crumbs"><b>Home</b></div><span class="spacer"></span><button class="btn ghost icon sm" aria-label="Notifications" data-act="go-page" data-page="inbox">' + icon("bell") + '</button></header><div class="page">' + dashboardView("app") + "</div>";
    return '<div class="app">' + sidebar() + '<div class="main">' + main + tabbar() + (S.app.panel ? taskPanel(S.app.panel, "app") : "") + (S.app.palette ? palette() : "") + "</div></div>";
  };

  function palette() {
    const q = S.app.pq.toLowerCase();
    const res = allCards().filter(({ b, c }) => !q || c.t.toLowerCase().includes(q) || cardKey(b, c).toLowerCase().includes(q)).slice(0, 7);
    return '<div class="dlg-scrim" data-act="palette-close" style="place-items:start center;padding-top:72px"><div class="dlg" style="width:min(600px,100%);padding:0;gap:0" data-act="noop"><label class="t-row" style="padding:12px 16px;border-bottom:1px solid var(--line)">' + icon("search") + '<input id="palette-q" class="input" style="border:0;height:32px;padding:0;outline:0;box-shadow:none" placeholder="Search tasks, boards and people" value="' + esc(S.app.pq) + '" data-input="pq" aria-label="Search"><span class="kbd">Esc</span></label><div style="padding:6px 0;max-height:380px;overflow:auto"><p class="faint" style="font-size:11.5px;padding:6px 16px;text-transform:uppercase;letter-spacing:.08em;font-weight:600">Tasks</p>' +
      res.map(({ b, c }) => '<div class="row-item" style="border:0" role="button" tabindex="0" data-act="open" data-card="' + cardKey(b, c) + '" data-scope="app">' + catDot(b.columns[c.col].category) + '<span class="mono faint" style="font-size:12px;width:64px">' + cardKey(b, c) + '</span><span class="grow">' + esc(c.t) + '</span><span class="faint" style="font-size:12px">' + esc(b.name) + "</span></div>").join("") + "</div></div></div>";
  }

  /* ---------- Settings ---------- */
  const SET_NAV = {
    personal: [["profile", "user", "Profile"], ["pprefs", "sliders", "Preferences"], ["pnotif", "bell", "Notifications"]],
    workspace: [["general", "building", "General"], ["prefs", "globe", "Preferences"], ["members", "users", "Members & access"], ["boards", "board", "Boards"], ["templates", "grid", "Templates"], ["labels", "tag", "Labels"], ["notif", "bell", "Notifications"], ["security", "shield", "Security"], ["audit", "activity", "Activity log"], ["data", "db", "Data & storage"], ["advanced", "alert", "Advanced"]],
    board: [["bgeneral", "settings", "General & task IDs"], ["access", "lock", "Access"], ["bcolumns", "columns", "Workflow columns"], ["btypes", "tag", "Task types"], ["bws", "layers", "Workstreams"], ["bfields", "hash", "Custom fields"], ["btemplate", "grid", "Template"], ["bauto", "zap", "Automations"], ["barchived", "archive", "Archived tasks"]],
  };
  // Delivery tag per section: what it takes to ship (shown to the reviewer).
  const SET_TAG = {
    general: ["Additive migration", "warn", "Name and URL exist today; logo and description need two new workspace columns."],
    prefs: ["Additive migration", "warn", "New workspace time zone, date format and week start. Dashboards, calendars, due dates and reminders read them."],
    members: ["Redesign only", "ok", "Uses today's members, invitations and roles."],
    boards: ["Redesign only", "ok", "Active and restricted boards exist today. Archiving whole boards is Phase 5."],
    templates: ["Redesign only", "ok", "Workspace templates and the gallery exist today."],
    labels: ["Redesign + small API", "info", "Labels are already workspace-wide; this adds a central place to rename, recolour and delete them."],
    notif: ["Phase 5 (5.7)", "plain", "Workspace reminder defaults need new settings and cron changes."],
    security: ["Phase 6 (6.6)", "plain", "Invitation policy and access controls need new backend rules. Shown read-only until then."],
    audit: ["Redesign + read API", "info", "The audit log already records these events; this adds a searchable admin view."],
    data: ["Redesign + read API", "info", "Counts only this workspace's attachments and tasks. Exports reuse CSV export."],
    advanced: ["Phase 6 (6.6)", "plain", "Ownership transfer and deletion safeguards need new backend flows."],
    profile: ["Redesign only", "ok", "Today's profile form."], pprefs: ["Redesign only", "ok", "Theme exists; a personal time zone override is optional."], pnotif: ["Phase 5 (5.7)", "plain", "Per-person email preferences."],
    bgeneral: ["Redesign only", "ok", "Board name and task ID prefix exist today."], access: ["Redesign only", "ok", "Restricted boards with Viewer, Editor and Manager roles exist today."],
    bcolumns: ["Redesign only", "ok", ""], btypes: ["Redesign only", "ok", ""], bws: ["Redesign only", "ok", ""], bfields: ["Redesign only", "ok", ""], btemplate: ["Redesign only", "ok", ""], bauto: ["Redesign only", "ok", ""], barchived: ["Redesign only", "ok", ""],
  };
  function secBlock(title, desc, body) { return '<div class="set-sec"><div class="sd"><h2>' + title + "</h2><p>" + desc + '</p></div><div class="sf">' + body + "</div></div>"; }
  function inputF(id, label, val, hint, extra) { return '<div class="field"><label for="' + id + '">' + label + '</label><input class="input" id="' + id + '" value="' + esc(val) + '" data-input="dirty"' + (extra || "") + ">" + (hint ? '<span class="hint">' + hint + "</span>" : "") + "</div>"; }
  function toggle(id, label, desc, onv) { return '<div class="toggle-row"><div><b>' + label + '</b><span class="d">' + desc + '</span></div><label class="switch"><input type="checkbox" id="' + id + '" data-change="dirty-c"' + (onv ? " checked" : "") + '><span></span><b class="sr">' + label + "</b></label></div>"; }

  function settingsBody(sec) {
    const b = boards[S.app.board];
    switch (sec) {
      case "general":
        return secBlock("Identity", "How your workspace appears to members, in invitations and in the switcher.",
          '<div class="logo-drop"><span class="ph">AG</span><div style="display:grid;gap:6px"><div class="t-row"><button class="btn secondary sm" data-act="dirty">' + icon("upload", "sm") + 'Upload logo</button><button class="btn ghost sm">Remove</button></div><span class="hint">Square PNG or SVG, at least 128 px. Shown in the sidebar and emails.</span></div></div>' +
          inputF("ws-name", "Workspace name", D.workspace.name) +
          '<div class="field"><label for="ws-desc">Description</label><textarea class="input" id="ws-desc" data-input="dirty">Facilities, construction and digital projects for the Alderline clinics.</textarea><span class="hint">Shown to people you invite.</span></div>') +
          secBlock("Workspace URL", "Changing the URL breaks old bookmarks. Members are redirected for 30 days.",
          '<div class="field"><label for="ws-url">URL</label><div class="t-row" style="gap:0"><span class="input" style="width:auto;display:flex;align-items:center;border-radius:var(--r-m) 0 0 var(--r-m);background:var(--sunken);color:var(--ink-3);border-right:0;white-space:nowrap">kelbara.com/w/</span><input class="input" id="ws-url" value="alderline" style="border-radius:0 var(--r-m) var(--r-m) 0" data-input="dirty"></div></div>');
      case "prefs": {
        const fmts = [["D MMM", "9 Dec"], ["MMM D", "Dec 9"], ["DD/MM/YYYY", "09/12/2026"], ["MM/DD/YYYY", "12/09/2026"], ["YYYY-MM-DD", "2026-12-09"]];
        const cur = S.draft ? S.draft.dateFmt : S.prefs.dateFmt;
        const ws = S.draft ? S.draft.weekStart : S.prefs.weekStart;
        return secBlock("Time zone", "Due dates, reminders and “today” on dashboards and calendars use this time zone.",
          '<div class="field"><label for="ws-tz">Workspace time zone</label><select class="select" id="ws-tz" data-change="pref" data-k="tz">' + ["Europe/London (GMT)", "America/New_York (EST)", "America/Los_Angeles (PST)", "Asia/Dhaka (GMT+6)", "Australia/Sydney (AEDT)"].map((z) => "<option" + ((S.draft ? S.draft.tz : S.prefs.tz) === z ? " selected" : "") + ">" + z + "</option>").join("") + '</select><span class="hint">Members can override this for themselves in Personal preferences.</span></div>') +
          secBlock("Date format", "Used everywhere dates appear: cards, lists, dashboards, exports and emails.",
          '<div class="radio-cards" role="radiogroup" aria-label="Date format">' + fmts.map(([v, ex]) => '<label><input type="radio" name="fmt" value="' + v + '" data-change="pref" data-k="dateFmt"' + (cur === v ? " checked" : "") + "><b>" + ex + '</b><span class="mono">' + v + "</span></label>").join("") + "</div>" +
          '<div class="preview-line">' + icon("eye", "sm") + "Preview: <b>Due " + (function () { const o = S.prefs.dateFmt; S.prefs.dateFmt = cur; const r = fmtDate(dayFromOffset(6)); S.prefs.dateFmt = o; return r; })() + "</b> on a task card</div>") +
          secBlock("Start of week", "Calendars and “this week” counts start on this day.",
          '<div class="seg" role="radiogroup">' + ["Mon", "Sun"].map((d) => '<button role="radio" aria-pressed="' + (ws === d) + '" data-act="pref-btn" data-k="weekStart" data-v="' + d + '">' + (d === "Mon" ? "Monday" : "Sunday") + "</button>").join("") + "</div>");
      }
      case "members":
        return '<div class="t-row" style="margin-bottom:16px;flex-wrap:wrap"><label class="search-in" style="display:flex;align-items:center;gap:6px;height:34px;padding:0 10px;border:1px solid var(--line-strong);border-radius:var(--r-m);flex:1;min-width:180px">' + icon("search", "sm") + '<input style="border:0;outline:0;background:transparent;width:100%" placeholder="Search members" aria-label="Search members"></label><button class="btn primary" data-act="dlg" data-k="invite">' + icon("mail", "sm") + "Invite people</button></div>" +
          '<div class="card-s" style="overflow-x:auto"><table class="mini-tbl"><thead><tr><th>Name</th><th>Role</th><th>Boards</th><th>Status</th><th></th></tr></thead><tbody>' +
          Object.entries(D.people).map(([k, p], i) => "<tr><td><span class=\"t-row\">" + av(k, "lg") + '<span><b style="font-weight:600">' + esc(p.name) + (p.you ? ' <span class="tag plain">You</span>' : "") + '</b><br><span class="faint" style="font-size:12px">' + esc(p.role) + "</span></span></span></td><td><select class=\"select\" style=\"height:30px;width:auto\" aria-label=\"Role\"><option>" + (i < 2 ? "Admin" : "Member") + "</option><option>" + (i < 2 ? "Member" : "Admin") + "</option></select></td><td class=\"num\">" + (3 - (i % 2)) + "</td><td>" + (i === 7 ? '<span class="tag warn">Invited</span>' : '<span class="tag ok">Active</span>') + '</td><td><button class="btn ghost icon sm" aria-label="More">' + icon("more") + "</button></td></tr>").join("") +
          "</tbody></table></div>";
      case "boards":
        return '<div class="seg" style="margin-bottom:14px"><button aria-pressed="true">Active · 3</button><button aria-pressed="false">Restricted · 1</button><button aria-pressed="false">Archived · 0</button></div><div class="card-s">' + Object.values(boards).map((x) => '<div class="row-item"><span class="board-key" style="background:' + x.color + '">' + x.key + '</span><span class="grow"><b style="font-weight:600">' + esc(x.name) + '</b> <span class="faint" style="font-size:12.5px">· ' + x.template + "</span></span>" + (x.visibility === "Restricted" ? '<span class="tag plain">' + icon("lock", "sm") + "Restricted</span>" : '<span class="tag plain">Everyone</span>') + '<span class="faint num" style="font-size:12.5px">' + x.cards.length + ' tasks</span><button class="btn ghost icon sm" aria-label="Board options">' + icon("more") + "</button></div>").join("") + "</div>";
      case "templates":
        return '<p class="muted" style="margin-bottom:12px">Workspace templates are saved from your own boards and appear next to the built-in templates when anyone creates a board.</p><div class="card-s">' +
          [["Clinic fit-out (standard)", "Saved from Riverside Clinic Fit-out", "5 columns · 9 types · 3 fields"], ["Release checklist", "Saved from Patient Portal 2.0", "6 columns · 8 types · 5 fields"]].map(([n, s, m]) => '<div class="row-item">' + icon("grid") + '<span class="grow"><b style="font-weight:600">' + n + '</b><br><span class="faint" style="font-size:12.5px">' + s + " · " + m + '</span></span><button class="btn ghost sm">Preview</button><button class="btn ghost icon sm" aria-label="Delete template">' + icon("x", "sm") + "</button></div>").join("") + "</div>";
      case "labels":
        return '<div class="t-row" style="margin-bottom:12px"><p class="muted" style="flex:1">Labels are shared by every board in the workspace.</p><button class="btn secondary sm">' + icon("plus", "sm") + "New label</button></div><div class=\"card-s\">" + Object.entries(LABEL_COLORS).map(([l, c], i) => '<div class="row-item"><span class="lbl-chip" style="--lc:' + c + '">' + l + '</span><span class="grow"></span><span class="faint num" style="font-size:12.5px">' + (5 - i) + ' tasks</span><button class="btn ghost sm" data-act="dirty">Edit</button></div>').join("") + "</div>";
      case "notif":
        return secBlock("Reminders", "Defaults for everyone in the workspace. People can turn their own off.", toggle("n1", "Due soon", "Email the owner the day before a task is due.", true) + toggle("n2", "Overdue", "Email the owner each morning while a task is overdue.", true) + toggle("n3", "Sign-off requests", "Notify the approver when a task needs sign-off.", true)) +
          secBlock("Reminder time", "Sent at this local time in the workspace time zone.", '<select class="select" style="max-width:200px" data-change="dirty"><option>08:00</option><option>09:00</option><option>17:00</option></select>');
      case "security":
        return secBlock("Invitations", "Who can invite new people to this workspace.", '<div class="radio-cards" style="grid-template-columns:1fr 1fr"><label><input type="radio" name="inv" checked disabled><b>Admins only</b><span>Current behaviour</span></label><label><input type="radio" name="inv" disabled><b>Admins and members</b><span>Phase 6</span></label></div>') +
          secBlock("Board access", "Restricted boards are visible only to the people added to them.", '<div class="preview-line">' + icon("lock", "sm") + "1 restricted board · roles: Viewer, Editor, Manager</div>") +
          secBlock("Attachments", "Files are only available to people who can see the task.", '<div class="preview-line">' + icon("shield", "sm") + "Signed, expiring links for every download</div>");
      case "audit":
        return '<div class="t-row" style="margin-bottom:14px;flex-wrap:wrap"><input class="input" style="flex:1;min-width:180px" placeholder="Search by person, task or action" aria-label="Search activity"><select class="select" style="width:auto"><option>All actions</option><option>Moved</option><option>Deleted</option><option>Access changed</option></select><button class="btn secondary">' + icon("download", "sm") + "Export</button></div><div class=\"card-s\">" +
          [["SW", "moved CON-22 to In Progress", "Riverside Clinic Fit-out", "Today 09:42"], ["AO", "changed access on Patient Portal 2.0", "Added Yuki Tanaka as Editor", "Today 08:15"], ["JE", "invited omar.h@alderline.example", "Member", "Yesterday 16:03"], ["TB", "deleted DEV-96", "Duplicate of DEV-94", "Yesterday 11:20"], ["AO", "approved OPS-6", "Budget for furniture and fit-out", "30 Nov 14:51"]].map(([w, a, d, t]) => '<div class="row-item" style="align-items:flex-start">' + av(w) + '<span class="grow" style="white-space:normal"><b style="font-weight:600">' + esc(person(w).name) + "</b> " + esc(a) + '<br><span class="faint" style="font-size:12.5px">' + esc(d) + '</span></span><span class="faint num" style="font-size:12.5px">' + t + "</span></div>").join("") + "</div>";
      case "data":
        return secBlock("Usage", "Only this workspace's data is counted.", '<div class="meter"><div class="t-row" style="justify-content:space-between;font-size:13.5px"><b>Attachments</b><span class="num muted">412 files · 1.8 GB</span></div><div class="bar"><i style="width:36%"></i></div></div><div class="meter"><div class="t-row" style="justify-content:space-between;font-size:13.5px"><b>Tasks</b><span class="num muted">1,204 tasks · 3 boards</span></div></div><span class="hint">No limits apply. This shows what you use, nothing more.</span>') +
          secBlock("Export", "Download a CSV of any board's tasks, including custom fields.", Object.values(boards).map((x) => '<div class="t-row"><span class="board-key" style="background:' + x.color + '">' + x.key + '</span><span style="flex:1">' + esc(x.name) + '</span><button class="btn secondary sm" data-act="toast" data-msg="Exported ' + x.key + '.csv">' + icon("download", "sm") + "CSV</button></div>").join(""));
      case "advanced":
        return '<div class="danger-zone"><div><div><b>Transfer ownership</b><p class="muted" style="font-size:13px">Make another admin the owner of this workspace.</p></div><button class="btn secondary sm" disabled>Phase 6</button></div><div><div><b>Delete workspace</b><p class="muted" style="font-size:13px">Permanently deletes every board, task and file. This cannot be undone.</p></div><button class="btn danger sm" data-act="dlg" data-k="delete">Delete workspace</button></div></div>';
      case "profile":
        return secBlock("Your profile", "Shown on tasks, comments and mentions.", '<div class="logo-drop">' + av("JE", "xl") + '<button class="btn secondary sm">Change photo</button></div>' + inputF("p-name", "Full name", "Jordan Ellis") + inputF("p-email", "Email", "jordan@alderline.example", "Used to sign in.", " type=\"email\""));
      case "pprefs":
        return secBlock("Appearance", "Applies on this device.", '<div class="seg"><button aria-pressed="' + (S.mode === "light") + '" data-act="mode" data-v="light">' + icon("sun", "sm") + 'Light</button><button aria-pressed="' + (S.mode === "dark") + '" data-act="mode" data-v="dark">' + icon("moon", "sm") + "Dark</button><button aria-pressed=\"false\">System</button></div>") +
          secBlock("Time zone", "Leave on workspace default unless you work elsewhere.", '<select class="select" data-change="dirty"><option>Use workspace time zone (' + esc(S.prefs.tz) + ")</option><option>Asia/Dhaka (GMT+6)</option></select>");
      case "pnotif":
        return secBlock("Email me about", "In-app notifications always appear in your Inbox.", toggle("pn1", "Tasks assigned to me", "", true) + toggle("pn2", "Mentions", "", true) + toggle("pn3", "Daily summary", "One email each morning with what is due.", false));
      case "bgeneral":
        return secBlock("Board", "Name and description shown in the sidebar and board header.", inputF("b-name", "Board name", b.name)) + secBlock("Task IDs", "Every task gets an ID like " + b.key + "-24. The prefix must be unique in the workspace.", inputF("b-prefix", "Prefix", b.key, "2–5 letters or numbers, starting with a letter.", ' class="input mono"'));
      case "access":
        return secBlock("Who can see this board", "Restricted boards are hidden from everyone not listed here.", '<div class="radio-cards" style="grid-template-columns:1fr 1fr"><label><input type="radio" name="vis" data-change="dirty"' + (b.visibility !== "Restricted" ? " checked" : "") + "><b>Everyone in the workspace</b><span>Members can edit</span></label><label><input type=\"radio\" name=\"vis\" data-change=\"dirty\"" + (b.visibility === "Restricted" ? " checked" : "") + "><b>Only people added</b><span>Restricted</span></label></div>") +
          secBlock("People", "Viewers can read and comment. Editors change tasks. Managers also change settings.", '<div class="card-s">' + ["AO", "PN", "TB", "YT"].map((k, i) => '<div class="row-item">' + av(k) + '<span class="grow">' + esc(person(k).name) + '</span><select class="select" style="height:30px;width:auto" data-change="dirty" aria-label="Board role"><option>' + ["Manager", "Manager", "Editor", "Viewer"][i] + "</option><option>Editor</option><option>Viewer</option></select></div>").join("") + "</div>");
      case "bcolumns":
        return '<p class="muted" style="margin-bottom:12px">Columns are your workflow. The category tells dashboards and My Work what each column means.</p><div class="card-s">' + b.columns.map((c) => '<div class="row-item">' + icon("more", "sm") + catDot(c.category) + '<b style="font-weight:600;flex:1">' + esc(c.name) + '</b><span class="tag plain">' + CAT_LABEL[c.category] + "</span>" + (c.signoff ? '<span class="tag review">Sign-off</span>' : "") + "</div>").join("") + "</div>";
      case "btypes":
        return '<div class="card-s">' + Object.entries(b.types).map(([n, c]) => '<div class="row-item"><span class="t-type" style="flex:1"><i style="background:' + c + '"></i>' + esc(n) + "</span></div>").join("") + "</div>";
      case "bws":
        return '<div class="card-s">' + Object.entries(b.workstreams).map(([n, c]) => '<div class="row-item"><span class="ws-chip" style="flex:1;font-size:13.5px"><i style="background:' + c + '"></i>' + esc(n) + "</span></div>").join("") + "</div>";
      case "bfields":
        return '<div class="card-s">' + b.fieldNames.map((n) => '<div class="row-item">' + icon("hash", "sm") + '<span class="grow">' + esc(n) + '</span><span class="tag plain">' + (/Cost|Points|Effort/.test(n) ? "Number" : n === "Environment" ? "Select" : "Text") + "</span></div>").join("") + "</div>";
      case "btemplate":
        return '<div class="callout"><b>Made from ' + esc(b.template) + " v2</b><p>This board is up to date. When a newer version adds task types or fields, you can review and apply them here. Nothing changes until you apply it.</p></div>";
      case "bauto":
        return '<div class="card-s"><div class="row-item">' + icon("zap") + '<span class="grow">When a task moves to <b>' + esc(b.columns[b.columns.length - 1].name) + "</b>, notify the owner</span>" + '<label class="switch"><input type="checkbox" checked><span></span><b class="sr">On</b></label></div></div>';
      case "barchived":
        return '<p class="muted">Archived tasks can be restored or deleted permanently.</p><div class="card-s" style="margin-top:12px"><div class="row-item"><span class="mono faint">' + b.key + '-7</span><span class="grow">Duplicate site survey</span><button class="btn ghost sm">Restore</button><button class="btn ghost sm" style="color:var(--danger)">Delete</button></div></div>';
    }
    return "";
  }

  K.R.settings = function () {
    const sc = S.set.scope, sec = S.set.sec;
    const list = SET_NAV[sc];
    const meta = list.find((x) => x[0] === sec) || list[0];
    const tag = SET_TAG[meta[0]] || ["", "plain", ""];
    const scopeLabel = { personal: "Personal", workspace: "Workspace", board: boards[S.app.board].name };
    const desc = {
      personal: "Settings that only affect you.", workspace: "Settings for everyone in " + D.workspace.name + ". Only admins can change them.", board: "Settings for this board. Board managers can change them.",
    }[sc];
    return mobileTop("Settings") +
      '<div class="page" data-sk="settings"><div class="set-wrap"><nav class="set-nav" aria-label="Settings">' +
        ["personal", "workspace", "board"].map((s) => '<div class="scope"><h4>' + (s === "board" ? "Board · " + esc(boards[S.app.board].key) : s.charAt(0).toUpperCase() + s.slice(1)) + "</h4>" + SET_NAV[s].map(([k, ic, l]) => '<button data-act="set-sec" data-scope="' + s + '" data-sec="' + k + '"' + (sc === s && meta[0] === k ? ' aria-current="page"' : "") + ">" + icon(ic, "sm") + l + "</button>").join("") + "</div>").join("") +
      '</nav><main class="set-main"><div class="set-head"><span class="faint" style="font-size:12.5px">' + esc(scopeLabel[sc]) + " settings</span><h1>" + esc(meta[2]) + '<span class="tag ' + tag[1] + ' status-tag" title="Delivery">' + tag[0] + "</span></h1><p>" + desc + (tag[2] ? ' <span class="faint">' + esc(tag[2]) + "</span>" : "") + "</p></div>" +
      settingsBody(meta[0]) + "</main></div></div>" +
      (S.set.dirty ? '<div class="savebar" role="region" aria-label="Unsaved changes">' + icon("alert", "sm") + '<span style="flex:1">You have unsaved changes</span><button class="btn ghost sm" data-act="discard">Discard</button><button class="btn primary sm" data-act="save">Save changes</button></div>' : "");
  };

  /* ---------- Template picker (onboarding, new board, website) ---------- */
  K.R.templatePicker = function (scope) {
    const cur = scope === "site" ? D.templates[S.site.tpl].key : S.onb.tpl;
    return '<div class="onb-tpls" role="radiogroup" aria-label="Templates">' + D.templates.map((t) => '<button role="radio" aria-pressed="' + (cur === t.key) + '" data-act="pick-tpl" data-k="' + t.key + '"><div class="mini-cols">' + (t.columns.length ? t.columns.map((c, i) => '<i style="height:' + (40 + ((i * 23) % 50)) + '%;' + (c.category === "COMPLETED" ? "background:color-mix(in srgb,var(--cat-done) 22%,var(--sunken))" : "") + '"></i>').join("") : '<i style="border-style:dashed;background:transparent"></i>') + '</div><b style="font-size:14.5px">' + esc(t.label) + '</b><span class="faint" style="font-size:12.5px;line-height:1.45">' + esc(t.useCase) + '</span><span class="mono faint" style="font-size:11.5px">' + (t.columns.length ? t.columns.length + " columns · " + t.types.length + " types · " + t.prefix : "Nothing preset") + "</span></button>").join("") + "</div>";
  };

  /* ---------- Auth ---------- */
  function authArt() {
    const b = boards.CON;
    return '<aside class="auth-art"><div style="display:grid;gap:14px;position:relative"><span class="eyebrow" style="color:var(--accent)">Adaptive work management</span><h2>Work, shaped to fit.</h2><p>One workspace for construction schedules, software releases and everyday projects, each on a board built for the job.</p></div>' +
      '<div class="stagecard" aria-hidden="true">' + cardHTML(b, b.cards[4], "art") + cardHTML(b, b.cards[8], "art") + "</div>" +
      '<div class="points">' + ["Templates for construction, software and project work", "Owners, sign-off and a full activity history", "Board, List, Calendar and Timeline views of the same work"].map((t) => "<div>" + icon("tick") + t + "</div>").join("") + "</div>" +
      '<svg class="cta-mark" viewBox="0 0 32 32" aria-hidden="true">' + K.logoMark(S.logo, { c1: "currentColor", c2: "currentColor" }).replace(/^<svg[^>]*>|<\/svg>$/g, "") + "</svg></aside>";
  }
  K.R.auth = function () {
    const a = S.auth;
    if (a.startsWith("onb")) return onboarding();
    const login = a === "login";
    const form = login
      ? '<h1>Welcome back</h1><p class="muted">Log in to your Kelbara workspace.</p>' +
        '<button class="btn google">' + icon("google") + 'Continue with Google</button><div class="alt">or with email</div>' +
        '<div class="field"><label for="a-email">Work email</label><input class="input" id="a-email" type="email" value="jordan@alderline.example" autocomplete="email"></div>' +
        '<div class="field"><div class="t-row" style="justify-content:space-between"><label for="a-pw" style="font-size:13px;font-weight:600">Password</label><a href="#" data-act="toast" data-msg="Reset link sent if the account exists" style="font-size:13px">Forgot password?</a></div><input class="input" id="a-pw" type="password" value="password123" autocomplete="current-password"></div>' +
        '<button class="btn primary lg" data-act="login">Log in</button><p class="muted" style="font-size:13.5px;text-align:center">New to Kelbara? <a href="#" data-act="auth" data-v="signup">Create an account</a></p>'
      : '<h1>Create your account</h1><p class="muted">Free to use. No credit card required.</p>' +
        '<button class="btn google">' + icon("google") + 'Sign up with Google</button><div class="alt">or with email</div>' +
        '<div class="field"><label for="s-name">Full name</label><input class="input" id="s-name" value="Jordan Ellis" autocomplete="name"></div>' +
        '<div class="field"><label for="s-email">Work email</label><input class="input" id="s-email" type="email" value="jordan@alderline.example" autocomplete="email"></div>' +
        '<div class="field"><label for="s-pw">Password</label><input class="input" id="s-pw" type="password" value="a-long-passphrase" autocomplete="new-password"><div class="steps" aria-hidden="true"><i class="on"></i><i class="on"></i><i class="on"></i><i></i></div><span class="hint">Strong. At least 8 characters.</span></div>' +
        '<button class="btn primary lg" data-act="auth" data-v="onb1">Create account</button><p class="hint" style="text-align:center">By creating an account you agree to the Terms and Privacy Policy.</p><p class="muted" style="font-size:13.5px;text-align:center">Already have an account? <a href="#" data-act="auth" data-v="login">Log in</a></p>';
    return '<div class="auth"><div class="auth-form"><a href="#" data-act="go-site" aria-label="Kelbara home">' + logo() + '</a><div class="inner">' + form + '</div><p class="faint" style="font-size:12.5px">© 2026 Kelbara · Privacy · Terms</p></div>' + authArt() + "</div>";
  };

  function onboarding() {
    const st = Number(S.auth.slice(3));
    const slug = S.onb.ws.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/(^-|-$)/g, "");
    const t = D.templates.find((x) => x.key === S.onb.tpl);
    let body;
    if (st === 1) {
      body = '<div><span class="faint" style="font-size:13px">Step 1 of 3</span><h1 class="display" style="font-size:30px;margin-top:4px">Name your workspace</h1><p class="muted" style="margin-top:6px">Usually your company or team. You can change it later.</p></div>' +
        '<div class="card-s" style="padding:22px;display:grid;gap:16px;max-width:520px"><div class="field"><label for="o-ws">Workspace name</label><input class="input" id="o-ws" value="' + esc(S.onb.ws) + '" data-input="onb-ws"></div><div class="preview-line">' + icon("globe", "sm") + 'kelbara.com/w/<b id="slug">' + esc(slug) + "</b></div></div>" +
        '<div class="t-row"><button class="btn primary lg" data-act="auth" data-v="onb2">Continue' + icon("arrow", "sm") + "</button></div>";
    } else if (st === 2) {
      body = '<div><span class="faint" style="font-size:13px">Step 2 of 3</span><h1 class="display" style="font-size:30px;margin-top:4px">Create your first board</h1><p class="muted" style="margin-top:6px">Pick the closest fit. Columns, task types and fields stay editable.</p></div>' + K.R.templatePicker("onb") +
        (t.columns.length ? '<div class="card-s" style="padding:18px;display:grid;gap:12px"><b style="font-size:13px">' + esc(t.label) + ' workflow</b><div class="flow">' + t.columns.map((c, i) => (i ? '<span class="arrow">' + icon("right", "sm") + "</span>" : "") + '<span class="step">' + catDot(c.category) + esc(c.name) + (c.signoff ? ' <span class="tag review">Sign-off</span>' : "") + "</span>").join("") + '</div><p class="faint" style="font-size:13px">' + t.types.length + " task types · " + t.workstreams.length + " workstreams · fields: " + t.fields.join(", ") + "</p></div>" : '<div class="card-s" style="padding:18px"><p class="muted">A blank board. You will be offered a few column sets to start from.</p></div>') +
        '<div class="t-row"><button class="btn ghost lg" data-act="auth" data-v="onb1">Back</button><button class="btn primary lg" data-act="auth" data-v="onb3">Continue' + icon("arrow", "sm") + "</button></div>";
    } else {
      body = '<div><span class="faint" style="font-size:13px">Step 3 of 3</span><h1 class="display" style="font-size:30px;margin-top:4px">Invite your team</h1><p class="muted" style="margin-top:6px">They get an email with a link to join. You can skip this and invite people later.</p></div>' +
        '<div class="card-s" style="padding:22px;display:grid;gap:14px;max-width:560px"><div class="field"><label for="o-inv">Email addresses</label><textarea class="input" id="o-inv" placeholder="amara@company.com, daniel@company.com"></textarea><span class="hint">Separate with commas. Everyone joins as a member.</span></div></div>' +
        '<div class="t-row"><button class="btn ghost lg" data-act="finish-onb">Skip for now</button><button class="btn primary lg" data-act="finish-onb">Send invites and open board</button></div>';
    }
    return '<div class="onb" data-sk="onb"><div class="inner"><div class="t-row" style="justify-content:space-between">' + logo() + '<div class="steps" style="width:160px">' + [1, 2, 3].map((i) => '<i class="' + (i <= st ? "on" : "") + '"></i>').join("") + "</div></div>" + body + "</div></div>";
  }

  /* ---------- Dialogs ---------- */
  K.R.dialog = function () {
    if (S.dlg === "leave") return '<div class="dlg-scrim"><div class="dlg" role="alertdialog" aria-label="Unsaved changes"><h2>Leave without saving?</h2><p class="muted">Your changes to this section will be lost.</p><div class="acts"><button class="btn secondary" data-act="dlg-close">Keep editing</button><button class="btn danger" data-act="leave-confirm">Discard and leave</button></div></div></div>';
    if (S.dlg === "invite") return '<div class="dlg-scrim"><div class="dlg" role="dialog" aria-label="Invite people"><h2>Invite people</h2><div class="field"><label for="inv-e">Email addresses</label><textarea class="input" id="inv-e" placeholder="name@company.com"></textarea></div><div class="field"><label for="inv-r">Role</label><select class="select" id="inv-r"><option>Member</option><option>Admin</option></select></div><div class="acts"><button class="btn secondary" data-act="dlg-close">Cancel</button><button class="btn primary" data-act="dlg-done" data-msg="Invitations sent">Send invitations</button></div></div></div>';
    if (S.dlg === "delete") return '<div class="dlg-scrim"><div class="dlg" role="alertdialog" aria-label="Delete workspace"><h2>Delete ' + esc(D.workspace.name) + '?</h2><p class="muted">This permanently deletes 3 boards, 1,204 tasks and 412 files. Type the workspace name to confirm.</p><input class="input" placeholder="' + esc(D.workspace.name) + '" aria-label="Workspace name" data-input="del-confirm" id="del-confirm"><div class="acts"><button class="btn secondary" data-act="dlg-close">Cancel</button><button class="btn danger" id="del-go" disabled data-act="dlg-done" data-msg="Prototype only: nothing was deleted">Delete workspace</button></div></div></div>';
    return "";
  };

  /* ---------- Actions ---------- */
  on("go-page", (el) => {
    const page = el.getAttribute("data-page");
    if (S.set.dirty && S.app.page === "settings") { S.dlg = "leave"; S.pendingNav = () => { S.app.page = page; }; return; }
    S.app.side = false; S.app.panel = null;
    if (page === "members") { S.app.page = "settings"; S.set.scope = "workspace"; S.set.sec = "members"; return; }
    if (page === "settings") { S.app.page = "settings"; if (S.set.scope === "board") S.set.scope = "workspace"; return; }
    S.app.page = page;
  });
  on("go-board", (el) => {
    const b = el.getAttribute("data-board");
    if (S.set.dirty && S.app.page === "settings") { S.dlg = "leave"; S.pendingNav = () => { S.app.page = "board"; S.app.board = b; }; return; }
    S.app.page = "board"; S.app.board = b; S.app.side = false; S.app.sel = []; S.app.panel = null;
  });
  on("bview", (el) => { S.app.bview = el.getAttribute("data-v"); S.app.sel = []; });
  on("density", (el) => { S.app.density = el.getAttribute("data-v"); });
  on("filt", (el) => { const k = el.getAttribute("data-k"); S.app.filter[k] = !S.app.filter[k]; });
  on("q", (el) => { S.app.q = el.value; clearTimeout(on._qt); on._qt = setTimeout(() => { K.render(); const i = document.querySelector('[data-input="q"]'); if (i) { i.focus(); i.setSelectionRange(i.value.length, i.value.length); } }, 180); });
  on("open", (el) => {
    const key = el.getAttribute("data-card");
    const scope = el.getAttribute("data-scope");
    if (scope === "art") return;
    if (scope === "site") { S.site.peek = key; return; }
    S.app.panel = key; S.app.ptab = "details"; S.app.palette = false;
    if (S.view !== "app") { K.go("app"); }
  });
  on("close-panel", () => { S.app.panel = null; });
  on("ptab", (el) => { S.app.ptab = el.getAttribute("data-k"); });
  on("set-col", (el) => { const f = findCard(el.getAttribute("data-card")); if (f) { f.c.col = Number(el.value); f.c.done = isDone(f.b, f.c); K.toast("Moved to " + f.b.columns[f.c.col].name); } });
  on("set-prio", (el) => { const f = findCard(el.getAttribute("data-card")); if (f) f.c.p = el.value; });
  on("rename", (el) => { const f = findCard(el.getAttribute("data-card")); if (f) f.c.t = el.textContent; });
  on("chk", (el) => { const f = findCard(el.getAttribute("data-card")); if (f && f.c.check) { f.c.check[0] = Math.max(0, Math.min(f.c.check[1], f.c.check[0] + (el.checked ? 1 : -1))); } });
  on("approve", (el) => { const f = findCard(el.getAttribute("data-card")); if (f) { f.c.signoff = false; f.c.col = f.b.columns.length - 1; f.c.done = true; K.toast("Signed off and moved to " + f.b.columns[f.c.col].name); } });
  on("unblock", (el) => { const f = findCard(el.getAttribute("data-card")); if (f) { f.c.blocked = null; K.toast("Block cleared"); } });
  on("sort", (el) => { const k = el.getAttribute("data-key"); const s = S.app.sort; S.app.sort = s && s.key === k ? (s.dir === "asc" ? { key: k, dir: "desc" } : null) : { key: k, dir: "asc" }; });
  on("group", (el) => { S.app.group = el.value; });
  on("sel", (el) => { const k = el.getAttribute("data-card"); const i = S.app.sel.indexOf(k); if (i >= 0) S.app.sel.splice(i, 1); else S.app.sel.push(k); });
  on("sel-all", () => { const b = boards[S.app.board]; const all = visibleCards(b, "app").map((c) => cardKey(b, c)); S.app.sel = S.app.sel.length === all.length ? [] : all; });
  on("sel-clear", () => { S.app.sel = []; });
  on("bulk", (el) => { K.toast(el.getAttribute("data-msg")); S.app.sel = []; });
  on("quick-add", (el) => {
    const b = boards[S.app.board];
    if (!b.columns.length) return;
    const col = Number(el.getAttribute("data-col") || 0);
    const n = Math.max(...b.cards.map((c) => c.n), 0) + 1;
    b.cards.push({ n, t: "New task", type: Object.keys(b.types)[0] === "Task" ? "Task" : (Object.keys(b.types).find((x) => x === "Task") || Object.keys(b.types)[0]), col, p: "MEDIUM", owner: "JE", due: 5, ws: Object.keys(b.workstreams)[0] });
    S.app.panel = b.key + "-" + n; S.app.ptab = "details";
    if (S.app.bview !== "board" && S.app.bview !== "list") S.app.bview = "board";
  });
  on("mw-toggle", (el) => { const k = el.getAttribute("data-k"); S.app.mw[k] = !S.app.mw[k]; });
  on("side-open", () => { S.app.side = true; });
  on("side-close", () => { S.app.side = false; });
  on("theme", () => { S.mode = S.mode === "dark" ? "light" : "dark"; });
  on("mode", (el) => { S.mode = el.getAttribute("data-v"); });
  on("palette", () => { S.app.palette = true; S.app.pq = ""; setTimeout(() => { const i = document.getElementById("palette-q"); if (i) i.focus(); }, 0); });
  on("palette-close", (el, e) => { if (e.target === el) S.app.palette = false; });
  on("noop", () => {});
  on("pq", (el) => { S.app.pq = el.value; clearTimeout(on._pt); on._pt = setTimeout(() => { K.render(); const i = document.getElementById("palette-q"); if (i) { i.focus(); i.setSelectionRange(i.value.length, i.value.length); } }, 120); });
  on("toast", (el) => { K.toast(el.getAttribute("data-msg")); });
  on("firstrun-off", () => { S.firstRun = null; });
  on("blank-cols", (el) => {
    const sets = [["To Do", "In Progress", "Done"], ["Backlog", "In Progress", "Review", "Done"], ["Requested", "Approved", "In Progress", "Delivered"]];
    const cats = { 3: ["NOT_STARTED", "IN_PROGRESS", "COMPLETED"], 4: ["NOT_STARTED", "IN_PROGRESS", "IN_REVIEW", "COMPLETED"] };
    const s = sets[Number(el.getAttribute("data-i"))];
    const b = boards[S.app.board];
    b.columns = s.map((n, i) => ({ name: n, category: s.length === 3 ? cats[3][i] : (Number(el.getAttribute("data-i")) === 2 ? ["NOT_STARTED", "NOT_STARTED", "IN_PROGRESS", "COMPLETED"] : cats[4])[i] }));
    K.toast("Columns added");
  });

  // Settings
  on("go-settings", (el) => { S.app.page = "settings"; S.set.scope = el.getAttribute("data-scope"); S.set.sec = el.getAttribute("data-sec"); S.app.panel = null; });
  on("set-sec", (el) => {
    const nav = () => { S.set.scope = el.getAttribute("data-scope"); S.set.sec = el.getAttribute("data-sec"); S.draft = null; };
    if (S.set.dirty) { S.dlg = "leave"; S.pendingNav = nav; return; }
    nav();
  });
  on("dirty", (el) => { if (!S.set.dirty) { S.set.dirty = true; K.render(); } });
  on("dirty-c", () => { S.set.dirty = true; });
  on("pref", (el) => { S.draft = S.draft || Object.assign({}, S.prefs); S.draft[el.getAttribute("data-k")] = el.value; S.set.dirty = true; });
  on("pref-btn", (el) => { S.draft = S.draft || Object.assign({}, S.prefs); S.draft[el.getAttribute("data-k")] = el.getAttribute("data-v"); S.set.dirty = true; });
  on("save", () => { if (S.draft) Object.assign(S.prefs, S.draft); S.draft = null; S.set.dirty = false; K.toast("Settings saved. Dates now follow the new format everywhere."); });
  on("discard", () => { S.draft = null; S.set.dirty = false; });
  on("dlg", (el) => { S.dlg = el.getAttribute("data-k"); });
  on("dlg-close", () => { S.dlg = null; });
  on("dlg-done", (el) => { S.dlg = null; K.toast(el.getAttribute("data-msg")); });
  on("leave-confirm", () => { S.dlg = null; S.set.dirty = false; S.draft = null; if (S.pendingNav) S.pendingNav(); S.pendingNav = null; });
  on("del-confirm", (el) => { const go = document.getElementById("del-go"); if (go) go.disabled = el.value !== D.workspace.name; });

  // Auth
  on("auth", (el) => { S.auth = el.getAttribute("data-v"); });
  on("login", () => { K.go("app"); S.app.page = "home"; });
  on("go-site", () => { K.go("site"); });
  on("onb-ws", (el) => { S.onb.ws = el.value; const s = document.getElementById("slug"); if (s) s.textContent = el.value.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/(^-|-$)/g, ""); });
  on("pick-tpl", (el) => {
    const k = el.getAttribute("data-k");
    if (S.view === "site") { S.site.tpl = D.templates.findIndex((t) => t.key === k); return; }
    S.onb.tpl = k;
    if (S.view === "app") {
      const map = { CONSTRUCTION: "CON", IT_DEV: "DEV", GENERAL_PM: "OPS" };
      if (k === "BLANK") { boards.NEW = boards.NEW || { key: "NEW", name: "Untitled board", template: "Blank", color: "#5B6472", visibility: "Workspace", columns: [], types: { Task: "#6B7280" }, workstreams: {}, fieldNames: [], cards: [] }; S.app.board = "NEW"; }
      else S.app.board = map[k];
      S.app.page = "board"; S.app.bview = "board"; S.firstRun = S.app.board;
    }
  });
  on("finish-onb", () => {
    const map = { CONSTRUCTION: "CON", IT_DEV: "DEV", GENERAL_PM: "OPS" };
    if (S.onb.tpl === "BLANK") { boards.NEW = { key: "NEW", name: "Untitled board", template: "Blank", color: "#5B6472", visibility: "Workspace", columns: [], types: { Task: "#6B7280" }, workstreams: {}, fieldNames: [], cards: [] }; S.app.board = "NEW"; }
    else S.app.board = map[S.onb.tpl];
    K.go("app"); S.app.page = "board"; S.app.bview = "board"; S.firstRun = S.app.board;
  });

  /* ---------- Drag and drop ---------- */
  let dragKey = null;
  document.addEventListener("dragstart", (e) => {
    const el = e.target.closest && e.target.closest("[data-drag]");
    if (!el) return;
    dragKey = el.getAttribute("data-drag");
    el.classList.add("dragging");
    try { e.dataTransfer.setData("text/plain", dragKey); e.dataTransfer.effectAllowed = "move"; } catch (err) { /* ignore */ }
  });
  document.addEventListener("dragend", (e) => { const el = e.target.closest && e.target.closest("[data-drag]"); if (el) el.classList.remove("dragging"); document.querySelectorAll(".col.drop").forEach((c) => c.classList.remove("drop")); });
  document.addEventListener("dragover", (e) => {
    const col = e.target.closest && e.target.closest("[data-drop]");
    if (!col || !dragKey) return;
    e.preventDefault();
    document.querySelectorAll(".col.drop").forEach((c) => { if (c !== col) c.classList.remove("drop"); });
    col.classList.add("drop");
  });
  document.addEventListener("drop", (e) => {
    const col = e.target.closest && e.target.closest("[data-drop]");
    if (!col || !dragKey) return;
    e.preventDefault();
    const [bk, i] = col.getAttribute("data-drop").split(":");
    const moved = dragKey;
    const f = findCard(dragKey);
    dragKey = null;
    if (!f || f.b.key !== bk) return;
    const target = Number(i);
    const tcol = f.b.columns[target];
    if (tcol.signoff && f.c.col !== target) {
      // Sign-off columns only accept tasks once approved.
      f.c.signoff = true; f.c.approver = f.c.approver || "AO";
      K.toast("Sign-off requested from " + person(f.c.approver).name);
      K.render();
      return;
    }
    f.c.col = target; f.c.done = tcol.category === "COMPLETED";
    K.toast("Moved " + moved + " to " + tcol.name);
    K.render();
  });
  document.addEventListener("keydown", (e) => {
    if (e.key === "Enter" && e.target.matches && e.target.matches('[role="button"][data-act]')) { e.preventDefault(); e.target.click(); }
  });

  K.V = { cardHTML, boardView, listView, calendarView, timelineView, dashboardView, myWorkView, stats, LABEL_COLORS, catDot };
})();
