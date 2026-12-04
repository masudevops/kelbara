-- AlterTable
ALTER TABLE "workflow_template_columns" ADD COLUMN     "requires_approval" BOOLEAN NOT NULL DEFAULT false;


-- Existing workspaces' built-in Construction template gets the same
-- default as newly seeded ones. Only affects boards created from it
-- from now on; existing boards' columns are untouched.
UPDATE "workflow_template_columns" SET "requires_approval" = true
WHERE "name" = 'Complete'
  AND "template_id" IN (SELECT "id" FROM "workflow_templates" WHERE "key" = 'CONSTRUCTION');
