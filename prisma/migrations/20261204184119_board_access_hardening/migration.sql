-- Board access hardening (security review of M8b). Additive: replaces the
-- derivation trigger function and widens two trigger column lists.
--
-- 1. When a row loses its card (card hard-deleted → card_id SET NULL), keep
--    the board_id it had, so a deleted restricted card's history stays
--    restricted instead of becoming workspace-visible.
-- 2. Rows written without a card (e.g. CARD_DELETED / BOARD_ACCESS_CHANGED
--    audit entries) may carry an explicit board_id, accepted only if that
--    board is in the row's workspace.
-- 3. Re-derive on organization_id changes too.

CREATE OR REPLACE FUNCTION public.kelbara_board_id_from_card() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  parent_board text;
  parent_org text;
  row_org text := to_jsonb(NEW) ->> 'organization_id';
BEGIN
  IF NEW.card_id IS NULL THEN
    IF TG_OP = 'UPDATE' AND OLD.card_id IS NOT NULL THEN
      NEW.board_id := OLD.board_id; -- card deleted: history keeps its board
      RETURN NEW;
    END IF;
    IF NEW.board_id IS NOT NULL THEN
      IF row_org IS NULL OR NOT EXISTS (
        SELECT 1 FROM boards b WHERE b.id = NEW.board_id AND b.organization_id = row_org
      ) THEN
        RAISE EXCEPTION 'kelbara: % row names a board outside its workspace', TG_TABLE_NAME;
      END IF;
    END IF;
    RETURN NEW;
  END IF;
  SELECT c.board_id, c.organization_id INTO parent_board, parent_org FROM cards c WHERE c.id = NEW.card_id;
  IF NOT FOUND THEN
    RETURN NEW; -- the card_id foreign key rejects the row
  END IF;
  IF (to_jsonb(NEW) ? 'organization_id') AND row_org IS DISTINCT FROM parent_org THEN
    RAISE EXCEPTION 'kelbara: % row belongs to a different workspace than its card', TG_TABLE_NAME;
  END IF;
  NEW.board_id := parent_board;
  RETURN NEW;
END $$;

CREATE OR REPLACE TRIGGER kelbara_board_id BEFORE INSERT OR UPDATE OF card_id, board_id, organization_id ON "comments" FOR EACH ROW EXECUTE FUNCTION public.kelbara_board_id_from_card();
CREATE OR REPLACE TRIGGER kelbara_board_id BEFORE INSERT OR UPDATE OF card_id, board_id, organization_id ON "checklist_items" FOR EACH ROW EXECUTE FUNCTION public.kelbara_board_id_from_card();
CREATE OR REPLACE TRIGGER kelbara_board_id BEFORE INSERT OR UPDATE OF card_id, board_id, organization_id ON "attachments" FOR EACH ROW EXECUTE FUNCTION public.kelbara_board_id_from_card();
CREATE OR REPLACE TRIGGER kelbara_board_id BEFORE INSERT OR UPDATE OF card_id, board_id, organization_id ON "card_assignees" FOR EACH ROW EXECUTE FUNCTION public.kelbara_board_id_from_card();
CREATE OR REPLACE TRIGGER kelbara_board_id BEFORE INSERT OR UPDATE OF card_id, board_id, organization_id ON "custom_field_values" FOR EACH ROW EXECUTE FUNCTION public.kelbara_board_id_from_card();
CREATE OR REPLACE TRIGGER kelbara_board_id BEFORE INSERT OR UPDATE OF card_id, board_id ON "card_labels" FOR EACH ROW EXECUTE FUNCTION public.kelbara_board_id_from_card();
CREATE OR REPLACE TRIGGER kelbara_board_id BEFORE INSERT OR UPDATE OF card_id, board_id, organization_id ON "audit_logs" FOR EACH ROW EXECUTE FUNCTION public.kelbara_board_id_from_card();
CREATE OR REPLACE TRIGGER kelbara_board_id BEFORE INSERT OR UPDATE OF card_id, board_id, organization_id ON "notifications" FOR EACH ROW EXECUTE FUNCTION public.kelbara_board_id_from_card();
CREATE OR REPLACE TRIGGER kelbara_board_id BEFORE INSERT OR UPDATE OF card_id, board_id, organization_id ON "automation_runs" FOR EACH ROW EXECUTE FUNCTION public.kelbara_board_id_from_card();
CREATE OR REPLACE TRIGGER kelbara_board_id BEFORE INSERT OR UPDATE OF card_type_id, board_id, organization_id ON "custom_field_definitions" FOR EACH ROW EXECUTE FUNCTION public.kelbara_board_id_from_card_type();
