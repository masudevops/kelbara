-- AlterTable
ALTER TABLE "boards" ADD COLUMN     "key_prefix" TEXT,
ADD COLUMN     "next_card_number" INTEGER NOT NULL DEFAULT 1;

-- AlterTable
ALTER TABLE "cards" ADD COLUMN     "key" TEXT,
ADD COLUMN     "number" INTEGER;

-- ---------------------------------------------------------------------------
-- Human-readable task IDs (roadmap 2.2), expand phase. Hand-written below.
-- All allocation happens in the database, so every writer (the deployed app,
-- automations, scripts) gets IDs, and concurrent creates can't collide: the
-- board row is locked while its counter is incremented. Numbers and keys
-- are never reused or changed.
-- ---------------------------------------------------------------------------

-- "CON-001"; numbers above 999 simply grow ("CON-1000").
CREATE OR REPLACE FUNCTION public.kelbara_task_key(p_prefix text, p_number integer) RETURNS text
LANGUAGE sql IMMUTABLE AS $$
  SELECT p_prefix || '-' || CASE WHEN p_number < 1000 THEN lpad(p_number::text, 3, '0') ELSE p_number::text END
$$;

-- Default prefix from a board name: the part after the last dash/colon,
-- an existing acronym (IT, HR), a known abbreviation, initials, or the
-- first three letters. Unique in the workspace, also against keys already
-- issued under earlier prefixes (never reused).
CREATE OR REPLACE FUNCTION public.kelbara_derive_prefix(p_org text, p_name text, p_board text) RETURNS text
LANGUAGE plpgsql AS $$
DECLARE
  part text;
  words text[];
  w text;
  base text;
  candidate text;
  n integer := 1;
BEGIN
  part := regexp_replace(coalesce(p_name, ''), '^.*[—–:|/-]\s*', '');
  IF part !~ '[A-Za-z0-9]' THEN part := coalesce(p_name, ''); END IF;
  words := ARRAY(
    SELECT x FROM regexp_split_to_table(part, '[^A-Za-z0-9]+') AS x
    WHERE x <> '' AND lower(x) NOT IN ('and', 'the', 'of', 'for', 'a', 'an', 'to')
  );
  IF coalesce(array_length(words, 1), 0) = 0 THEN
    base := 'TSK';
  ELSIF words[1] ~ '^[A-Z0-9]{2,4}$' THEN
    base := words[1];
  ELSE
    w := lower(words[1]);
    base := CASE w
      WHEN 'construction' THEN 'CON' WHEN 'operations' THEN 'OPS' WHEN 'operation' THEN 'OPS'
      WHEN 'systems' THEN 'SYS' WHEN 'engineering' THEN 'ENG' WHEN 'marketing' THEN 'MKT'
      WHEN 'software' THEN 'SW' WHEN 'development' THEN 'DEV' WHEN 'design' THEN 'DES'
      WHEN 'finance' THEN 'FIN' WHEN 'sales' THEN 'SAL' WHEN 'support' THEN 'SUP'
      WHEN 'product' THEN 'PRD' WHEN 'project' THEN 'PRJ' WHEN 'maintenance' THEN 'MNT'
      WHEN 'kitchen' THEN 'KIT' WHEN 'inventory' THEN 'INV' WHEN 'facilities' THEN 'FAC'
      ELSE NULL END;
    IF base IS NULL THEN
      IF array_length(words, 1) >= 2 THEN
        base := upper(left(words[1], 1) || left(words[2], 1) || coalesce(left(words[3], 1), ''));
      ELSE
        base := upper(left(words[1], 3));
      END IF;
    END IF;
  END IF;
  base := left(upper(base), 5);
  candidate := base;
  WHILE EXISTS (SELECT 1 FROM boards b WHERE b.organization_id = p_org AND b.key_prefix = candidate AND b.id IS DISTINCT FROM p_board)
     OR EXISTS (SELECT 1 FROM cards c WHERE c.organization_id = p_org AND c.key LIKE candidate || '-%' AND c.board_id IS DISTINCT FROM p_board) LOOP
    n := n + 1;
    candidate := left(base, 4) || n::text;
  END LOOP;
  RETURN candidate;
