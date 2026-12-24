
-- CreateTable
CREATE TABLE "client_requests" (
    "id" TEXT NOT NULL,
    "organization_id" TEXT NOT NULL,
    "client_id" TEXT NOT NULL,
    "link_id" TEXT,
    "title" TEXT NOT NULL,
    "description" TEXT NOT NULL,
    "author_name" TEXT NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'OPEN',
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "client_requests_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "client_request_messages" (
    "id" TEXT NOT NULL,
    "request_id" TEXT NOT NULL,
    "author_name" TEXT NOT NULL,
    "user_id" TEXT,
    "body" TEXT NOT NULL,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "client_request_messages_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "client_closing_decisions" (
    "id" TEXT NOT NULL,
    "organization_id" TEXT NOT NULL,
    "client_id" TEXT NOT NULL,
    "link_id" TEXT,
    "period" TEXT NOT NULL,
    "approved" BOOLEAN NOT NULL,
    "author_name" TEXT NOT NULL,
    "note" TEXT,
    "used_hours" DOUBLE PRECISION NOT NULL,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "client_closing_decisions_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "client_requests_organization_id_status_created_at_idx" ON "client_requests"("organization_id", "status", "created_at");

-- CreateIndex
CREATE INDEX "client_requests_client_id_created_at_idx" ON "client_requests"("client_id", "created_at");

-- CreateIndex
CREATE INDEX "client_request_messages_request_id_created_at_idx" ON "client_request_messages"("request_id", "created_at");

-- CreateIndex
CREATE INDEX "client_closing_decisions_client_id_period_idx" ON "client_closing_decisions"("client_id", "period");

-- CreateIndex
CREATE INDEX "client_closing_decisions_organization_id_idx" ON "client_closing_decisions"("organization_id");

-- AddForeignKey
ALTER TABLE "client_requests" ADD CONSTRAINT "client_requests_client_id_fkey" FOREIGN KEY ("client_id") REFERENCES "clients"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "client_request_messages" ADD CONSTRAINT "client_request_messages_request_id_fkey" FOREIGN KEY ("request_id") REFERENCES "client_requests"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "client_closing_decisions" ADD CONSTRAINT "client_closing_decisions_client_id_fkey" FOREIGN KEY ("client_id") REFERENCES "clients"("id") ON DELETE CASCADE ON UPDATE CASCADE;

