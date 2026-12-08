-- CreateEnum
CREATE TYPE "RubeusSyncRunStatus" AS ENUM ('RUNNING', 'DONE', 'PARTIAL', 'FAILED');

-- CreateEnum
CREATE TYPE "RubeusSyncItemStatus" AS ENUM ('PENDING', 'RUNNING', 'DONE', 'FAILED', 'SKIPPED');

-- AlterTable
ALTER TABLE "clients" ADD COLUMN     "rubeus_routine_enabled" BOOLEAN NOT NULL DEFAULT true;

-- CreateTable
CREATE TABLE "rubeus_routine_settings" (
    "organization_id" TEXT NOT NULL,
    "credential_id" TEXT,
    "enabled" BOOLEAN NOT NULL DEFAULT false,
    "run_time" TEXT NOT NULL DEFAULT '08:00',
    "next_run_at" TIMESTAMP(3),
    "backfill_days" INTEGER NOT NULL DEFAULT 7,
    "max_details_per_client" INTEGER NOT NULL DEFAULT 30,
    "retention_days" INTEGER NOT NULL DEFAULT 30,
    "spike_min_errors" INTEGER NOT NULL DEFAULT 10,
    "spike_factor" DOUBLE PRECISION NOT NULL DEFAULT 2,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "rubeus_routine_settings_pkey" PRIMARY KEY ("organization_id")
);

-- CreateTable
CREATE TABLE "rubeus_sync_runs" (
    "id" TEXT NOT NULL,
    "organization_id" TEXT NOT NULL,
    "trigger" TEXT NOT NULL,
    "status" "RubeusSyncRunStatus" NOT NULL DEFAULT 'RUNNING',
    "created_by_id" TEXT,
    "max_details" INTEGER NOT NULL,
    "session_enc" TEXT,
    "error" TEXT,
    "error_kind" TEXT,
    "started_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,
    "finished_at" TIMESTAMP(3),

    CONSTRAINT "rubeus_sync_runs_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "rubeus_sync_items" (
    "id" TEXT NOT NULL,
    "run_id" TEXT NOT NULL,
    "client_id" TEXT NOT NULL,
    "status" "RubeusSyncItemStatus" NOT NULL DEFAULT 'PENDING',
    "attempts" INTEGER NOT NULL DEFAULT 0,
    "window_from" TIMESTAMP(3),
    "window_to" TIMESTAMP(3),
    "found" INTEGER NOT NULL DEFAULT 0,
    "new_logs" INTEGER NOT NULL DEFAULT 0,
    "details_fetched" INTEGER NOT NULL DEFAULT 0,
    "details_pending" INTEGER NOT NULL DEFAULT 0,
    "request_count" INTEGER NOT NULL DEFAULT 0,
    "error" TEXT,
    "error_kind" TEXT,
    "started_at" TIMESTAMP(3),
    "finished_at" TIMESTAMP(3),

    CONSTRAINT "rubeus_sync_items_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "rubeus_routine_settings_enabled_next_run_at_idx" ON "rubeus_routine_settings"("enabled", "next_run_at");

-- CreateIndex
CREATE INDEX "rubeus_sync_runs_organization_id_started_at_idx" ON "rubeus_sync_runs"("organization_id", "started_at");

-- CreateIndex
CREATE INDEX "rubeus_sync_runs_status_idx" ON "rubeus_sync_runs"("status");

-- CreateIndex
CREATE INDEX "rubeus_sync_items_client_id_status_finished_at_idx" ON "rubeus_sync_items"("client_id", "status", "finished_at");

-- CreateIndex
CREATE UNIQUE INDEX "rubeus_sync_items_run_id_client_id_key" ON "rubeus_sync_items"("run_id", "client_id");

-- AddForeignKey
ALTER TABLE "rubeus_routine_settings" ADD CONSTRAINT "rubeus_routine_settings_organization_id_fkey" FOREIGN KEY ("organization_id") REFERENCES "organizations"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "rubeus_routine_settings" ADD CONSTRAINT "rubeus_routine_settings_credential_id_fkey" FOREIGN KEY ("credential_id") REFERENCES "rubeus_credentials"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "rubeus_sync_runs" ADD CONSTRAINT "rubeus_sync_runs_organization_id_fkey" FOREIGN KEY ("organization_id") REFERENCES "organizations"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "rubeus_sync_items" ADD CONSTRAINT "rubeus_sync_items_run_id_fkey" FOREIGN KEY ("run_id") REFERENCES "rubeus_sync_runs"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "rubeus_sync_items" ADD CONSTRAINT "rubeus_sync_items_client_id_fkey" FOREIGN KEY ("client_id") REFERENCES "clients"("id") ON DELETE CASCADE ON UPDATE CASCADE;

