import type { BoardTemplate } from "./types";

const COST_TYPES = ["Task", "Procurement", "Change Order", "Punch List"];

export const constructionTemplate: BoardTemplate = {
  key: "CONSTRUCTION",
  version: 2,
  label: "Construction",
  useCase: "Building projects, fit-outs and site work",
  description:
    "Schedule site work by trade, track permits, RFIs, submittals and change orders, and sign off inspections before work is complete.",
  prefix: "CON",
  defaultView: "board",
  columns: [
    { name: "Backlog", category: "NOT_STARTED" },
    { name: "Scheduled", category: "NOT_STARTED" },
    { name: "In Progress", category: "IN_PROGRESS" },
    { name: "Inspection / Review", category: "IN_REVIEW" },
    { name: "Complete", category: "COMPLETED", requiresApproval: true },
  ],
  cardTypes: [
    { name: "Task", color: "#6B7280", isDefault: true },
    { name: "Milestone", color: "#8B5CF6" },
    { name: "Inspection", color: "#7C3AED" },
    { name: "Permit", color: "#0E7490" },
    { name: "Procurement", color: "#B45309" },
    { name: "Submittal", color: "#2563EB" },
    { name: "Punch List", color: "#F59E0B" },
    { name: "RFI", color: "#0891B2" },
    { name: "Change Order", color: "#DC2626" },
  ],
  workstreams: [
    { name: "Architecture & Design", color: "#8E4C9E" },
    { name: "General Construction", color: "#5B6472" },
    { name: "Electrical", color: "#B5651D" },
    { name: "Plumbing", color: "#2F6F9F" },
    { name: "HVAC", color: "#2A8C8C" },
    { name: "Equipment", color: "#8A7A2E" },
    { name: "Inspections & Permits", color: "#B23A48" },
  ],
  // Location / zone is the task's built-in Location field.
  fields: [
    {
      name: "Contractor / Vendor",
      type: "TEXT",
      cardTypes: ["Task", "Procurement", "Punch List", "Inspection", "Submittal", "Change Order"],
    },
    { name: "Estimated Cost", type: "NUMBER", cardTypes: COST_TYPES },
    { name: "Actual Cost", type: "NUMBER", cardTypes: COST_TYPES },
    { name: "Permit Reference", type: "TEXT", cardTypes: ["Permit"] },
    { name: "Inspection Reference", type: "TEXT", cardTypes: ["Inspection"] },
  ],
  labels: [
    { name: "Safety", color: "#C1440E" },
    { name: "Weather delay", color: "#2F6F9F" },
  ],
};
