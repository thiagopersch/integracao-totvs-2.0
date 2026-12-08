-- CreateTable
CREATE TABLE "rubeus_log_payloads" (
    "id" TEXT NOT NULL,
    "log_id" TEXT NOT NULL,
    "sent_enc" TEXT,
    "result_enc" TEXT,
    "sent_source" TEXT,
    "result_source" TEXT,
    "sent_size" INTEGER NOT NULL DEFAULT 0,
    "result_size" INTEGER NOT NULL DEFAULT 0,
    "sent_truncated" BOOLEAN NOT NULL DEFAULT false,
    "result_truncated" BOOLEAN NOT NULL DEFAULT false,
    "origin" TEXT NOT NULL DEFAULT 'MANUAL',
    "fetched_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "expires_at" TIMESTAMP(3) NOT NULL,
    "purged_at" TIMESTAMP(3),

    CONSTRAINT "rubeus_log_payloads_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "rubeus_log_payloads_log_id_key" ON "rubeus_log_payloads"("log_id");

-- CreateIndex
CREATE INDEX "rubeus_log_payloads_purged_at_expires_at_idx" ON "rubeus_log_payloads"("purged_at", "expires_at");

-- AddForeignKey
ALTER TABLE "rubeus_log_payloads" ADD CONSTRAINT "rubeus_log_payloads_log_id_fkey" FOREIGN KEY ("log_id") REFERENCES "rubeus_logs"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- Rubeus sends local (São Paulo) time, which used to be read in the server's zone (UTC). Recomputed from
-- the original text, so running it again changes nothing.
UPDATE "rubeus_logs"
SET "created_at_rubeus" = ((replace("row"->>'created_at', 'T', ' '))::timestamp AT TIME ZONE 'America/Sao_Paulo') AT TIME ZONE 'UTC'
WHERE "row"->>'created_at' ~ '^\d{4}-\d{2}-\d{2}[ T]\d{2}:\d{2}(:\d{2}(\.\d+)?)?$';
