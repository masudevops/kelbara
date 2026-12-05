-- Task dependencies (roadmap 2.5). Additive: a new table, locked down by RLS
-- (enabled here with no policies until prisma/rls/016 is applied), a trigger
-- deriving both board ids, and a helper for the reviewed backfill that brings
-- existing "blocked by" links in as BLOCKS dependencies.

-- CreateEnum
CREATE TYPE "DependencyType" AS ENUM ('BLOCKS', 'RELATES');

-- CreateTable
CREATE TABLE "card_dependencies" (
    "id" TEXT NOT NULL,
    "organization_id" TEXT NOT NULL,
    "board_id" TEXT NOT NULL,
    "blocker_board_id" TEXT NOT NULL,
    "blocker_card_id" TEXT NOT NULL,
    "blocked_card_id" TEXT NOT NULL,
    "type" "DependencyType" NOT NULL DEFAULT 'BLOCKS',
    "created_by_id" TEXT,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "card_dependencies_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "card_dependencies_organization_id_idx" ON "card_dependencies"("organization_id");

-- CreateIndex
CREATE INDEX "card_dependencies_blocked_card_id_idx" ON "card_dependencies"("blocked_card_id");

-- CreateIndex
CREATE INDEX "card_dependencies_board_id_idx" ON "card_dependencies"("board_id");

-- CreateIndex
CREATE INDEX "card_dependencies_blocker_board_id_idx" ON "card_dependencies"("blocker_board_id");

-- CreateIndex
CREATE UNIQUE INDEX "card_dependencies_blocker_card_id_blocked_card_id_key" ON "card_dependencies"("blocker_card_id", "blocked_card_id");

-- AddForeignKey
ALTER TABLE "card_dependencies" ADD CONSTRAINT "card_dependencies_organization_id_fkey" FOREIGN KEY ("organization_id") REFERENCES "organizations"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "card_dependencies" ADD CONSTRAINT "card_dependencies_blocker_card_id_fkey" FOREIGN KEY ("blocker_card_id") REFERENCES "cards"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "card_dependencies" ADD CONSTRAINT "card_dependencies_blocked_card_id_fkey" FOREIGN KEY ("blocked_card_id") REFERENCES "cards"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "card_dependencies" ADD CONSTRAINT "card_dependencies_created_by_id_fkey" FOREIGN KEY ("created_by_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;


-- A task can't depend on itself.
ALTER TABLE "card_dependencies" ADD CONSTRAINT "card_dependencies_not_self" CHECK ("blocker_card_id" <> "blocked_card_id");

ALTER TABLE "card_dependencies" ENABLE ROW LEVEL SECURITY;

-- Both board ids come from the cards, never from the client, and both cards
-- must be in the dependency's workspace.
CREATE OR REPLACE FUNCTION public.kelbara_dependency_boards() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  blocked_board text;
  blocked_org text;
  blocker_board text;
  blocker_org text;
BEGIN
  SELECT c.board_id, c.organization_id INTO blocked_board, blocked_org FROM cards c WHERE c.id = NEW.blocked_card_id;
  SELECT c.board_id, c.organization_id INTO blocker_board, blocker_org FROM cards c WHERE c.id = NEW.blocker_card_id;
  IF blocked_org IS NULL OR blocker_org IS NULL THEN
    RETURN NEW; -- the card foreign keys reject the row
  END IF;
  IF blocked_org IS DISTINCT FROM NEW.organization_id OR blocker_org IS DISTINCT FROM NEW.organization_id THEN
    RAISE EXCEPTION 'Both tasks must be in the dependency''s workspace' USING ERRCODE = 'check_violation';
  END IF;
  NEW.board_id := blocked_board;
  NEW.blocker_board_id := blocker_board;
  RETURN NEW;
END;
$$;

CREATE TRIGGER kelbara_dependency_boards
  BEFORE INSERT OR UPDATE ON "card_dependencies"
  FOR EACH ROW EXECUTE FUNCTION public.kelbara_dependency_boards();

-- Backfill helper for 2026-12-blocked-by-dependencies: every existing
-- "blocked by" link becomes a BLOCKS dependency (same board by construction).
-- Inserts only missing pairs; repeatable. blocked_by_card_id is left as is.
CREATE OR REPLACE FUNCTION public.kelbara_backfill_blocked_by_dependencies() RETURNS integer
LANGUAGE plpgsql AS $$
DECLARE
  n integer;
BEGIN
  INSERT INTO public.card_dependencies
    (id, organization_id, board_id, blocker_board_id, blocker_card_id, blocked_card_id, type)
  SELECT 'dep_' || c.id, c.organization_id, c.board_id, b.board_id, c.blocked_by_card_id, c.id, 'BLOCKS'
    FROM public.cards c
    JOIN public.cards b ON b.id = c.blocked_by_card_id AND b.organization_id = c.organization_id
   WHERE c.blocked_by_card_id IS NOT NULL
     AND c.blocked_by_card_id <> c.id
  ON CONFLICT (blocker_card_id, blocked_card_id) DO NOTHING;
  GET DIAGNOSTICS n = ROW_COUNT;
  RETURN n;
END;
$$;
