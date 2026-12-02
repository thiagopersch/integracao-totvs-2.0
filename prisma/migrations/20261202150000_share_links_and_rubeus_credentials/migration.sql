-- Share links (login-less, per client) and saved Rubeus accounts. Additive only: three new tables.

-- CreateTable
CREATE TABLE "client_share_links" (
    "id" TEXT NOT NULL,
    "organization_id" TEXT NOT NULL,
    "client_id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "public_id" TEXT NOT NULL,
    "token_hash" TEXT NOT NULL,
    "token_version" INTEGER NOT NULL DEFAULT 1,
    "features" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "config" JSONB NOT NULL DEFAULT '{}',
    "duration_preset" TEXT,
    "expires_at" TIMESTAMP(3),
    "is_active" BOOLEAN NOT NULL DEFAULT true,
    "revoked_at" TIMESTAMP(3),
    "revoked_by_id" TEXT,
    "pin_hash" TEXT,
    "pin_failed_count" INTEGER NOT NULL DEFAULT 0,
    "pin_locked_until" TIMESTAMP(3),
    "last_access_at" TIMESTAMP(3),
    "access_count" INTEGER NOT NULL DEFAULT 0,
    "created_by_id" TEXT NOT NULL,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,
    "deleted_at" TIMESTAMP(3),

    CONSTRAINT "client_share_links_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "client_share_link_accesses" (
    "id" TEXT NOT NULL,
    "link_id" TEXT NOT NULL,
    "organization_id" TEXT NOT NULL,
    "outcome" TEXT NOT NULL,
    "ip_hash" TEXT,
    "user_agent" TEXT,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "client_share_link_accesses_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "rubeus_credentials" (
    "id" TEXT NOT NULL,
    "organization_id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "email" TEXT NOT NULL,
    "password" TEXT NOT NULL,
    "is_active" BOOLEAN NOT NULL DEFAULT true,
    "last_checked_at" TIMESTAMP(3),
    "last_error" TEXT,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,
    "deleted_at" TIMESTAMP(3),

    CONSTRAINT "rubeus_credentials_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "client_share_links_public_id_key" ON "client_share_links"("public_id");

-- CreateIndex
CREATE UNIQUE INDEX "client_share_links_token_hash_key" ON "client_share_links"("token_hash");

-- CreateIndex
CREATE INDEX "client_share_links_organization_id_deleted_at_idx" ON "client_share_links"("organization_id", "deleted_at");

-- CreateIndex
CREATE INDEX "client_share_links_client_id_idx" ON "client_share_links"("client_id");

-- CreateIndex
CREATE INDEX "client_share_link_accesses_link_id_created_at_idx" ON "client_share_link_accesses"("link_id", "created_at");

-- CreateIndex
CREATE INDEX "client_share_link_accesses_organization_id_idx" ON "client_share_link_accesses"("organization_id");

-- CreateIndex
CREATE INDEX "rubeus_credentials_organization_id_deleted_at_idx" ON "rubeus_credentials"("organization_id", "deleted_at");

-- AddForeignKey
ALTER TABLE "client_share_links" ADD CONSTRAINT "client_share_links_organization_id_fkey" FOREIGN KEY ("organization_id") REFERENCES "organizations"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "client_share_links" ADD CONSTRAINT "client_share_links_client_id_fkey" FOREIGN KEY ("client_id") REFERENCES "clients"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "client_share_link_accesses" ADD CONSTRAINT "client_share_link_accesses_link_id_fkey" FOREIGN KEY ("link_id") REFERENCES "client_share_links"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "rubeus_credentials" ADD CONSTRAINT "rubeus_credentials_organization_id_fkey" FOREIGN KEY ("organization_id") REFERENCES "organizations"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
