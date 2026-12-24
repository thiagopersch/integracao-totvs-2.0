ALTER TABLE "expenses" ADD COLUMN "approval" TEXT;
ALTER TABLE "expenses" ADD COLUMN "approved_by_id" TEXT;
ALTER TABLE "expenses" ADD COLUMN "approved_at" TIMESTAMP(3);
ALTER TABLE "security_settings" ADD COLUMN "expense_approval_enabled" BOOLEAN NOT NULL DEFAULT false;
ALTER TABLE "security_settings" ADD COLUMN "cnpj_lookup_enabled" BOOLEAN NOT NULL DEFAULT false;
