-- AlterTable
ALTER TABLE "security_settings" ADD COLUMN     "api_log_retention_days" INTEGER NOT NULL DEFAULT 0,
ADD COLUMN     "audit_log_retention_days" INTEGER NOT NULL DEFAULT 0,
ADD COLUMN     "email_log_retention_days" INTEGER NOT NULL DEFAULT 0,
ADD COLUMN     "inactivate_users_after_days" INTEGER NOT NULL DEFAULT 0,
ADD COLUMN     "notification_retention_days" INTEGER NOT NULL DEFAULT 0,
ADD COLUMN     "soap_log_retention_days" INTEGER NOT NULL DEFAULT 0;

-- AlterTable
ALTER TABLE "users" ADD COLUMN     "last_access_at" TIMESTAMP(3);

-- Accounts that existed before the tracking start counting now, so turning the inactivation on
-- does not disable people whose use was simply never recorded.
UPDATE "users" SET "last_access_at" = CURRENT_TIMESTAMP WHERE "last_access_at" IS NULL;
