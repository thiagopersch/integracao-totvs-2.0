ALTER TABLE "security_settings" ADD COLUMN "tbc_monitor_minutes" INTEGER NOT NULL DEFAULT 0;

CREATE TABLE "tbc_health_checks" (
    "id" TEXT NOT NULL,
    "tbc_id" TEXT NOT NULL,
    "ok" BOOLEAN NOT NULL,
    "error" TEXT,
    "duration_ms" INTEGER NOT NULL,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "tbc_health_checks_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "tbc_health_checks_tbc_id_created_at_idx" ON "tbc_health_checks"("tbc_id", "created_at");

ALTER TABLE "tbc_health_checks" ADD CONSTRAINT "tbc_health_checks_tbc_id_fkey" FOREIGN KEY ("tbc_id") REFERENCES "tbcs"("id") ON DELETE CASCADE ON UPDATE CASCADE;
