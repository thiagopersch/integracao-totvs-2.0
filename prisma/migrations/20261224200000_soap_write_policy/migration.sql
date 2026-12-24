-- AlterTable
ALTER TABLE "security_settings" ADD COLUMN     "soap_confirm_writes" BOOLEAN NOT NULL DEFAULT true,
ADD COLUMN     "soap_write_requires_permission" BOOLEAN NOT NULL DEFAULT false;
