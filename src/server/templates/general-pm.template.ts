import type { BoardTemplate } from "./types";

export const generalPmTemplate: BoardTemplate = {
  key: "GENERAL_PM",
  version: 2,
  label: "General Project Management",
  useCase: "Any project with deliverables, decisions and approvals",
  description:
    "Track tasks, milestones, meetings, decisions and deliverables, with a review step before work is done.",
  prefix: "PRJ",
  defaultView: "board",
  columns: [
    { name: "To Do", category: "NOT_STARTED" },
    { name: "In Progress", category: "IN_PROGRESS" },
    { name: "Review", category: "IN_REVIEW" },
    { name: "Done", category: "COMPLETED" },
  ],
  cardTypes: [
    { name: "Task", color: "#6B7280", isDefault: true },
    { name: "Milestone", color: "#8B5CF6" },
    { name: "Meeting", color: "#0891B2" },
    { name: "Decision", color: "#B45309" },
    { name: "Issue", color: "#EF4444" },
    { name: "Approval", color: "#7C3AED" },
    { name: "Deliverable", color: "#16A34A" },
  ],
  workstreams: [
    { name: "Planning", color: "#2F6F9F" },
    { name: "Execution", color: "#4E8A3E" },
    { name: "Operations", color: "#5B6472" },
  ],
  fields: [
    { name: "Stakeholder", type: "TEXT" },
    { name: "Estimated Effort", type: "NUMBER", cardTypes: ["Task", "Issue", "Deliverable"] },
    { name: "Deliverable Reference", type: "TEXT", cardTypes: ["Deliverable"] },
  ],
  labels: [{ name: "Risk", color: "#C1440E" }],
};
