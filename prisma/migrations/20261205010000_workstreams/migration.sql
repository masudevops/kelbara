-- Workstreams (roadmap 2.3). Additive: a board-scoped workstreams table and a
-- nullable cards.workstream_id. No existing data changes.

-- AlterTable
ALTER TABLE "cards" ADD COLUMN     "workstream_id" TEXT;

-- CreateTable
CREATE TABLE "workstreams" (
    "id" TEXT NOT NULL,
    "organization_id" TEXT NOT NULL,
    "board_id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "color" TEXT NOT NULL DEFAULT '#6B7280',
    "position" INTEGER NOT NULL DEFAULT 0,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "workstreams_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "workstreams_organization_id_idx" ON "workstreams"("organization_id");

-- CreateIndex
CREATE UNIQUE INDEX "workstreams_board_id_name_key" ON "workstreams"("board_id", "name");

-- CreateIndex
CREATE INDEX "cards_workstream_id_idx" ON "cards"("workstream_id");

-- AddForeignKey
ALTER TABLE "workstreams" ADD CONSTRAINT "workstreams_organization_id_fkey" FOREIGN KEY ("organization_id") REFERENCES "organizations"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "workstreams" ADD CONSTRAINT "workstreams_board_id_fkey" FOREIGN KEY ("board_id") REFERENCES "boards"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "cards" ADD CONSTRAINT "cards_workstream_id_fkey" FOREIGN KEY ("workstream_id") REFERENCES "workstreams"("id") ON DELETE SET NULL ON UPDATE CASCADE;


ALTER TABLE "workstreams" ENABLE ROW LEVEL SECURITY;

-- A task's workstream must belong to the task's board (and so its workspace).
CREATE OR REPLACE FUNCTION public.kelbara_check_card_workstream() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF NEW.workstream_id IS NOT NULL
     AND (TG_OP = 'INSERT' OR NEW.workstream_id IS DISTINCT FROM OLD.workstream_id OR NEW.board_id IS DISTINCT FROM OLD.board_id)
     AND NOT EXISTS (
       SELECT 1 FROM public.workstreams w WHERE w.id = NEW.workstream_id AND w.board_id = NEW.board_id
     ) THEN
    RAISE EXCEPTION 'A task''s workstream must be on the task''s board' USING ERRCODE = 'check_violation';
  END IF;
  RETURN NEW;
END;
$$;

CREATE TRIGGER kelbara_check_card_workstream
  BEFORE INSERT OR UPDATE OF workstream_id, board_id ON "cards"
  FOR EACH ROW EXECUTE FUNCTION public.kelbara_check_card_workstream();
