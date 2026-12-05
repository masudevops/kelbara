/* Kelbara Phase 4 design prototype: synthetic demo data only.
   Every person, company, board and task here is invented. Nothing is
   taken from a real customer workspace. */
(function () {
  "use strict";

  // Fixed "today" so relative dates in the prototype stay stable.
  const TODAY = new Date(2026, 11, 9); // Wed 9 Dec 2026

  const people = {
    JE: { name: "Jordan Ellis", role: "Operations lead", color: "#0E6E6C", you: true },
    AO: { name: "Amara Okafor", role: "Project director", color: "#7C4DBA" },
    PN: { name: "Priya Nair", role: "Engineering manager", color: "#2F6FDB" },
    DR: { name: "Daniel Reyes", role: "Site supervisor", color: "#B5651D" },
    TB: { name: "Tomás Becker", role: "Backend engineer", color: "#4E8A3E" },
    LV: { name: "Lena Varga", role: "Designer", color: "#B23A48" },
    SW: { name: "Sam Whitfield", role: "Electrical contractor", color: "#8A7A2E" },
    YT: { name: "Yuki Tanaka", role: "QA engineer", color: "#2A8C8C" },
    OH: { name: "Omar Haddad", role: "Facilities manager", color: "#5B6472" },
  };

  const C = (name, category, extra) => Object.assign({ name, category }, extra || {});

  const boards = {
    CON: {
      key: "CON",
      name: "Riverside Clinic Fit-out",
      template: "Construction",
      color: "#B5651D",
      visibility: "Workspace",
      columns: [
        C("Backlog", "NOT_STARTED"),
        C("Scheduled", "NOT_STARTED"),
        C("In Progress", "IN_PROGRESS"),
        C("Inspection / Review", "IN_REVIEW"),
        C("Complete", "COMPLETED", { signoff: true }),
      ],
      types: {
        Task: "#6B7280", Milestone: "#8B5CF6", Inspection: "#7C3AED", Permit: "#0E7490",
        Procurement: "#B45309", Submittal: "#2563EB", "Punch List": "#D97706", RFI: "#0891B2",
        "Change Order": "#DC2626",
      },
      workstreams: {
        "Architecture & Design": "#8E4C9E", "General Construction": "#5B6472", Electrical: "#B5651D",
        Plumbing: "#2F6F9F", HVAC: "#2A8C8C", Equipment: "#8A7A2E", "Inspections & Permits": "#B23A48",
      },
      fieldNames: ["Contractor / Vendor", "Estimated Cost", "Actual Cost"],
      cards: [
        { n: 31, t: "Order nurse-call system panels", type: "Procurement", col: 0, p: "MEDIUM", owner: "OH", due: 16, ws: "Equipment", f: { "Contractor / Vendor": "Medline Systems", "Estimated Cost": 18400 } },
        { n: 34, t: "RFI: ceiling height at reception bulkhead", type: "RFI", col: 0, p: "HIGH", owner: "AO", collab: ["LV"], due: 3, ws: "Architecture & Design", comments: 4 },
        { n: 29, t: "Confirm X-ray room lead lining spec", type: "Submittal", col: 1, p: "HIGH", owner: "LV", collab: ["AO"], due: 5, ws: "Architecture & Design", att: 3 },
        { n: 27, t: "Plumbing rough-in, treatment rooms 1–4", type: "Task", col: 1, p: "MEDIUM", owner: "DR", due: 8, ws: "Plumbing", check: [0, 6], f: { "Contractor / Vendor": "Brightwater Plumbing", "Estimated Cost": 9200 } },
        { n: 22, t: "Electrical rough-in, east wing", type: "Task", col: 2, p: "HIGH", owner: "SW", collab: ["DR"], due: 1, ws: "Electrical", check: [5, 8], sub: [2, 3], comments: 6, f: { "Contractor / Vendor": "Whitfield Electric", "Estimated Cost": 14500, "Actual Cost": 9800 } },
        { n: 24, t: "HVAC ductwork, level 1 corridor", type: "Task", col: 2, p: "MEDIUM", owner: "OH", due: 6, ws: "HVAC", blocked: "Waiting on revised duct drawings (CON-34)", deps: ["CON-34"], f: { "Contractor / Vendor": "Northfield Air" } },
        { n: 25, t: "Fire-stopping at service penetrations", type: "Task", col: 2, p: "URGENT", owner: "DR", due: -1, ws: "General Construction", labels: ["Safety"], check: [3, 5] },
        { n: 19, t: "Building permit amendment, layout change", type: "Permit", col: 2, p: "HIGH", owner: "AO", due: 4, ws: "Inspections & Permits", att: 2, f: { "Permit Reference": "BP-2026-0418" } },
        { n: 18, t: "Framing inspection, west wing", type: "Inspection", col: 3, p: "HIGH", owner: "DR", approver: "AO", due: 0, ws: "Inspections & Permits", f: { "Inspection Reference": "INS-7731" }, signoff: true },
        { n: 21, t: "Change order: additional data drops in exam rooms", type: "Change Order", col: 3, p: "MEDIUM", owner: "AO", approver: "JE", due: 2, ws: "Electrical", f: { "Estimated Cost": 3650 }, signoff: true, comments: 3 },
        { n: 15, t: "Demolition of existing partitions", type: "Task", col: 4, p: "MEDIUM", owner: "DR", due: -12, ws: "General Construction", check: [4, 4], done: true },
        { n: 12, t: "Site mobilisation and hoarding", type: "Milestone", col: 4, p: "LOW", owner: "AO", due: -20, ws: "General Construction", done: true },
        { n: 35, t: "Punch list: reception millwork touch-ups", type: "Punch List", col: 0, p: "LOW", owner: "DR", due: 21, ws: "General Construction", labels: ["Weather delay"] },
      ],
    },
    DEV: {
      key: "DEV",
      name: "Patient Portal 2.0",
      template: "Software Development",
      color: "#2F6FDB",
      visibility: "Restricted",
      columns: [
        C("Backlog", "NOT_STARTED"), C("To Do", "NOT_STARTED"), C("In Progress", "IN_PROGRESS"),
        C("Code Review", "IN_REVIEW"), C("QA / Testing", "IN_REVIEW"), C("Done", "COMPLETED"),
      ],
      types: {
        Epic: "#8B5CF6", Story: "#16A34A", Feature: "#3B82F6", Bug: "#EF4444", Task: "#6B7280",
        Improvement: "#0891B2", "Technical Debt": "#B45309", Incident: "#DC2626",
      },
      workstreams: { Frontend: "#2F6F9F", Backend: "#4E8A3E", "Infrastructure / DevOps": "#5B6472", Security: "#B23A48", QA: "#8E4C9E" },
      fieldNames: ["Story Points", "Release Version", "Environment"],
      cards: [
        { n: 88, t: "Appointment reminders by SMS", type: "Epic", col: 0, p: "MEDIUM", owner: "PN", due: 30, ws: "Backend", sub: [1, 5], f: { "Release Version": "2.1" } },
        { n: 102, t: "Dark mode for patient dashboard", type: "Feature", col: 1, p: "LOW", owner: "LV", due: 14, ws: "Frontend", f: { "Story Points": 5, "Release Version": "2.0" } },
        { n: 97, t: "Rate-limit the password reset endpoint", type: "Story", col: 1, p: "HIGH", owner: "TB", due: 6, ws: "Security", f: { "Story Points": 3, "Release Version": "2.0" } },
        { n: 94, t: "Booking flow: pick clinic, then time slot", type: "Story", col: 2, p: "HIGH", owner: "LV", collab: ["TB"], due: 2, ws: "Frontend", check: [3, 5], comments: 8, f: { "Story Points": 8, "Release Version": "2.0" } },
        { n: 99, t: "Migrate session store to managed Redis", type: "Technical Debt", col: 2, p: "MEDIUM", owner: "TB", due: 9, ws: "Infrastructure / DevOps", blocked: "Waiting on staging credentials", f: { "Story Points": 5 } },
        { n: 101, t: "Safari: session drops after 10 minutes", type: "Bug", col: 3, p: "URGENT", owner: "TB", collab: ["YT"], due: -1, ws: "Backend", labels: ["Customer-reported", "Regression"], f: { Environment: "Production", "Story Points": 2 }, comments: 5 },
        { n: 95, t: "Accessible date picker for booking", type: "Improvement", col: 3, p: "MEDIUM", owner: "LV", due: 3, ws: "Frontend", f: { "Story Points": 3 } },
        { n: 92, t: "Regression suite for booking API", type: "Task", col: 4, p: "HIGH", owner: "YT", due: 1, ws: "QA", check: [7, 9] },
        { n: 90, t: "Lab results page loads in under 1s", type: "Story", col: 4, p: "MEDIUM", owner: "PN", collab: ["YT"], due: 4, ws: "Backend", f: { "Story Points": 5 } },
        { n: 86, t: "Payment receipt emails", type: "Feature", col: 5, p: "MEDIUM", owner: "TB", due: -6, ws: "Backend", done: true },
        { n: 84, t: "Incident: login outage 2 Dec", type: "Incident", col: 5, p: "URGENT", owner: "PN", due: -7, ws: "Infrastructure / DevOps", done: true, f: { Environment: "Production" } },
      ],
    },
    OPS: {
      key: "OPS",
      name: "Head Office Move",
      template: "General Project Management",
      color: "#7C4DBA",
      visibility: "Workspace",
      columns: [C("To Do", "NOT_STARTED"), C("In Progress", "IN_PROGRESS"), C("Review", "IN_REVIEW"), C("Done", "COMPLETED")],
      types: { Task: "#6B7280", Milestone: "#8B5CF6", Meeting: "#0891B2", Decision: "#B45309", Issue: "#EF4444", Approval: "#7C3AED", Deliverable: "#16A34A" },
      workstreams: { Planning: "#2F6F9F", Execution: "#4E8A3E", Operations: "#5B6472" },
      fieldNames: ["Stakeholder", "Estimated Effort"],
      cards: [
        { n: 14, t: "Choose removals company", type: "Decision", col: 0, p: "HIGH", owner: "JE", due: 4, ws: "Planning", f: { Stakeholder: "Finance" } },
        { n: 17, t: "Seating plan for level 3", type: "Deliverable", col: 0, p: "MEDIUM", owner: "LV", collab: ["JE"], due: 10, ws: "Planning", f: { "Estimated Effort": 6 } },
        { n: 11, t: "Network cut-over plan", type: "Task", col: 1, p: "HIGH", owner: "PN", due: 3, ws: "Operations", check: [2, 6], blocked: "Landlord hasn't confirmed riser access" },
        { n: 12, t: "Staff briefing: move weekend", type: "Meeting", col: 1, p: "MEDIUM", owner: "JE", due: 0, ws: "Execution" },
        { n: 9, t: "Signed lease addendum", type: "Approval", col: 2, p: "URGENT", owner: "AO", approver: "JE", due: 1, ws: "Planning", signoff: true, att: 1 },
        { n: 6, t: "Budget for furniture and fit-out", type: "Approval", col: 3, p: "HIGH", owner: "JE", due: -9, ws: "Planning", done: true },
        { n: 5, t: "Kick-off with department heads", type: "Meeting", col: 3, p: "LOW", owner: "JE", due: -15, ws: "Planning", done: true },
      ],
    },
  };

  const activity = [
    { who: "SW", what: "moved", card: "CON-22", detail: "to In Progress", ago: "12 min" },
    { who: "AO", what: "requested sign-off on", card: "CON-21", detail: "from you", ago: "40 min" },
    { who: "TB", what: "flagged", card: "DEV-99", detail: "as blocked", ago: "1 h" },
    { who: "YT", what: "commented on", card: "DEV-101", detail: "“Reproduced on Safari 18.2”", ago: "2 h" },
    { who: "PN", what: "flagged", card: "OPS-11", detail: "as blocked", ago: "3 h" },
    { who: "LV", what: "attached 3 files to", card: "CON-29", detail: "", ago: "Yesterday" },
  ];

  const notifications = [
    { type: "Sign-off requested", who: "AO", card: "CON-21", text: "Change order: additional data drops", ago: "40 min", unread: true },
    { type: "Mentioned you", who: "PN", card: "OPS-11", text: "@Jordan can you chase the landlord?", ago: "3 h", unread: true },
    { type: "Due tomorrow", who: null, card: "OPS-9", text: "Signed lease addendum", ago: "8 h", unread: false },
    { type: "Assigned to you", who: "AO", card: "OPS-14", text: "Choose removals company", ago: "Yesterday", unread: false },
  ];

  const templates = [
    {
      key: "CONSTRUCTION", label: "Construction", prefix: "CON",
      useCase: "Building projects, fit-outs and site work",
      description: "Schedule site work by trade, track permits, RFIs, submittals and change orders, and sign off inspections before work is complete.",
      columns: boards.CON.columns, types: Object.keys(boards.CON.types), workstreams: Object.keys(boards.CON.workstreams),
      fields: ["Contractor / Vendor", "Estimated Cost", "Actual Cost", "Permit Reference", "Inspection Reference"],
    },
    {
      key: "IT_DEV", label: "Software Development", prefix: "DEV",
      useCase: "Product and engineering teams shipping software",
      description: "Plan epics and stories, fix bugs and incidents, and move work through code review and testing. No sprint ceremony required.",
      columns: boards.DEV.columns, types: Object.keys(boards.DEV.types), workstreams: Object.keys(boards.DEV.workstreams),
      fields: ["Story Points", "Environment", "Release Version", "Repository", "Pull Request URL"],
    },
    {
      key: "GENERAL_PM", label: "General Project Management", prefix: "PRJ",
      useCase: "Any project with deliverables, decisions and approvals",
      description: "Track tasks, milestones, meetings, decisions and deliverables, with a review step before work is done.",
      columns: boards.OPS.columns, types: Object.keys(boards.OPS.types), workstreams: Object.keys(boards.OPS.workstreams),
      fields: ["Stakeholder", "Estimated Effort", "Deliverable Reference"],
    },
    {
      key: "BLANK", label: "Blank", prefix: "From board name",
      useCase: "Start from nothing and build your own workflow",
      description: "No columns, task types or fields. Add exactly what your team needs, then save it as a workspace template.",
      columns: [], types: [], workstreams: [], fields: [],
    },
  ];

  window.KB_DATA = { TODAY, people, boards, activity, notifications, templates, workspace: { name: "Alderline Group", slug: "alderline" } };
})();
