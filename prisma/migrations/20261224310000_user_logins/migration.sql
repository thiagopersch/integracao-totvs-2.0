ALTER TABLE "users" ADD COLUMN "sessions_revoked_at" TIMESTAMP(3);

CREATE TABLE "user_logins" (
    "id" TEXT NOT NULL,
    "user_id" TEXT NOT NULL,
    "channel" TEXT NOT NULL,
    "user_agent" TEXT,
    "ip" TEXT,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "user_logins_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "user_logins_user_id_created_at_idx" ON "user_logins"("user_id", "created_at");

ALTER TABLE "user_logins" ADD CONSTRAINT "user_logins_user_id_fkey"
    FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;
