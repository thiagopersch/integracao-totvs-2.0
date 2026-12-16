ALTER TABLE "ai_settings"
  ADD COLUMN "retry_attempts" INTEGER NOT NULL DEFAULT 3,
  ADD COLUMN "fallback_model" TEXT,
  ADD COLUMN "fallback_provider" "AiProvider",
  ADD COLUMN "fallback_provider_model" TEXT,
  ADD COLUMN "fallback_api_key" TEXT;
