-- Security rules become per organization. The existing row (no organization) stays as the fallback.
ALTER TABLE "security_settings" ADD COLUMN "organization_id" TEXT;

CREATE UNIQUE INDEX "security_settings_organization_id_key" ON "security_settings"("organization_id");

ALTER TABLE "security_settings" ADD CONSTRAINT "security_settings_organization_id_fkey" FOREIGN KEY ("organization_id") REFERENCES "organizations"("id") ON DELETE CASCADE ON UPDATE CASCADE;
