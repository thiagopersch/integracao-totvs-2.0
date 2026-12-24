-- CreateTable
CREATE TABLE "security_settings" (
    "id" TEXT NOT NULL,
    "bcrypt_salt_rounds" INTEGER NOT NULL DEFAULT 12,
    "login_per_account_max_attempts" INTEGER NOT NULL DEFAULT 8,
    "login_per_account_window_minutes" INTEGER NOT NULL DEFAULT 15,
    "password_min_length" INTEGER NOT NULL DEFAULT 8,
    "updated_at" TIMESTAMP(3) NOT NULL,
    "updated_by_user_id" TEXT,

    CONSTRAINT "security_settings_pkey" PRIMARY KEY ("id")
);
