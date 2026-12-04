-- AlterTable
-- Schema only. Existing workspaces' templates (and every existing board)
-- keep their current configuration: the column defaults to false, so no
-- template starts requiring sign-off unless a workspace opts in. Only
-- newly seeded built-in templates get the Construction "Complete" gate.
ALTER TABLE "workflow_template_columns" ADD COLUMN     "requires_approval" BOOLEAN NOT NULL DEFAULT false;
