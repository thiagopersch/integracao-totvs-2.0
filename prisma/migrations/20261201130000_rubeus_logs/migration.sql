-- Logs do Inscrições e Matrículas (Rubeus) salvos por cliente.
CREATE TABLE "rubeus_logs" (
    "id" TEXT NOT NULL,
    "organization_id" TEXT NOT NULL,
    "client_id" TEXT NOT NULL,
    "rubeus_log_id" INTEGER NOT NULL,
    "portal_id" INTEGER,
    "portal_title" TEXT,
    "selective_process_id" INTEGER,
    "categories_id" TEXT,
    "categories_title" TEXT,
    "log_type_id" INTEGER,
    "duration" INTEGER,
    "description" TEXT,
    "person_name" TEXT,
    "created_at_rubeus" TIMESTAMP(3),
    "row" JSONB NOT NULL,
    "detail" JSONB,
    "synced_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "rubeus_logs_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "rubeus_logs_client_id_rubeus_log_id_key" ON "rubeus_logs"("client_id", "rubeus_log_id");
CREATE INDEX "rubeus_logs_client_id_created_at_rubeus_idx" ON "rubeus_logs"("client_id", "created_at_rubeus");
CREATE INDEX "rubeus_logs_organization_id_idx" ON "rubeus_logs"("organization_id");

ALTER TABLE "rubeus_logs" ADD CONSTRAINT "rubeus_logs_organization_id_fkey" FOREIGN KEY ("organization_id") REFERENCES "organizations"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "rubeus_logs" ADD CONSTRAINT "rubeus_logs_client_id_fkey" FOREIGN KEY ("client_id") REFERENCES "clients"("id") ON DELETE CASCADE ON UPDATE CASCADE;
