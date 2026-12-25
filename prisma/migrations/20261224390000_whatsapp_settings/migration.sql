CREATE TABLE "whatsapp_settings" (
    "id" TEXT NOT NULL,
    "organization_id" TEXT NOT NULL,
    "enabled" BOOLEAN NOT NULL DEFAULT false,
    "phone_number_id" TEXT NOT NULL,
    "access_token" TEXT NOT NULL,
    "template_name" TEXT,
    "template_language" TEXT NOT NULL DEFAULT 'pt_BR',
    "send_to_client" BOOLEAN NOT NULL DEFAULT false,
    "alert_phone" TEXT,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "whatsapp_settings_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "whatsapp_settings_organization_id_key" ON "whatsapp_settings"("organization_id");

ALTER TABLE "whatsapp_settings" ADD CONSTRAINT "whatsapp_settings_organization_id_fkey" FOREIGN KEY ("organization_id") REFERENCES "organizations"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
