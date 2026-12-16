-- AlterTable
ALTER TABLE "audit_logs" ADD COLUMN     "client_id" TEXT;

-- AlterTable
ALTER TABLE "demand_report_schedules" ADD COLUMN     "created_by_user_id" TEXT;

-- AlterTable
ALTER TABLE "demand_sheet_syncs" ADD COLUMN     "created_by_user_id" TEXT;

-- AlterTable
ALTER TABLE "email_logs" ADD COLUMN     "client_id" TEXT;

-- AlterTable
ALTER TABLE "mapeador_projetos" ADD COLUMN     "created_by_user_id" TEXT;

-- AlterTable
ALTER TABLE "message_templates" ADD COLUMN     "created_by_user_id" TEXT;

-- AlterTable
ALTER TABLE "rubeus_credentials" ADD COLUMN     "user_id" TEXT;

-- CreateTable
CREATE TABLE "user_branches" (
    "user_id" TEXT NOT NULL,
    "branch_id" TEXT NOT NULL,

    CONSTRAINT "user_branches_pkey" PRIMARY KEY ("user_id","branch_id")
);

-- CreateTable
CREATE TABLE "user_calendars" (
    "id" TEXT NOT NULL,
    "user_id" TEXT NOT NULL,
    "organization_id" TEXT NOT NULL,
    "calendar_id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "user_calendars_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "user_branches_branch_id_idx" ON "user_branches"("branch_id");

-- CreateIndex
CREATE INDEX "user_calendars_organization_id_idx" ON "user_calendars"("organization_id");

-- CreateIndex
CREATE UNIQUE INDEX "user_calendars_user_id_calendar_id_key" ON "user_calendars"("user_id", "calendar_id");

-- CreateIndex
CREATE INDEX "audit_logs_organization_id_client_id_created_at_idx" ON "audit_logs"("organization_id", "client_id", "created_at");

-- CreateIndex
CREATE INDEX "demand_report_schedules_created_by_user_id_idx" ON "demand_report_schedules"("created_by_user_id");

-- CreateIndex
CREATE INDEX "demand_sheet_syncs_created_by_user_id_idx" ON "demand_sheet_syncs"("created_by_user_id");

-- CreateIndex
CREATE INDEX "email_logs_organization_id_client_id_created_at_idx" ON "email_logs"("organization_id", "client_id", "created_at");

-- CreateIndex
CREATE INDEX "mapeador_projetos_created_by_user_id_idx" ON "mapeador_projetos"("created_by_user_id");

-- CreateIndex
CREATE INDEX "message_templates_created_by_user_id_idx" ON "message_templates"("created_by_user_id");

-- CreateIndex
CREATE INDEX "rubeus_credentials_user_id_idx" ON "rubeus_credentials"("user_id");

-- AddForeignKey
ALTER TABLE "user_branches" ADD CONSTRAINT "user_branches_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "user_branches" ADD CONSTRAINT "user_branches_branch_id_fkey" FOREIGN KEY ("branch_id") REFERENCES "branches"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "user_calendars" ADD CONSTRAINT "user_calendars_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "user_calendars" ADD CONSTRAINT "user_calendars_organization_id_fkey" FOREIGN KEY ("organization_id") REFERENCES "organizations"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "message_templates" ADD CONSTRAINT "message_templates_created_by_user_id_fkey" FOREIGN KEY ("created_by_user_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "mapeador_projetos" ADD CONSTRAINT "mapeador_projetos_created_by_user_id_fkey" FOREIGN KEY ("created_by_user_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "demand_report_schedules" ADD CONSTRAINT "demand_report_schedules_created_by_user_id_fkey" FOREIGN KEY ("created_by_user_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "demand_sheet_syncs" ADD CONSTRAINT "demand_sheet_syncs_created_by_user_id_fkey" FOREIGN KEY ("created_by_user_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "rubeus_credentials" ADD CONSTRAINT "rubeus_credentials_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;


-- Backfill: tie existing audit rows to their client when the payload says which one
-- (only ids that exist in "clients"; anything else stays null = visible to the author and admins).
UPDATE "audit_logs" a
SET "client_id" = c."id"
FROM "clients" c
WHERE a."client_id" IS NULL
  AND c."id" = COALESCE(a."new_data"->>'clientId', a."old_data"->>'clientId');

UPDATE "audit_logs" a
SET "client_id" = c."id"
FROM "clients" c
WHERE a."client_id" IS NULL
  AND a."entity" = 'Client'
  AND c."id" = a."entity_id";
