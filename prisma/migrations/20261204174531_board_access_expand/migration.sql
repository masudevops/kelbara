-- CreateEnum
CREATE TYPE "BoardVisibility" AS ENUM ('WORKSPACE', 'RESTRICTED');

-- CreateEnum
CREATE TYPE "BoardRole" AS ENUM ('VIEWER', 'EDITOR', 'MANAGER');

-- AlterTable
ALTER TABLE "attachments" ADD COLUMN     "board_id" TEXT;

-- AlterTable
ALTER TABLE "audit_logs" ADD COLUMN     "board_id" TEXT;

-- AlterTable
ALTER TABLE "automation_runs" ADD COLUMN     "board_id" TEXT;

-- AlterTable
ALTER TABLE "boards" ADD COLUMN     "visibility" "BoardVisibility" NOT NULL DEFAULT 'WORKSPACE';

-- AlterTable
ALTER TABLE "card_assignees" ADD COLUMN     "board_id" TEXT;

-- AlterTable
ALTER TABLE "card_labels" ADD COLUMN     "board_id" TEXT;

-- AlterTable
ALTER TABLE "checklist_items" ADD COLUMN     "board_id" TEXT;

-- AlterTable
ALTER TABLE "comments" ADD COLUMN     "board_id" TEXT;

-- AlterTable
ALTER TABLE "custom_field_definitions" ADD COLUMN     "board_id" TEXT;

-- AlterTable
ALTER TABLE "custom_field_values" ADD COLUMN     "board_id" TEXT;

-- AlterTable
ALTER TABLE "notifications" ADD COLUMN     "board_id" TEXT;

