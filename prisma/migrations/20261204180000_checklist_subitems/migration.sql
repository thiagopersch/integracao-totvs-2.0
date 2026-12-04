-- AlterTable
ALTER TABLE "project_task_checklist_items" ADD COLUMN "parent_id" TEXT;

-- CreateIndex
CREATE INDEX "project_task_checklist_items_parent_id_idx" ON "project_task_checklist_items"("parent_id");

-- AddForeignKey
ALTER TABLE "project_task_checklist_items" ADD CONSTRAINT "project_task_checklist_items_parent_id_fkey" FOREIGN KEY ("parent_id") REFERENCES "project_task_checklist_items"("id") ON DELETE CASCADE ON UPDATE CASCADE;
