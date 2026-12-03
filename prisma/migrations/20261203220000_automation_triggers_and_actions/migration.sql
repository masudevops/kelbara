-- CreateEnum
CREATE TYPE "AutomationTrigger" AS ENUM ('COLUMN_ENTERED', 'CARD_ASSIGNED', 'CARD_OVERDUE');

-- AlterEnum
-- This migration adds more than one value to an enum.
-- With PostgreSQL versions 11 and earlier, this is not possible
-- in a single migration. This can be worked around by creating
-- multiple migrations, each migration adding only one value to
-- the enum.


ALTER TYPE "AutomationAction" ADD VALUE 'MOVE_TO_COLUMN';
ALTER TYPE "AutomationAction" ADD VALUE 'ADD_LABEL';
ALTER TYPE "AutomationAction" ADD VALUE 'ASSIGN_USER';

-- AlterTable
ALTER TABLE "automations" ADD COLUMN     "action_column_id" TEXT,
ADD COLUMN     "action_label_id" TEXT,
ADD COLUMN     "action_user_id" TEXT,
ADD COLUMN     "trigger_type" "AutomationTrigger" NOT NULL DEFAULT 'COLUMN_ENTERED',
ALTER COLUMN "trigger_column_id" DROP NOT NULL;

-- CreateTable
CREATE TABLE "automation_runs" (
    "id" TEXT NOT NULL,
    "organization_id" TEXT NOT NULL,
    "automation_id" TEXT NOT NULL,
    "card_id" TEXT NOT NULL,
    "due_date" TIMESTAMP(3) NOT NULL,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "automation_runs_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "automation_runs_organization_id_idx" ON "automation_runs"("organization_id");

-- CreateIndex
CREATE INDEX "automation_runs_card_id_idx" ON "automation_runs"("card_id");

-- CreateIndex
CREATE UNIQUE INDEX "automation_runs_automation_id_card_id_due_date_key" ON "automation_runs"("automation_id", "card_id", "due_date");

-- AddForeignKey
ALTER TABLE "automations" ADD CONSTRAINT "automations_action_column_id_fkey" FOREIGN KEY ("action_column_id") REFERENCES "columns"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "automations" ADD CONSTRAINT "automations_action_label_id_fkey" FOREIGN KEY ("action_label_id") REFERENCES "labels"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "automations" ADD CONSTRAINT "automations_action_user_id_fkey" FOREIGN KEY ("action_user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "automation_runs" ADD CONSTRAINT "automation_runs_organization_id_fkey" FOREIGN KEY ("organization_id") REFERENCES "organizations"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "automation_runs" ADD CONSTRAINT "automation_runs_automation_id_fkey" FOREIGN KEY ("automation_id") REFERENCES "automations"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "automation_runs" ADD CONSTRAINT "automation_runs_card_id_fkey" FOREIGN KEY ("card_id") REFERENCES "cards"("id") ON DELETE CASCADE ON UPDATE CASCADE;

