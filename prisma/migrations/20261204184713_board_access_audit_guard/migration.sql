-- Board access: once a card-less row (audit entry, notification) carries a
-- board, it keeps it. Prevents moving a restricted board's history out to
-- workspace visibility by clearing or changing board_id (security review).
-- Additive: replaces the derivation function only.

CREATE OR REPLACE FUNCTION public.kelbara_board_id_from_card() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  parent_board text;
  parent_org text;
  row_org text := to_jsonb(NEW) ->> 'organization_id';
BEGIN
  IF NEW.card_id IS NULL THEN
    IF TG_OP = 'UPDATE' AND OLD.board_id IS NOT NULL THEN
      NEW.board_id := OLD.board_id; -- set once, then fixed (incl. after the card is deleted)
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
