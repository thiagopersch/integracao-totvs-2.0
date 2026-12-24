-- AlterTable
ALTER TABLE "security_settings" ADD COLUMN     "change_password_max_attempts" INTEGER NOT NULL DEFAULT 5,
ADD COLUMN     "change_password_window_minutes" INTEGER NOT NULL DEFAULT 15,
ADD COLUMN     "changed_email_body" TEXT,
ADD COLUMN     "changed_email_subject" TEXT,
ADD COLUMN     "forgot_password_enabled" BOOLEAN NOT NULL DEFAULT true,
ADD COLUMN     "login_per_ip_max_attempts" INTEGER NOT NULL DEFAULT 10,
ADD COLUMN     "login_per_ip_window_minutes" INTEGER NOT NULL DEFAULT 15,
ADD COLUMN     "mobile_token_days" INTEGER NOT NULL DEFAULT 30,
ADD COLUMN     "password_expiry_days" INTEGER NOT NULL DEFAULT 0,
ADD COLUMN     "password_history_count" INTEGER NOT NULL DEFAULT 0,
ADD COLUMN     "rate_limit_anonymous_per_minute" INTEGER NOT NULL DEFAULT 100,
ADD COLUMN     "rate_limit_route_data_per_minute" INTEGER NOT NULL DEFAULT 600,
ADD COLUMN     "rate_limit_share_per_minute" INTEGER NOT NULL DEFAULT 240,
ADD COLUMN     "rate_limit_user_per_minute" INTEGER NOT NULL DEFAULT 300,
ADD COLUMN     "reset_cooldown_seconds" INTEGER NOT NULL DEFAULT 60,
ADD COLUMN     "reset_disconnect_google" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN     "reset_email_body" TEXT,
ADD COLUMN     "reset_email_subject" TEXT,
ADD COLUMN     "reset_max_per_email_per_hour" INTEGER NOT NULL DEFAULT 3,
ADD COLUMN     "reset_max_per_ip_per_hour" INTEGER NOT NULL DEFAULT 10,
ADD COLUMN     "reset_notify_on_change" BOOLEAN NOT NULL DEFAULT true,
ADD COLUMN     "reset_token_ttl_minutes" INTEGER NOT NULL DEFAULT 5,
ADD COLUMN     "session_idle_hours" INTEGER NOT NULL DEFAULT 168,
ADD COLUMN     "share_pin_lock_minutes" INTEGER NOT NULL DEFAULT 15;

-- CreateTable
CREATE TABLE "password_reset_tokens" (
    "id" TEXT NOT NULL,
    "user_id" TEXT NOT NULL,
    "token_hash" TEXT NOT NULL,
    "expires_at" TIMESTAMP(3) NOT NULL,
    "used_at" TIMESTAMP(3),
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "password_reset_tokens_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "password_history" (
    "id" TEXT NOT NULL,
    "user_id" TEXT NOT NULL,
    "hash" TEXT NOT NULL,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "password_history_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "password_reset_tokens_token_hash_key" ON "password_reset_tokens"("token_hash");

-- CreateIndex
CREATE INDEX "password_reset_tokens_user_id_idx" ON "password_reset_tokens"("user_id");

-- CreateIndex
CREATE INDEX "password_history_user_id_created_at_idx" ON "password_history"("user_id", "created_at");

-- AddForeignKey
ALTER TABLE "password_reset_tokens" ADD CONSTRAINT "password_reset_tokens_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "password_history" ADD CONSTRAINT "password_history_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;
