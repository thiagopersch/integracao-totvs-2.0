-- Repetir demanda: series rule + link from each generated demand.
CREATE TYPE "DemandRecurrenceFrequency" AS ENUM ('DAILY', 'WEEKLY', 'MONTHLY_NTH_WEEKDAY', 'YEARLY', 'WEEKDAYS', 'CUSTOM');

CREATE TABLE "demand_recurrences" (
    "id" TEXT NOT NULL,
    "organization_id" TEXT NOT NULL,
    "frequency" "DemandRecurrenceFrequency" NOT NULL,
    "weekdays" INTEGER[] DEFAULT ARRAY[]::INTEGER[],
    "start_date" TIMESTAMP(3) NOT NULL,
    "end_date" TIMESTAMP(3) NOT NULL,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "demand_recurrences_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "demand_recurrences_organization_id_idx" ON "demand_recurrences"("organization_id");

ALTER TABLE "demand_recurrences" ADD CONSTRAINT "demand_recurrences_organization_id_fkey" FOREIGN KEY ("organization_id") REFERENCES "organizations"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "demands" ADD COLUMN "recurrence_id" TEXT;

CREATE INDEX "demands_recurrence_id_date_idx" ON "demands"("recurrence_id", "date");

ALTER TABLE "demands" ADD CONSTRAINT "demands_recurrence_id_fkey" FOREIGN KEY ("recurrence_id") REFERENCES "demand_recurrences"("id") ON DELETE SET NULL ON UPDATE CASCADE;
