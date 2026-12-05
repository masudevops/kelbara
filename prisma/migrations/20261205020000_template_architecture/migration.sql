-- Board templates v2 (roadmap 3.1). Additive: two nullable columns, no
-- data changes. Existing boards and templates are untouched.

-- Which system-template version a board started from (null = v1 / none).
ALTER TABLE "boards" ADD COLUMN "template_version" INTEGER;

-- Full template definition for templates saved from a board.
ALTER TABLE "workflow_templates" ADD COLUMN "spec" JSONB;
