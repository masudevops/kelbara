import type { BoardTemplate } from "./types";

const WORK_ITEMS = ["Story", "Feature", "Bug", "Task", "Improvement", "Technical Debt"];

export const itDevTemplate: BoardTemplate = {
  key: "IT_DEV",
  version: 2,
  label: "Software Development",
  useCase: "Product and engineering teams shipping software",
  description:
    "Plan epics and stories, fix bugs and incidents, and move work through code review and testing. No sprint ceremony required.",
  prefix: "DEV",
  defaultView: "board",
  columns: [
    { name: "Backlog", category: "NOT_STARTED" },
    { name: "To Do", category: "NOT_STARTED" },
    { name: "In Progress", category: "IN_PROGRESS" },
    { name: "Code Review", category: "IN_REVIEW" },
    { name: "QA / Testing", category: "IN_REVIEW" },
    { name: "Done", category: "COMPLETED" },
  ],
  cardTypes: [
    { name: "Epic", color: "#8B5CF6" },
    { name: "Story", color: "#16A34A" },
    { name: "Feature", color: "#3B82F6" },
    { name: "Bug", color: "#EF4444" },
    { name: "Task", color: "#6B7280", isDefault: true },
    { name: "Improvement", color: "#0891B2" },
    { name: "Technical Debt", color: "#B45309" },
    { name: "Incident", color: "#DC2626" },
  ],
  workstreams: [
    { name: "Frontend", color: "#2F6F9F" },
    { name: "Backend", color: "#4E8A3E" },
    { name: "Infrastructure / DevOps", color: "#5B6472" },
    { name: "Security", color: "#B23A48" },
    { name: "QA", color: "#8E4C9E" },
  ],
  fields: [
    { name: "Story Points", type: "NUMBER", cardTypes: WORK_ITEMS },
    {
      name: "Environment",
      type: "SELECT",
      options: ["Development", "Staging", "Production"],
      cardTypes: ["Bug", "Incident"],
    },
    {
      name: "Release Version",
      type: "TEXT",
      cardTypes: ["Epic", "Story", "Feature", "Bug", "Improvement", "Incident"],
    },
    { name: "Repository", type: "TEXT", cardTypes: [...WORK_ITEMS, "Incident"] },
    { name: "Pull Request URL", type: "TEXT", cardTypes: [...WORK_ITEMS, "Incident"] },
  ],
  labels: [
    { name: "Customer-reported", color: "#D98324" },
    { name: "Regression", color: "#C1440E" },
  ],
};
