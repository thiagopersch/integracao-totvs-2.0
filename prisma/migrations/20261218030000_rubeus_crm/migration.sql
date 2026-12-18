-- CreateEnum
CREATE TYPE "RubeusCrmChannelAction" AS ENUM ('CREATE', 'UPDATE', 'REVEAL', 'REVEAL_DENIED', 'DELETE');

-- CreateEnum
CREATE TYPE "RubeusCrmSearchMode" AS ENUM ('SEARCH', 'CONTACT', 'EVENTS', 'OPPORTUNITY', 'REQUEST');

-- CreateTable
CREATE TABLE "rubeus_crm_channels" (
    "id" TEXT NOT NULL,
    "organization_id" TEXT NOT NULL,
    "client_id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "origem" INTEGER NOT NULL,
    "token" TEXT NOT NULL,
    "token_last4" TEXT NOT NULL,
    "is_active" BOOLEAN NOT NULL DEFAULT true,
    "created_by_id" TEXT,
    "created_by_name" TEXT,
    "updated_by_id" TEXT,
    "updated_by_name" TEXT,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "deleted_at" TIMESTAMP(3),

    CONSTRAINT "rubeus_crm_channels_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "rubeus_crm_channel_accesses" (
    "id" TEXT NOT NULL,
    "organization_id" TEXT NOT NULL,
    "channel_id" TEXT NOT NULL,
    "user_id" TEXT,
    "user_name" TEXT NOT NULL,
    "action" "RubeusCrmChannelAction" NOT NULL,
    "ip" TEXT,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "rubeus_crm_channel_accesses_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "rubeus_crm_searches" (
    "id" TEXT NOT NULL,
    "organization_id" TEXT NOT NULL,
    "client_id" TEXT NOT NULL,
    "channel_id" TEXT,
    "user_id" TEXT,
    "user_name" TEXT NOT NULL,
    "mode" "RubeusCrmSearchMode" NOT NULL,
    "criteria" JSONB NOT NULL,
    "result_count" INTEGER,
    "success" BOOLEAN NOT NULL DEFAULT true,
    "error_kind" TEXT,
    "duration_ms" INTEGER,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "rubeus_crm_searches_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "rubeus_crm_channels_organization_id_client_id_deleted_at_idx" ON "rubeus_crm_channels"("organization_id", "client_id", "deleted_at");

-- CreateIndex
CREATE UNIQUE INDEX "rubeus_crm_channels_client_id_origem_key" ON "rubeus_crm_channels"("client_id", "origem");

-- CreateIndex
CREATE INDEX "rubeus_crm_channel_accesses_channel_id_created_at_idx" ON "rubeus_crm_channel_accesses"("channel_id", "created_at");

-- CreateIndex
CREATE INDEX "rubeus_crm_channel_accesses_organization_id_created_at_idx" ON "rubeus_crm_channel_accesses"("organization_id", "created_at");

-- CreateIndex
CREATE INDEX "rubeus_crm_searches_organization_id_created_at_idx" ON "rubeus_crm_searches"("organization_id", "created_at");

-- CreateIndex
CREATE INDEX "rubeus_crm_searches_client_id_created_at_idx" ON "rubeus_crm_searches"("client_id", "created_at");

-- CreateIndex
CREATE INDEX "rubeus_crm_searches_user_id_created_at_idx" ON "rubeus_crm_searches"("user_id", "created_at");

-- AddForeignKey
ALTER TABLE "rubeus_crm_channels" ADD CONSTRAINT "rubeus_crm_channels_organization_id_fkey" FOREIGN KEY ("organization_id") REFERENCES "organizations"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "rubeus_crm_channels" ADD CONSTRAINT "rubeus_crm_channels_client_id_fkey" FOREIGN KEY ("client_id") REFERENCES "clients"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "rubeus_crm_channel_accesses" ADD CONSTRAINT "rubeus_crm_channel_accesses_channel_id_fkey" FOREIGN KEY ("channel_id") REFERENCES "rubeus_crm_channels"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "rubeus_crm_searches" ADD CONSTRAINT "rubeus_crm_searches_organization_id_fkey" FOREIGN KEY ("organization_id") REFERENCES "organizations"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "rubeus_crm_searches" ADD CONSTRAINT "rubeus_crm_searches_client_id_fkey" FOREIGN KEY ("client_id") REFERENCES "clients"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "rubeus_crm_searches" ADD CONSTRAINT "rubeus_crm_searches_channel_id_fkey" FOREIGN KEY ("channel_id") REFERENCES "rubeus_crm_channels"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "rubeus_crm_searches" ADD CONSTRAINT "rubeus_crm_searches_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;
