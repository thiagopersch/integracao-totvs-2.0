-- CreateEnum
CREATE TYPE "RecordAccessEntity" AS ENUM ('MESSAGE_TEMPLATE', 'REPORT_SCHEDULE', 'SHEET_SYNC', 'MAPEADOR_PROJETO', 'RUBEUS_CREDENTIAL', 'SHARE_LINK');

-- CreateTable
CREATE TABLE "record_accesses" (
    "id" TEXT NOT NULL,
    "organization_id" TEXT NOT NULL,
    "user_id" TEXT NOT NULL,
    "entity" "RecordAccessEntity" NOT NULL,
    "record_id" TEXT NOT NULL,
    "granted_by_user_id" TEXT,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "record_accesses_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "record_accesses_user_id_entity_record_id_key" ON "record_accesses"("user_id", "entity", "record_id");

-- CreateIndex
CREATE INDEX "record_accesses_entity_record_id_idx" ON "record_accesses"("entity", "record_id");

-- CreateIndex
CREATE INDEX "record_accesses_organization_id_entity_idx" ON "record_accesses"("organization_id", "entity");

-- AddForeignKey
ALTER TABLE "record_accesses" ADD CONSTRAINT "record_accesses_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;
