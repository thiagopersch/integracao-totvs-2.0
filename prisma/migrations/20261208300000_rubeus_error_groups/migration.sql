-- CreateEnum
CREATE TYPE "RubeusErrorStatus" AS ENUM ('NEW', 'ANALYSING', 'RESOLVED', 'IGNORED');

-- AlterTable
ALTER TABLE "rubeus_logs" ADD COLUMN     "error_group_id" TEXT;

-- CreateTable
CREATE TABLE "rubeus_error_groups" (
    "id" TEXT NOT NULL,
    "organization_id" TEXT NOT NULL,
    "client_id" TEXT NOT NULL,
    "fingerprint" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "categories_title" TEXT,
    "status" "RubeusErrorStatus" NOT NULL DEFAULT 'NEW',
    "first_seen_at" TIMESTAMP(3) NOT NULL,
    "last_seen_at" TIMESTAMP(3) NOT NULL,
    "resolved_at" TIMESTAMP(3),
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "rubeus_error_groups_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "rubeus_error_group_events" (
    "id" TEXT NOT NULL,
    "group_id" TEXT NOT NULL,
    "user_name" TEXT,
    "from_status" "RubeusErrorStatus",
    "to_status" "RubeusErrorStatus" NOT NULL,
    "note" TEXT,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "rubeus_error_group_events_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "rubeus_error_groups_organization_id_client_id_status_idx" ON "rubeus_error_groups"("organization_id", "client_id", "status");

-- CreateIndex
CREATE UNIQUE INDEX "rubeus_error_groups_client_id_fingerprint_key" ON "rubeus_error_groups"("client_id", "fingerprint");

-- CreateIndex
CREATE INDEX "rubeus_error_group_events_group_id_created_at_idx" ON "rubeus_error_group_events"("group_id", "created_at");

-- CreateIndex
CREATE INDEX "rubeus_logs_error_group_id_idx" ON "rubeus_logs"("error_group_id");

-- AddForeignKey
ALTER TABLE "rubeus_logs" ADD CONSTRAINT "rubeus_logs_error_group_id_fkey" FOREIGN KEY ("error_group_id") REFERENCES "rubeus_error_groups"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "rubeus_error_groups" ADD CONSTRAINT "rubeus_error_groups_organization_id_fkey" FOREIGN KEY ("organization_id") REFERENCES "organizations"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "rubeus_error_groups" ADD CONSTRAINT "rubeus_error_groups_client_id_fkey" FOREIGN KEY ("client_id") REFERENCES "clients"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "rubeus_error_group_events" ADD CONSTRAINT "rubeus_error_group_events_group_id_fkey" FOREIGN KEY ("group_id") REFERENCES "rubeus_error_groups"("id") ON DELETE CASCADE ON UPDATE CASCADE;

