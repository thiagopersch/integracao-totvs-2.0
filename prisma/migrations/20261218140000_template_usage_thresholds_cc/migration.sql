-- AlterTable
ALTER TABLE "message_templates" ADD COLUMN     "cc_emails" TEXT[] DEFAULT ARRAY[]::TEXT[],
ADD COLUMN     "usage_thresholds" INTEGER[] DEFAULT ARRAY[]::INTEGER[];

-- CreateTable
CREATE TABLE "contract_usage_emails" (
    "id" TEXT NOT NULL,
    "organization_id" TEXT NOT NULL,
    "client_id" TEXT NOT NULL,
    "template_id" TEXT NOT NULL,
    "period" TEXT NOT NULL,
    "threshold" INTEGER NOT NULL,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "contract_usage_emails_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "contract_usage_emails_organization_id_idx" ON "contract_usage_emails"("organization_id");

-- CreateIndex
CREATE UNIQUE INDEX "contract_usage_emails_client_id_period_template_id_threshold_key" ON "contract_usage_emails"("client_id", "period", "template_id", "threshold");

-- AddForeignKey
ALTER TABLE "contract_usage_emails" ADD CONSTRAINT "contract_usage_emails_client_id_fkey" FOREIGN KEY ("client_id") REFERENCES "clients"("id") ON DELETE CASCADE ON UPDATE CASCADE;
