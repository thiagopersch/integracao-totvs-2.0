CREATE TABLE "user_two_factor" (
    "user_id" TEXT NOT NULL,
    "secret" TEXT,
    "enabled_at" TIMESTAMP(3),
    "last_step" INTEGER,
    "email_code_hash" TEXT,
    "email_code_expires_at" TIMESTAMP(3),
    "email_code_sent_at" TIMESTAMP(3),
    "email_code_attempts" INTEGER NOT NULL DEFAULT 0,
    "updated_at" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "user_two_factor_pkey" PRIMARY KEY ("user_id")
);

ALTER TABLE "user_two_factor" ADD CONSTRAINT "user_two_factor_user_id_fkey"
    FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "security_settings" ADD COLUMN "two_factor_enabled" BOOLEAN NOT NULL DEFAULT false;
ALTER TABLE "security_settings" ADD COLUMN "two_factor_required_admins" BOOLEAN NOT NULL DEFAULT false;
ALTER TABLE "security_settings" ADD COLUMN "two_factor_required_all" BOOLEAN NOT NULL DEFAULT false;
ALTER TABLE "security_settings" ADD COLUMN "two_factor_email_code_minutes" INTEGER NOT NULL DEFAULT 10;
