-- CreateTable
CREATE TABLE "ai_assistant_configs" (
    "id" TEXT NOT NULL,
    "organization_id" TEXT NOT NULL,
    "provider" "AiProvider" NOT NULL,
    "model" TEXT NOT NULL,
    "api_key" TEXT NOT NULL,
    "is_active" BOOLEAN NOT NULL DEFAULT true,
    "priority" INTEGER NOT NULL DEFAULT 0,
    "timeout_seconds" INTEGER NOT NULL DEFAULT 120,
    "retry_attempts" INTEGER NOT NULL DEFAULT 3,
    "last_checked_at" TIMESTAMP(3),
    "last_error" TEXT,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "ai_assistant_configs_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "ai_assistant_configs_organization_id_priority_idx" ON "ai_assistant_configs"("organization_id", "priority");

-- AddForeignKey
ALTER TABLE "ai_assistant_configs" ADD CONSTRAINT "ai_assistant_configs_organization_id_fkey" FOREIGN KEY ("organization_id") REFERENCES "organizations"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- Copy the existing single-row settings (keys are copied still encrypted). Additive: "ai_settings" stays as it is.
-- 1) the primary assistant
INSERT INTO "ai_assistant_configs" ("id", "organization_id", "provider", "model", "api_key", "is_active", "priority", "timeout_seconds", "retry_attempts", "created_at", "updated_at")
SELECT gen_random_uuid()::text, "organization_id", "provider", "model", "api_key", "enabled", 0, "timeout_seconds", "retry_attempts", "created_at", CURRENT_TIMESTAMP
FROM "ai_settings";

-- 2) the backup model of the same provider (same key)
INSERT INTO "ai_assistant_configs" ("id", "organization_id", "provider", "model", "api_key", "is_active", "priority", "timeout_seconds", "retry_attempts", "created_at", "updated_at")
SELECT gen_random_uuid()::text, "organization_id", "provider", "fallback_model", "api_key", "enabled", 1, "timeout_seconds", "retry_attempts", "created_at", CURRENT_TIMESTAMP
FROM "ai_settings"
WHERE "fallback_model" IS NOT NULL AND "fallback_model" <> '' AND "fallback_model" <> "model";

-- 3) the backup provider (its own key)
INSERT INTO "ai_assistant_configs" ("id", "organization_id", "provider", "model", "api_key", "is_active", "priority", "timeout_seconds", "retry_attempts", "created_at", "updated_at")
SELECT gen_random_uuid()::text, "organization_id", "fallback_provider", "fallback_provider_model", "fallback_api_key", "enabled", 2, "timeout_seconds", "retry_attempts", "created_at", CURRENT_TIMESTAMP
FROM "ai_settings"
WHERE "fallback_provider" IS NOT NULL AND "fallback_provider" <> "provider"
  AND "fallback_provider_model" IS NOT NULL AND "fallback_provider_model" <> ''
  AND "fallback_api_key" IS NOT NULL;
