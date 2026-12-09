-- CreateEnum
CREATE TYPE "AiInstructionUsage" AS ENUM ('GENERAL', 'ASSISTANT', 'SQL_DOCS', 'WEB_SEARCH');

-- CreateTable
CREATE TABLE "ai_instructions" (
    "id" TEXT NOT NULL,
    "organization_id" TEXT NOT NULL,
    "key" TEXT,
    "title" TEXT NOT NULL,
    "content" TEXT NOT NULL,
    "usage" "AiInstructionUsage" NOT NULL,
    "position" INTEGER NOT NULL DEFAULT 0,
    "status" BOOLEAN NOT NULL DEFAULT true,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,
    "deleted_at" TIMESTAMP(3),

    CONSTRAINT "ai_instructions_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "ai_instructions_organization_id_usage_status_idx" ON "ai_instructions"("organization_id", "usage", "status");

-- CreateIndex
CREATE UNIQUE INDEX "ai_instructions_organization_id_key_key" ON "ai_instructions"("organization_id", "key");

-- AddForeignKey
ALTER TABLE "ai_instructions" ADD CONSTRAINT "ai_instructions_organization_id_fkey" FOREIGN KEY ("organization_id") REFERENCES "organizations"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- The single free-text instruction of each organization (ai_settings.instructions) becomes a custom
-- instruction. The column stays (additive migration) but is no longer read.
INSERT INTO "ai_instructions" ("id", "organization_id", "title", "content", "usage", "position", "updated_at")
SELECT gen_random_uuid()::text, "organization_id", 'Instruções da organização', btrim("instructions"), 'GENERAL', 100, CURRENT_TIMESTAMP
FROM "ai_settings"
WHERE "instructions" IS NOT NULL AND btrim("instructions") <> '';
