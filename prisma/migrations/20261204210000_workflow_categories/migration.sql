-- Workflow categories (roadmap 2.3). Additive: existing columns stay
-- uncategorised (null), so no workflow or completion figure changes.
CREATE TYPE "WorkflowCategory" AS ENUM ('NOT_STARTED', 'IN_PROGRESS', 'IN_REVIEW', 'COMPLETED', 'CANCELLED');

ALTER TABLE "columns" ADD COLUMN "category" "WorkflowCategory";
