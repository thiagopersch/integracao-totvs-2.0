-- Riscos automáticos de projeto + data de entrada da tarefa na etapa.
CREATE TYPE "ProjectRiskSource" AS ENUM ('MANUAL', 'AUTO');

ALTER TABLE "project_risks" ADD COLUMN "source" "ProjectRiskSource" NOT NULL DEFAULT 'MANUAL';
ALTER TABLE "project_risks" ADD COLUMN "auto_key" TEXT;
ALTER TABLE "project_risks" ADD COLUMN "task_id" TEXT;
ALTER TABLE "project_risks" ADD COLUMN "notified_at" TIMESTAMP(3);
CREATE UNIQUE INDEX "project_risks_project_id_auto_key_key" ON "project_risks"("project_id", "auto_key");

ALTER TABLE "project_tasks" ADD COLUMN "stage_changed_at" TIMESTAMP(3);
-- Existing tasks: best estimate of when they entered their stage is their last update.
UPDATE "project_tasks" SET "stage_changed_at" = "updated_at" WHERE "stage_changed_at" IS NULL;
