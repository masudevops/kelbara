import { itDevTemplate } from "./it-dev.template";
import { constructionTemplate } from "./construction.template";
import { generalPmTemplate } from "./general-pm.template";
import type { BoardTemplate } from "./types";

/// The system templates, as versioned code (roadmap 3.1). New boards are
/// created straight from the current version; boards record the key and
/// version they started from, so a later version can be offered as an
/// explicit, additive upgrade. Workspace templates saved from a board are
/// rows (workflow_templates) with the same shape as JSON.
export const BUILT_IN_TEMPLATES = {
  IT_DEV: itDevTemplate,
  CONSTRUCTION: constructionTemplate,
  GENERAL_PM: generalPmTemplate,
} as const satisfies Record<string, BoardTemplate>;

export type BuiltInTemplateKey = keyof typeof BUILT_IN_TEMPLATES;

/// Picker order.
export const SYSTEM_TEMPLATES: BoardTemplate[] = [constructionTemplate, itDevTemplate, generalPmTemplate];

export type { BoardTemplate } from "./types";
