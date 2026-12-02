-- Additive only: nullable columns, one new table and indexes. Nothing is dropped or rewritten.

-- AlterTable
ALTER TABLE "analysts" ADD COLUMN "tax_rate" DOUBLE PRECISION;

-- AlterTable
ALTER TABLE "client_contracts" ADD COLUMN "monthly_value" DOUBLE PRECISION;

-- AlterTable
ALTER TABLE "soap_logs" ADD COLUMN "client_id" TEXT,
ADD COLUMN "tbc_id" TEXT,
ADD COLUMN "error_kind" TEXT;

-- CreateTable
CREATE TABLE "expenses" (
    "id" TEXT NOT NULL,
    "organization_id" TEXT NOT NULL,
    "category" TEXT NOT NULL,
    "description" TEXT NOT NULL,
    "amount" DOUBLE PRECISION NOT NULL,
    "period" TEXT NOT NULL,
    "client_id" TEXT,
    "project_id" TEXT,
    "created_by_id" TEXT,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,
    "deleted_at" TIMESTAMP(3),

    CONSTRAINT "expenses_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "expenses_organization_id_period_idx" ON "expenses"("organization_id", "period");

-- CreateIndex
CREATE INDEX "expenses_client_id_idx" ON "expenses"("client_id");

-- CreateIndex
CREATE INDEX "expenses_project_id_idx" ON "expenses"("project_id");

-- CreateIndex
CREATE INDEX "soap_logs_organization_id_client_id_created_at_idx" ON "soap_logs"("organization_id", "client_id", "created_at");

-- AddForeignKey
ALTER TABLE "expenses" ADD CONSTRAINT "expenses_organization_id_fkey" FOREIGN KEY ("organization_id") REFERENCES "organizations"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "expenses" ADD CONSTRAINT "expenses_client_id_fkey" FOREIGN KEY ("client_id") REFERENCES "clients"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "expenses" ADD CONSTRAINT "expenses_project_id_fkey" FOREIGN KEY ("project_id") REFERENCES "projects"("id") ON DELETE SET NULL ON UPDATE CASCADE;
