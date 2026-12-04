/*
  Warnings:

  - Made the column `board_id` on table `attachments` required. This step will fail if there are existing NULL values in that column.
  - Made the column `board_id` on table `automation_runs` required. This step will fail if there are existing NULL values in that column.
  - Made the column `board_id` on table `card_assignees` required. This step will fail if there are existing NULL values in that column.
  - Made the column `board_id` on table `card_labels` required. This step will fail if there are existing NULL values in that column.
  - Made the column `board_id` on table `checklist_items` required. This step will fail if there are existing NULL values in that column.
  - Made the column `board_id` on table `comments` required. This step will fail if there are existing NULL values in that column.
  - Made the column `board_id` on table `custom_field_definitions` required. This step will fail if there are existing NULL values in that column.
  - Made the column `board_id` on table `custom_field_values` required. This step will fail if there are existing NULL values in that column.

*/
-- AlterTable
ALTER TABLE "attachments" ALTER COLUMN "board_id" SET NOT NULL;

-- AlterTable
ALTER TABLE "automation_runs" ALTER COLUMN "board_id" SET NOT NULL;

-- AlterTable
ALTER TABLE "card_assignees" ALTER COLUMN "board_id" SET NOT NULL;

-- AlterTable
ALTER TABLE "card_labels" ALTER COLUMN "board_id" SET NOT NULL;

-- AlterTable
ALTER TABLE "checklist_items" ALTER COLUMN "board_id" SET NOT NULL;

-- AlterTable
ALTER TABLE "comments" ALTER COLUMN "board_id" SET NOT NULL;

-- AlterTable
ALTER TABLE "custom_field_definitions" ALTER COLUMN "board_id" SET NOT NULL;

-- AlterTable
ALTER TABLE "custom_field_values" ALTER COLUMN "board_id" SET NOT NULL;
