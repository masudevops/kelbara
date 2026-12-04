-- Responsible owner (roadmap 2.4). Additive: a nullable owner per task. The
-- owner is always one of the task's assignees; every other assignee is a
-- collaborator, so all existing assignee behaviour is unchanged.

ALTER TABLE "cards" ADD COLUMN "owner_id" TEXT;

CREATE INDEX "cards_owner_id_idx" ON "cards"("owner_id");

ALTER TABLE "cards" ADD CONSTRAINT "cards_owner_id_fkey" FOREIGN KEY ("owner_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- An owner must be assigned to the task.
CREATE OR REPLACE FUNCTION public.kelbara_check_card_owner() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
  IF NEW.owner_id IS NOT NULL
     AND (TG_OP = 'INSERT' OR NEW.owner_id IS DISTINCT FROM OLD.owner_id)
     AND NOT EXISTS (
       SELECT 1 FROM public.card_assignees a WHERE a.card_id = NEW.id AND a.user_id = NEW.owner_id
     ) THEN
    RAISE EXCEPTION 'A task''s owner must be one of its assignees' USING ERRCODE = 'check_violation';
  END IF;
  RETURN NEW;
END;
$$;

CREATE TRIGGER kelbara_check_card_owner
  BEFORE INSERT OR UPDATE OF owner_id ON "cards"
  FOR EACH ROW EXECUTE FUNCTION public.kelbara_check_card_owner();

-- Unassigning the owner (or deleting the person) leaves the task without an
-- owner rather than pointing at someone who isn't on it. Narrow on purpose:
-- it only ever clears owner_id, and only when it names the removed person.
CREATE OR REPLACE FUNCTION public.kelbara_clear_card_owner() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF OLD.user_id IS NOT NULL THEN
    UPDATE public.cards SET owner_id = NULL WHERE id = OLD.card_id AND owner_id = OLD.user_id;
  END IF;
  RETURN NULL;
END;
$$;

CREATE TRIGGER kelbara_clear_card_owner
  AFTER DELETE ON "card_assignees"
  FOR EACH ROW EXECUTE FUNCTION public.kelbara_clear_card_owner();

-- Backfill helper for 2026-12-card-owners: a task whose only assignee is one
-- person gets that person as owner. Tasks with several assignees (or only an
-- external contact) are left without one. Fills NULLs only; repeatable.
CREATE OR REPLACE FUNCTION public.kelbara_backfill_card_owners() RETURNS integer
LANGUAGE plpgsql AS $$
DECLARE
  n integer;
BEGIN
  UPDATE public.cards c
     SET owner_id = sole.user_id
    FROM (
      SELECT card_id, min(user_id) AS user_id
        FROM public.card_assignees
       GROUP BY card_id
      HAVING count(*) = 1 AND count(user_id) = 1
    ) sole
   WHERE c.id = sole.card_id
     AND c.owner_id IS NULL;
  GET DIAGNOSTICS n = ROW_COUNT;
  RETURN n;
END;
$$;