END $$;

-- New boards get a default prefix (the app may also set one explicitly).
CREATE OR REPLACE FUNCTION public.kelbara_board_prefix() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF NEW.key_prefix IS NULL THEN
    NEW.key_prefix := public.kelbara_derive_prefix(NEW.organization_id, NEW.name, NEW.id);
  END IF;
  RETURN NEW;
END $$;

-- New tasks get the next number on their board (once the board has a
-- prefix; boards from before this feature are numbered by the backfill).
CREATE OR REPLACE FUNCTION public.kelbara_card_number() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  prefix text;
  n integer;
BEGIN
  IF NEW.number IS NOT NULL THEN
    RETURN NEW;
  END IF;
  UPDATE boards SET next_card_number = next_card_number + 1
   WHERE id = NEW.board_id AND key_prefix IS NOT NULL
   RETURNING key_prefix, next_card_number - 1 INTO prefix, n;
  IF FOUND THEN
    NEW.number := n;
    NEW.key := public.kelbara_task_key(prefix, n);
  END IF;
  RETURN NEW;
END $$;

-- Once issued, a task's number and key never change.
CREATE OR REPLACE FUNCTION public.kelbara_lock_card_key() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
  IF OLD.number IS NOT NULL AND (NEW.number IS DISTINCT FROM OLD.number OR NEW.key IS DISTINCT FROM OLD.key) THEN
    RAISE EXCEPTION 'kelbara: a task''s ID (%) never changes', OLD.key;
  END IF;
  RETURN NEW;
END $$;

CREATE OR REPLACE TRIGGER kelbara_board_prefix BEFORE INSERT ON "boards" FOR EACH ROW EXECUTE FUNCTION public.kelbara_board_prefix();
CREATE OR REPLACE TRIGGER kelbara_card_number BEFORE INSERT ON "cards" FOR EACH ROW EXECUTE FUNCTION public.kelbara_card_number();
CREATE OR REPLACE TRIGGER kelbara_lock_card_key BEFORE UPDATE OF number, key ON "cards" FOR EACH ROW EXECUTE FUNCTION public.kelbara_lock_card_key();

-- Backfill helpers (called by prisma/backfills/2026-12-task-keys.sql).
-- Boards one at a time, so each sees the prefixes chosen before it.
CREATE OR REPLACE FUNCTION public.kelbara_assign_board_prefixes() RETURNS integer
LANGUAGE plpgsql AS $$
DECLARE
  b record;
  done integer := 0;
BEGIN
  FOR b IN SELECT id, organization_id, name FROM boards WHERE key_prefix IS NULL ORDER BY created_at, id FOR UPDATE LOOP
    UPDATE boards SET key_prefix = public.kelbara_derive_prefix(b.organization_id, b.name, b.id) WHERE id = b.id;
    done := done + 1;
  END LOOP;
  RETURN done;
END $$;

-- Existing tasks numbered by creation time, continuing each board's
-- counter; the board row stays locked so concurrent creates wait.
CREATE OR REPLACE FUNCTION public.kelbara_number_existing_cards() RETURNS integer
LANGUAGE plpgsql AS $$
DECLARE
  b record;
  cnt integer;
  total integer := 0;
BEGIN
  FOR b IN SELECT id, key_prefix, next_card_number FROM boards WHERE key_prefix IS NOT NULL ORDER BY id FOR UPDATE LOOP
    WITH ordered AS (
      SELECT id, row_number() OVER (ORDER BY created_at, id) AS rn
      FROM cards WHERE board_id = b.id AND number IS NULL
    )
    UPDATE cards c
       SET number = b.next_card_number + o.rn - 1,
           key = public.kelbara_task_key(b.key_prefix, (b.next_card_number + o.rn - 1)::integer)
      FROM ordered o
     WHERE c.id = o.id;
    GET DIAGNOSTICS cnt = ROW_COUNT;
    IF cnt > 0 THEN
      UPDATE boards SET next_card_number = next_card_number + cnt WHERE id = b.id;
      total := total + cnt;
    END IF;
  END LOOP;
  RETURN total;
END $$;
