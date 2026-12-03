-- AlterEnum
-- This migration adds more than one value to an enum.
-- With PostgreSQL versions 11 and earlier, this is not possible
-- in a single migration. This can be worked around by creating
-- multiple migrations, each migration adding only one value to
-- the enum.


ALTER TYPE "AuditAction" ADD VALUE 'CARD_APPROVER_SET';
ALTER TYPE "AuditAction" ADD VALUE 'CARD_APPROVED';
ALTER TYPE "AuditAction" ADD VALUE 'CARD_APPROVAL_REVOKED';

-- AlterEnum
-- This migration adds more than one value to an enum.
-- With PostgreSQL versions 11 and earlier, this is not possible
-- in a single migration. This can be worked around by creating
-- multiple migrations, each migration adding only one value to
-- the enum.


ALTER TYPE "NotificationType" ADD VALUE 'APPROVAL_REQUESTED';
ALTER TYPE "NotificationType" ADD VALUE 'CARD_APPROVED';

-- CreateIndex
CREATE INDEX "cards_approver_id_idx" ON "cards"("approver_id");

-- AddForeignKey
ALTER TABLE "cards" ADD CONSTRAINT "cards_approver_id_fkey" FOREIGN KEY ("approver_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

