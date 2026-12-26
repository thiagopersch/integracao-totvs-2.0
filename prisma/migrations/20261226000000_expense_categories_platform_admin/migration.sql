ALTER TYPE "MessageTemplateEvent" ADD VALUE IF NOT EXISTS 'PASSWORD_RESET';
ALTER TYPE "MessageTemplateEvent" ADD VALUE IF NOT EXISTS 'PASSWORD_CHANGED';

ALTER TABLE "users" ADD COLUMN "is_platform_admin" BOOLEAN NOT NULL DEFAULT false;

ALTER TABLE "expenses" ADD COLUMN "supplier" TEXT,
  ADD COLUMN "notes" TEXT,
  ADD COLUMN "due_date" TEXT,
  ADD COLUMN "paid_at" TEXT;

CREATE TABLE "expense_categories" (
    "id" TEXT NOT NULL,
    "organization_id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "description" TEXT,
    "color" TEXT NOT NULL DEFAULT '#6366f1',
    "status" BOOLEAN NOT NULL DEFAULT true,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "deleted_at" TIMESTAMP(3),

    CONSTRAINT "expense_categories_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "expense_categories_organization_id_name_key" ON "expense_categories"("organization_id", "name");
ALTER TABLE "expense_categories" ADD CONSTRAINT "expense_categories_organization_id_fkey" FOREIGN KEY ("organization_id") REFERENCES "organizations"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- The categories already typed on expenses become the first records.
INSERT INTO "expense_categories" ("id", "organization_id", "name")
SELECT gen_random_uuid()::text, "organization_id", "category"
FROM "expenses" WHERE "deleted_at" IS NULL
GROUP BY "organization_id", "category";

ALTER TABLE "security_settings" ADD COLUMN "reset_template_id" TEXT,
  ADD COLUMN "changed_template_id" TEXT;
ALTER TABLE "security_settings" ADD CONSTRAINT "security_settings_reset_template_id_fkey" FOREIGN KEY ("reset_template_id") REFERENCES "message_templates"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "security_settings" ADD CONSTRAINT "security_settings_changed_template_id_fkey" FOREIGN KEY ("changed_template_id") REFERENCES "message_templates"("id") ON DELETE SET NULL ON UPDATE CASCADE;
