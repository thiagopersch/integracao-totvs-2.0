CREATE TABLE "branch_crms" (
    "id" TEXT NOT NULL,
    "organization_id" TEXT NOT NULL,
    "branch_id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "link" TEXT NOT NULL,
    "status" BOOLEAN NOT NULL DEFAULT true,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "branch_crms_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "branch_crms_branch_id_idx" ON "branch_crms"("branch_id");

ALTER TABLE "branch_crms" ADD CONSTRAINT "branch_crms_branch_id_fkey" FOREIGN KEY ("branch_id") REFERENCES "branches"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "rubeus_crm_channels" ADD COLUMN "crm_id" TEXT;

ALTER TABLE "rubeus_crm_channels" ADD CONSTRAINT "rubeus_crm_channels_crm_id_fkey" FOREIGN KEY ("crm_id") REFERENCES "branch_crms"("id") ON DELETE SET NULL ON UPDATE CASCADE;

ALTER TABLE "rubeus_logs" ADD COLUMN "crm_key" TEXT NOT NULL DEFAULT '';

DROP INDEX "rubeus_logs_client_id_rubeus_log_id_key";

CREATE UNIQUE INDEX "rubeus_logs_client_id_crm_key_rubeus_log_id_key" ON "rubeus_logs"("client_id", "crm_key", "rubeus_log_id");
