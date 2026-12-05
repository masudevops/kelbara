/* Kelbara Phase 4 prototype: shared state, helpers and render loop. */
(function () {
  "use strict";
  const D = window.KB_DATA;

  const store = {
    get(k, d) { try { const v = localStorage.getItem("kbp:" + k); return v == null ? d : JSON.parse(v); } catch (e) { return d; } },
    set(k, v) { try { localStorage.setItem("kbp:" + k, JSON.stringify(v)); } catch (e) { /* storage unavailable */ } },
  };

  function initialMode() {
    const t = document.documentElement.getAttribute("data-theme");
    if (t === "dark" || t === "light") return t;
    return window.matchMedia && window.matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light";
  }

  // Mutable copy so drag-and-drop and edits work without touching the source.
  const boards = JSON.parse(JSON.stringify(D.boards));

  const S = {
    view: "proposal",
    dir: store.get("dir", "a"),
    mode: initialMode(),
    device: "desktop",
    site: { industry: "CON", sview: "board", menu: null, mobileMenu: false, tpl: 0 },
    auth: "login",
    onb: { step: 1, ws: "Alderline Group", tpl: "CONSTRUCTION", invites: "" },
    app: {
      page: "home", board: "CON", bview: "board", density: "comfortable", panel: null, ptab: "details",
      side: false, notif: false, sort: null, group: "status", sel: [], filter: { mine: false, blocked: false }, q: "",
      palette: false, pq: "", mw: { signoff: true, overdue: true, today: true, blocked: true, upcoming: true, later: false, completed: false },
    },
    set: { scope: "workspace", sec: "general", dirty: false },
    prefs: { dateFmt: "D MMM", weekStart: "Mon", tz: "Europe/London (GMT)" },
    draft: null,
    firstRun: null,
    dlg: null,
    toast: null,
    logo: store.get("logo", "keystone"),
  };

  /* ---------- Icons (24px grid, stroke) ---------- */
  const P = {
    home: '<path d="M3 10.5 12 3l9 7.5V20a1 1 0 0 1-1 1h-5v-6H9v6H4a1 1 0 0 1-1-1z"/>',
    mywork: '<circle cx="12" cy="12" r="9"/><path d="m8.5 12 2.5 2.5 4.5-5"/>',
    bell: '<path d="M6 8a6 6 0 0 1 12 0c0 7 3 9 3 9H3s3-2 3-9"/><path d="M10.3 21a1.94 1.94 0 0 0 3.4 0"/>',
    search: '<circle cx="11" cy="11" r="7"/><path d="m20 20-3.5-3.5"/>',
    plus: '<path d="M12 5v14M5 12h14"/>',
    board: '<rect x="3" y="3" width="18" height="18" rx="2"/><path d="M8 7v7M12 7v4M16 7v9"/>',
    list: '<path d="M8 6h13M8 12h13M8 18h13M3.5 6h.01M3.5 12h.01M3.5 18h.01"/>',
    backlog: '<rect x="3" y="4" width="18" height="4" rx="1"/><rect x="3" y="10" width="18" height="4" rx="1"/><rect x="3" y="16" width="18" height="4" rx="1"/>',
    calendar: '<rect x="3" y="4" width="18" height="17" rx="2"/><path d="M16 2v4M8 2v4M3 10h18"/>',
    timeline: '<path d="M3 3v18h18"/><path d="M7 8h7M10 12h8M7 16h5"/>',
    dashboard: '<rect x="3" y="3" width="8" height="9" rx="1"/><rect x="13" y="3" width="8" height="5" rx="1"/><rect x="13" y="10" width="8" height="11" rx="1"/><rect x="3" y="14" width="8" height="7" rx="1"/>',
    settings: '<path d="M4 6h9M17 6h3M4 12h3M11 12h9M4 18h11M19 18h1"/><circle cx="15" cy="6" r="2"/><circle cx="9" cy="12" r="2"/><circle cx="17" cy="18" r="2"/>',
    users: '<circle cx="9" cy="8" r="4"/><path d="M2 21a7 7 0 0 1 14 0"/><path d="M16 4a4 4 0 0 1 0 8M22 21a7 7 0 0 0-4-6.3"/>',
    user: '<circle cx="12" cy="8" r="4"/><path d="M4 21a8 8 0 0 1 16 0"/>',
    down: '<path d="m6 9 6 6 6-6"/>',
    right: '<path d="m9 6 6 6-6 6"/>',
    left: '<path d="m15 6-6 6 6 6"/>',
    filter: '<path d="M3 5h18l-7 8.5V20l-4-2v-4.5z"/>',
    more: '<circle cx="5" cy="12" r="1.2"/><circle cx="12" cy="12" r="1.2"/><circle cx="19" cy="12" r="1.2"/>',
    x: '<path d="M18 6 6 18M6 6l12 12"/>',
    clip: '<path d="m21 11-8.5 8.5a5 5 0 0 1-7-7L14 4a3.5 3.5 0 0 1 5 5l-8.5 8.5a2 2 0 0 1-3-3L15 7"/>',
    msg: '<path d="M21 12a8 8 0 0 1-11.6 7.1L3 21l1.9-6.4A8 8 0 1 1 21 12z"/>',
    check: '<path d="m3 7 2 2 4-4M3 17l2 2 4-4M13 7h8M13 17h8"/>',
    tick: '<path d="m5 12 5 5 9-10"/>',
    sub: '<path d="M6 3v12a3 3 0 0 0 3 3h9"/><path d="m15 15 3 3-3 3"/>',
    lock: '<rect x="4" y="11" width="16" height="10" rx="2"/><path d="M8 11V7a4 4 0 0 1 8 0v4"/>',
    blocked: '<circle cx="12" cy="12" r="9"/><path d="m5.6 5.6 12.8 12.8"/>',
    link: '<path d="M10 14a4 4 0 0 0 5.7 0l3-3a4 4 0 0 0-5.7-5.7l-1 1"/><path d="M14 10a4 4 0 0 0-5.7 0l-3 3a4 4 0 0 0 5.7 5.7l1-1"/>',
    clock: '<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>',
    sun: '<circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4"/>',
    moon: '<path d="M20 14.5A8 8 0 1 1 9.5 4a6.5 6.5 0 0 0 10.5 10.5z"/>',
    menu: '<path d="M4 6h16M4 12h16M4 18h16"/>',
    shield: '<path d="M12 3 4 6v6c0 5 3.5 8 8 9 4.5-1 8-4 8-9V6z"/>',
    layers: '<path d="m12 3 9 5-9 5-9-5z"/><path d="m3 13 9 5 9-5"/>',
    badge: '<path d="M12 3l2.4 1.8 3-.2.9 2.9 2.5 1.7-1 2.8 1 2.8-2.5 1.7-.9 2.9-3-.2L12 21l-2.4-1.8-3 .2-.9-2.9-2.5-1.7 1-2.8-1-2.8 2.5-1.7.9-2.9 3 .2z"/><path d="m9 12 2 2 4-4"/>',
    arrow: '<path d="M5 12h14M13 6l6 6-6 6"/>',
    upload: '<path d="M12 16V4M7 9l5-5 5 5M4 20h16"/>',
    download: '<path d="M12 4v12M7 11l5 5 5-5M4 20h16"/>',
    activity: '<path d="M3 12h4l3-8 4 16 3-8h4"/>',
    db: '<ellipse cx="12" cy="5" rx="8" ry="3"/><path d="M4 5v14c0 1.7 3.6 3 8 3s8-1.3 8-3V5M4 12c0 1.7 3.6 3 8 3s8-1.3 8-3"/>',
    globe: '<circle cx="12" cy="12" r="9"/><path d="M3 12h18M12 3a14 14 0 0 1 0 18M12 3a14 14 0 0 0 0 18"/>',
    tag: '<path d="M3 12V4a1 1 0 0 1 1-1h8l9 9-9 9z"/><circle cx="7.5" cy="7.5" r="1.5"/>',
    grid: '<rect x="3" y="3" width="7" height="7" rx="1"/><rect x="14" y="3" width="7" height="7" rx="1"/><rect x="3" y="14" width="7" height="7" rx="1"/><rect x="14" y="14" width="7" height="7" rx="1"/>',
    alert: '<path d="M12 3 2 20h20z"/><path d="M12 10v4M12 17h.01"/>',
    flag: '<path d="M5 21V4M5 4h11l-2 4 2 4H5"/>',
    copy: '<rect x="8" y="8" width="13" height="13" rx="2"/><path d="M16 8V5a2 2 0 0 0-2-2H5a2 2 0 0 0-2 2v9a2 2 0 0 0 2 2h3"/>',
    eye: '<path d="M2 12s3.6-7 10-7 10 7 10 7-3.6 7-10 7S2 12 2 12z"/><circle cx="12" cy="12" r="3"/>',
    sliders: '<path d="M4 21v-7M4 10V3M12 21v-9M12 8V3M20 21v-5M20 12V3M1 14h6M9 8h6M17 16h6"/>',
    mail: '<rect x="3" y="5" width="18" height="14" rx="2"/><path d="m3 7 9 6 9-6"/>',
    folder: '<path d="M3 6a1 1 0 0 1 1-1h5l2 2h9a1 1 0 0 1 1 1v10a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1z"/>',
    archive: '<rect x="3" y="4" width="18" height="4" rx="1"/><path d="M5 8v11a1 1 0 0 0 1 1h12a1 1 0 0 0 1-1V8M10 12h4"/>',
    zap: '<path d="M13 2 4 14h7l-1 8 9-12h-7z"/>',
    hash: '<path d="M4 9h16M4 15h16M10 3 8 21M16 3l-2 18"/>',
    columns: '<rect x="3" y="4" width="18" height="16" rx="2"/><path d="M9 4v16M15 4v16"/>',
    monitor: '<rect x="2" y="4" width="20" height="13" rx="2"/><path d="M8 21h8M12 17v4"/>',
    tablet: '<rect x="5" y="2" width="14" height="20" rx="2"/><path d="M11 18h2"/>',
    phone: '<rect x="7" y="2" width="10" height="20" rx="2"/><path d="M11 18h2"/>',
    rows: '<path d="M3 6h18M3 12h18M3 18h18"/>',
    rows2: '<path d="M3 5h18M3 9h18M3 13h18M3 17h18M3 21h18"/>',
    sort: '<path d="m7 15 5 5 5-5M7 9l5-5 5 5"/>',
    book: '<path d="M4 19.5A2.5 2.5 0 0 1 6.5 17H20V3H6.5A2.5 2.5 0 0 0 4 5.5z"/><path d="M4 19.5A2.5 2.5 0 0 0 6.5 22H20v-5"/>',
    help: '<circle cx="12" cy="12" r="9"/><path d="M9.5 9a2.5 2.5 0 1 1 3.5 2.3c-.7.3-1 .9-1 1.7M12 17h.01"/>',
    spark: '<path d="M12 3v4M12 17v4M3 12h4M17 12h4M6 6l2.5 2.5M15.5 15.5 18 18M6 18l2.5-2.5M15.5 8.5 18 6"/>',
    building: '<rect x="4" y="3" width="16" height="18" rx="1"/><path d="M9 7h1M14 7h1M9 11h1M14 11h1M9 15h1M14 15h1M10 21v-3h4v3"/>',
    code: '<path d="m8 8-4 4 4 4M16 8l4 4-4 4M14 4l-4 16"/>',
    briefcase: '<rect x="3" y="7" width="18" height="13" rx="2"/><path d="M8 7V5a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2M3 13h18"/>',
    server: '<rect x="3" y="4" width="18" height="7" rx="1"/><rect x="3" y="13" width="18" height="7" rx="1"/><path d="M7 7.5h.01M7 16.5h.01"/>',
    megaphone: '<path d="M3 11v2a1 1 0 0 0 1 1h3l6 4V6L7 10H4a1 1 0 0 0-1 1zM17 8a5 5 0 0 1 0 8"/>',
    store: '<path d="M4 9 5.5 4h13L20 9M4 9v11h16V9M4 9h16M9 20v-6h6v6"/>',
    target: '<circle cx="12" cy="12" r="9"/><circle cx="12" cy="12" r="5"/><circle cx="12" cy="12" r="1"/>',
    google: "",
  };
  function icon(name, cls) {
    if (name === "google") {
      return '<svg class="i ' + (cls || "") + '" viewBox="0 0 24 24" aria-hidden="true" style="stroke:none"><path fill="#4285F4" d="M22.5 12.3c0-.8-.1-1.5-.2-2.3H12v4.3h5.9a5 5 0 0 1-2.2 3.3v2.7h3.6c2-1.9 3.2-4.7 3.2-8z"/><path fill="#34A853" d="M12 23c3 0 5.5-1 7.3-2.7l-3.6-2.7c-1 .7-2.2 1-3.7 1-2.9 0-5.3-1.9-6.2-4.5H2.1v2.8A11 11 0 0 0 12 23z"/><path fill="#FBBC05" d="M5.8 14.1a6.6 6.6 0 0 1 0-4.2V7.1H2.1a11 11 0 0 0 0 9.8z"/><path fill="#EA4335" d="M12 5.4c1.6 0 3 .6 4.2 1.6l3.1-3.1A11 11 0 0 0 2.1 7.1l3.7 2.8C6.7 7.3 9.1 5.4 12 5.4z"/></svg>';
    }
    return '<svg class="i ' + (cls || "") + '" viewBox="0 0 24 24" aria-hidden="true">' + (P[name] || "") + "</svg>";
  }

  /* ---------- Logo concepts ---------- */
  // A · Keystone: three wedges (workflow columns) lock into one keystone;
  // the centre stone sits slightly proud, the piece that makes it fit.
  // B · Pivot K: a stem and two cards; the lower card is mid-move.
  // C · Fitted tiles: three modules and one that changes shape to fit.
  function logoMark(concept, opts) {
    opts = opts || {};
    const c1 = opts.c1 || "var(--brand)";
    const c2 = opts.c2 || c1;
    const t = opts.title ? '<title>' + opts.title + "</title>" : "";
    if (concept === "pivot") {
      return '<svg viewBox="0 0 32 32" role="img" aria-label="Kelbara">' + t +
        '<rect x="5" y="4" width="6.5" height="24" rx="2.2" fill="' + c1 + '"/>' +
        '<path d="M14.2 15.2 22.4 4.8c.4-.5 1-.8 1.6-.8h3.1c.9 0 1.4 1 .8 1.7l-9.2 11.6z" fill="' + c1 + '"/>' +
        '<rect x="15.6" y="17.4" width="12.6" height="6.4" rx="2.2" transform="rotate(38 15.6 17.4)" fill="' + c2 + '"/>' +
        "</svg>";
    }
    if (concept === "tiles") {
      return '<svg viewBox="0 0 32 32" role="img" aria-label="Kelbara">' + t +
        '<rect x="4" y="4" width="11" height="11" rx="2.6" fill="' + c1 + '"/>' +
        '<rect x="17" y="4" width="11" height="11" rx="2.6" fill="' + c1 + '"/>' +
        '<rect x="4" y="17" width="11" height="11" rx="2.6" fill="' + c1 + '"/>' +
        '<path d="M17 19.6c0-1.4 1.2-2.6 2.6-2.6H28v0a11 11 0 0 1-11 11v0z" fill="' + c2 + '"/>' +
        "</svg>";
    }
    // keystone (default): an arch whose two halves are locked by a raised
    // keystone. Radial joints; round joins soften the corners.
    const st = (c) => ' fill="' + c + '" stroke="' + c + '" stroke-width="0.6" stroke-linejoin="round"';
    return '<svg viewBox="0 0 32 32" role="img" aria-label="Kelbara">' + t +
      '<path d="M3 28V22A13 13 0 0 1 13.41 9.26L14.84 16.32A5.8 5.8 0 0 0 10.2 22V28Z"' + st(c1) + "/>" +
      '<path d="M13.94 6.9A15.2 15.2 0 0 1 18.06 6.9L16.81 16.26A5.8 5.8 0 0 0 15.19 16.26Z"' + st(c2) + "/>" +
      '<path d="M18.59 9.26A13 13 0 0 1 29 22V28H21.8V22A5.8 5.8 0 0 0 17.16 16.32Z"' + st(c1) + "/>" +
      "</svg>";
  }
  function logo(size) {
    return '<span class="logo">' + logoMark(S.logo, { c2: S.logo === "keystone" ? "var(--accent)" : S.logo === "tiles" ? "var(--accent)" : "var(--brand)" }) +
      '<span class="word"' + (size ? ' style="font-size:' + size + 'px"' : "") + ">kelbara</span></span>";
  }

  /* ---------- Formatting ---------- */
  const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
  const DOW = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
  function dayFromOffset(off) { const d = new Date(D.TODAY); d.setDate(d.getDate() + off); return d; }
  function fmtDate(d) {
    const dd = d.getDate(), mm = d.getMonth() + 1, yy = d.getFullYear();
    const pad = (n) => String(n).padStart(2, "0");
    switch (S.prefs.dateFmt) {
      case "MMM D": return MONTHS[mm - 1] + " " + dd;
      case "DD/MM/YYYY": return pad(dd) + "/" + pad(mm) + "/" + yy;
      case "MM/DD/YYYY": return pad(mm) + "/" + pad(dd) + "/" + yy;
      case "YYYY-MM-DD": return yy + "-" + pad(mm) + "-" + pad(dd);
      default: return dd + " " + MONTHS[mm - 1];
    }
  }
  function due(off, done) {
    if (off == null) return null;
    if (done) return { label: fmtDate(dayFromOffset(off)), cls: "" };
    if (off < 0) return { label: off === -1 ? "Yesterday" : fmtDate(dayFromOffset(off)), cls: "over", over: true };
    if (off === 0) return { label: "Today", cls: "soon" };
    if (off === 1) return { label: "Tomorrow", cls: "soon" };
    return { label: fmtDate(dayFromOffset(off)), cls: "" };
  }
  function esc(s) { return String(s).replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c])); }
  function initials(code) { return code; }
  function av(code, cls) {
    const p = D.people[code];
    if (!p) return "";
    return '<span class="avatar ' + (cls || "") + '" style="background:' + p.color + '" title="' + esc(p.name) + '">' + initials(code) + "</span>";
  }
  function person(code) { return D.people[code] || { name: "Unassigned" }; }
  function cardKey(b, c) { return b.key + "-" + c.n; }
  function findCard(key) {
    const [bk, n] = key.split("-");
    const b = boards[bk];
    if (!b) return null;
    const c = b.cards.find((x) => String(x.n) === n);
    return c ? { b, c } : null;
  }
  function allCards() {
    const out = [];
    Object.values(boards).forEach((b) => b.cards.forEach((c) => out.push({ b, c })));
    return out;
  }
  function isDone(b, c) { return b.columns[c.col].category === "COMPLETED"; }
  function prio(p) { return '<span class="prio ' + p + '" title="' + p.charAt(0) + p.slice(1).toLowerCase() + ' priority"><i></i><i></i><i></i></span>'; }
  function catDot(cat) { return '<span class="catdot ' + cat + '"></span>'; }

  /* ---------- Render loop ---------- */
  const R = {}; // renderers registered by site.js, product.js, proposal.js
  let root, frame;

  function keepScroll(fn) {
    const saved = [];
    root.querySelectorAll("[data-sk]").forEach((el) => saved.push([el.getAttribute("data-sk"), el.scrollTop, el.scrollLeft]));
    const kbTop = root.scrollTop;
    fn();
    saved.forEach(([k, t, l]) => { const el = root.querySelector('[data-sk="' + k + '"]'); if (el) { el.scrollTop = t; el.scrollLeft = l; } });
    root.scrollTop = kbTop;
  }

  function render() {
    root.setAttribute("data-dir", S.dir);
    root.setAttribute("data-mode", S.mode);
    frame.setAttribute("data-device", S.device);
    const fixed = S.view === "app" || S.view === "auth";
    frame.classList.toggle("fixed", fixed);
    document.querySelectorAll("[data-rv]").forEach((b) => {
      const [k, v] = b.getAttribute("data-rv").split(":");
      b.setAttribute("aria-pressed", String((k === "view" && S.view === v) || (k === "dir" && S.dir === v) || (k === "mode" && S.mode === v) || (k === "device" && S.device === v)));
    });
    const ae = document.activeElement;
    const focusId = ae && root.contains(ae) ? (ae.id || (ae.getAttribute("data-input") ? "[data-input=\"" + ae.getAttribute("data-input") + "\"]" + (ae.getAttribute("data-card") ? "[data-card=\"" + ae.getAttribute("data-card") + "\"]" : "") : null)) : null;
    let caret = null;
    try { caret = ae && typeof ae.selectionStart === "number" ? [ae.selectionStart, ae.selectionEnd] : null; } catch (e) { caret = null; }
    keepScroll(() => {
      let html = "";
      if (S.view === "site") html = R.site();
      else if (S.view === "auth") html = R.auth();
      else if (S.view === "app") html = R.app();
      else html = R.proposal();
      if (S.dlg) html += R.dialog();
      if (S.toast) html += '<div class="toast" role="status">' + icon("tick") + esc(S.toast) + "</div>";
      root.innerHTML = html;
    });
    if (focusId) {
      const el = focusId.startsWith("[") ? root.querySelector(focusId) : document.getElementById(focusId);
      if (el && el.tagName !== "SPAN" && el.tagName !== "H2") { el.focus(); if (caret && el.setSelectionRange) { try { el.setSelectionRange(caret[0], caret[1]); } catch (e) { /* not a text input */ } } }
    }
    if (R.after) R.after();
  }

  let toastTimer;
  function toast(msg) {
    S.toast = msg;
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => { S.toast = null; render(); }, 2200);
  }

  const actions = {};
  function on(name, fn) { actions[name] = fn; }

  function go(view, opts) {
    S.view = view;
    Object.assign(S, opts || {});
    try { history.replaceState(null, "", "#" + view); } catch (e) { /* sandboxed */ }
    root.scrollTop = 0;
    if (S.device === "desktop" && (view === "site" || view === "proposal")) window.scrollTo(0, 0);
  }

  function boot() {
    root = document.getElementById("kb");
    frame = document.getElementById("frame");
    const h = (location.hash || "").replace("#", "");
    if (["proposal", "site", "auth", "app"].includes(h)) S.view = h;

    document.addEventListener("click", (e) => {
      const rv = e.target.closest("[data-rv]");
      if (rv) {
        const [k, v] = rv.getAttribute("data-rv").split(":");
        if (k === "view") go(v);
        else { S[k] = v; if (k === "dir") store.set("dir", v); }
        render();
        return;
      }
      const el = e.target.closest("[data-act]");
      if (!el || !root.contains(el)) {
        // Outside-click closes popovers.
        if (S.site.menu || S.app.notif) { S.site.menu = null; S.app.notif = false; render(); }
        return;
      }
      const name = el.getAttribute("data-act");
      if (el.tagName === "A") e.preventDefault();
      const fn = actions[name];
      if (fn) { fn(el, e); render(); }
    });
    document.addEventListener("change", (e) => {
      const el = e.target.closest("[data-change]");
      if (!el) return;
      const fn = actions[el.getAttribute("data-change")];
      if (fn) { fn(el, e); render(); }
    });
    document.addEventListener("input", (e) => {
      const el = e.target.closest("[data-input]");
      if (!el) return;
      const fn = actions[el.getAttribute("data-input")];
      if (fn) fn(el, e);
    });
    document.addEventListener("keydown", (e) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k" && S.view === "app") {
        e.preventDefault(); S.app.palette = !S.app.palette; S.app.pq = ""; render();
        const inp = root.querySelector("#palette-q"); if (inp) inp.focus();
      }
      if (e.key === "Escape") {
        if (S.dlg) S.dlg = null;
        else if (S.app.palette) S.app.palette = false;
        else if (S.app.panel) S.app.panel = null;
        else if (S.site.menu) S.site.menu = null;
        else return;
        render();
      }
    });
    // Hover-open for desktop nav menus.
    document.addEventListener("mouseover", (e) => {
      const nl = e.target.closest("[data-menu]");
      if (nl && S.view === "site" && S.site.menu !== nl.getAttribute("data-menu") && S.device === "desktop") {
        S.site.menu = nl.getAttribute("data-menu"); render();
      } else if (!nl && S.site.menu && !e.target.closest(".nav-dd")) {
        S.site.menu = null; render();
      }
    });
    document.addEventListener("mouseleave", () => {}, true);
    render();
  }

  window.KB = { D, S, boards, store, icon, logo, logoMark, esc, av, person, due, fmtDate, dayFromOffset, DOW, MONTHS, cardKey, findCard, allCards, isDone, prio, catDot, R, on, render, go, toast, boot };
})();