-- CreateTable
CREATE TABLE "board_members" (
    "id" TEXT NOT NULL,
    "organization_id" TEXT NOT NULL,
    "board_id" TEXT NOT NULL,
    "user_id" TEXT NOT NULL,
    "role" "BoardRole" NOT NULL DEFAULT 'EDITOR',
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "board_members_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "board_members_user_id_idx" ON "board_members"("user_id");

-- CreateIndex
CREATE INDEX "board_members_organization_id_idx" ON "board_members"("organization_id");

-- CreateIndex
CREATE UNIQUE INDEX "board_members_board_id_user_id_key" ON "board_members"("board_id", "user_id");

-- CreateIndex
CREATE INDEX "attachments_board_id_idx" ON "attachments"("board_id");

-- CreateIndex
CREATE INDEX "audit_logs_board_id_idx" ON "audit_logs"("board_id");

-- CreateIndex
CREATE INDEX "automation_runs_board_id_idx" ON "automation_runs"("board_id");

-- CreateIndex
CREATE INDEX "card_assignees_board_id_idx" ON "card_assignees"("board_id");

-- CreateIndex
CREATE INDEX "card_labels_board_id_idx" ON "card_labels"("board_id");

-- CreateIndex
CREATE INDEX "checklist_items_board_id_idx" ON "checklist_items"("board_id");

-- CreateIndex
CREATE INDEX "comments_board_id_idx" ON "comments"("board_id");

-- CreateIndex
CREATE INDEX "custom_field_definitions_board_id_idx" ON "custom_field_definitions"("board_id");

-- CreateIndex
CREATE INDEX "custom_field_values_board_id_idx" ON "custom_field_values"("board_id");

-- CreateIndex
CREATE INDEX "notifications_board_id_idx" ON "notifications"("board_id");

-- AddForeignKey
ALTER TABLE "board_members" ADD CONSTRAINT "board_members_organization_id_fkey" FOREIGN KEY ("organization_id") REFERENCES "organizations"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "board_members" ADD CONSTRAINT "board_members_board_id_fkey" FOREIGN KEY ("board_id") REFERENCES "boards"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "board_members" ADD CONSTRAINT "board_members_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- ---------------------------------------------------------------------------
-- Board access (roadmap S3/M8), expand phase. Hand-written below this line.
--
-- board_id on card-owned rows is DERIVED, never trusted from a client:
-- these triggers set it from the authoritative parent (cards, or
-- card_types for field definitions) on every insert and on any update of
-- the parent key or board_id, and reject a workspace mismatch. The deployed
-- app (which doesn't know board_id yet) keeps working: its inserts are
-- filled in here. Prisma ignores functions and triggers, so they don't
-- show up as schema drift.
-- ---------------------------------------------------------------------------

CREATE OR REPLACE FUNCTION public.kelbara_board_id_from_card() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  parent_board text;
  parent_org text;
BEGIN
  IF NEW.card_id IS NULL THEN
    NEW.board_id := NULL;
    RETURN NEW;
  END IF;
  SELECT c.board_id, c.organization_id INTO parent_board, parent_org FROM cards c WHERE c.id = NEW.card_id;
  IF NOT FOUND THEN
    RETURN NEW; -- the card_id foreign key rejects the row
  END IF;
  IF (to_jsonb(NEW) ? 'organization_id') AND (to_jsonb(NEW) ->> 'organization_id') IS DISTINCT FROM parent_org THEN
    RAISE EXCEPTION 'kelbara: % row belongs to a different workspace than its card', TG_TABLE_NAME;
  END IF;
  NEW.board_id := parent_board;
  RETURN NEW;
END $$;

CREATE OR REPLACE FUNCTION public.kelbara_board_id_from_card_type() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  parent_board text;
  parent_org text;
BEGIN
  SELECT t.board_id, t.organization_id INTO parent_board, parent_org FROM card_types t WHERE t.id = NEW.card_type_id;
  IF NOT FOUND THEN
    RETURN NEW;
  END IF;
  IF NEW.organization_id IS DISTINCT FROM parent_org THEN
    RAISE EXCEPTION 'kelbara: custom field definition belongs to a different workspace than its card type';
  END IF;
  NEW.board_id := parent_board;
  RETURN NEW;
END $$;

-- A card's or card type's board and workspace never change, so derived
-- board_ids can't go stale.
CREATE OR REPLACE FUNCTION public.kelbara_lock_board_ref() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
  IF NEW.board_id IS DISTINCT FROM OLD.board_id OR NEW.organization_id IS DISTINCT FROM OLD.organization_id THEN
    RAISE EXCEPTION 'kelbara: board_id and organization_id are immutable on %', TG_TABLE_NAME;
  END IF;
  RETURN NEW;
END $$;

CREATE OR REPLACE TRIGGER kelbara_board_id BEFORE INSERT OR UPDATE OF card_id, board_id ON "comments" FOR EACH ROW EXECUTE FUNCTION public.kelbara_board_id_from_card();
CREATE OR REPLACE TRIGGER kelbara_board_id BEFORE INSERT OR UPDATE OF card_id, board_id ON "checklist_items" FOR EACH ROW EXECUTE FUNCTION public.kelbara_board_id_from_card();
CREATE OR REPLACE TRIGGER kelbara_board_id BEFORE INSERT OR UPDATE OF card_id, board_id ON "attachments" FOR EACH ROW EXECUTE FUNCTION public.kelbara_board_id_from_card();
CREATE OR REPLACE TRIGGER kelbara_board_id BEFORE INSERT OR UPDATE OF card_id, board_id ON "card_assignees" FOR EACH ROW EXECUTE FUNCTION public.kelbara_board_id_from_card();
CREATE OR REPLACE TRIGGER kelbara_board_id BEFORE INSERT OR UPDATE OF card_id, board_id ON "custom_field_values" FOR EACH ROW EXECUTE FUNCTION public.kelbara_board_id_from_card();
CREATE OR REPLACE TRIGGER kelbara_board_id BEFORE INSERT OR UPDATE OF card_id, board_id ON "card_labels" FOR EACH ROW EXECUTE FUNCTION public.kelbara_board_id_from_card();
CREATE OR REPLACE TRIGGER kelbara_board_id BEFORE INSERT OR UPDATE OF card_id, board_id ON "audit_logs" FOR EACH ROW EXECUTE FUNCTION public.kelbara_board_id_from_card();
CREATE OR REPLACE TRIGGER kelbara_board_id BEFORE INSERT OR UPDATE OF card_id, board_id ON "notifications" FOR EACH ROW EXECUTE FUNCTION public.kelbara_board_id_from_card();
CREATE OR REPLACE TRIGGER kelbara_board_id BEFORE INSERT OR UPDATE OF card_id, board_id ON "automation_runs" FOR EACH ROW EXECUTE FUNCTION public.kelbara_board_id_from_card();
CREATE OR REPLACE TRIGGER kelbara_board_id BEFORE INSERT OR UPDATE OF card_type_id, board_id ON "custom_field_definitions" FOR EACH ROW EXECUTE FUNCTION public.kelbara_board_id_from_card_type();
CREATE OR REPLACE TRIGGER kelbara_lock_board_ref BEFORE UPDATE ON "cards" FOR EACH ROW EXECUTE FUNCTION public.kelbara_lock_board_ref();
CREATE OR REPLACE TRIGGER kelbara_lock_board_ref BEFORE UPDATE ON "card_types" FOR EACH ROW EXECUTE FUNCTION public.kelbara_lock_board_ref();

-- Deny by default until the board-access policies (prisma/rls/013) ship.
ALTER TABLE "board_members" ENABLE ROW LEVEL SECURITY;
