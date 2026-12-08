-- CreateTable
CREATE TABLE "client_error_alerts" (
    "id" TEXT NOT NULL,
    "organization_id" TEXT NOT NULL,
    "client_id" TEXT NOT NULL,
    "day" TEXT NOT NULL,
    "errors" INTEGER NOT NULL,
    "average" DOUBLE PRECISION NOT NULL,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "client_error_alerts_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "client_error_alerts_client_id_day_key" ON "client_error_alerts"("client_id", "day");

-- AddForeignKey
ALTER TABLE "client_error_alerts" ADD CONSTRAINT "client_error_alerts_organization_id_fkey" FOREIGN KEY ("organization_id") REFERENCES "organizations"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "client_error_alerts" ADD CONSTRAINT "client_error_alerts_client_id_fkey" FOREIGN KEY ("client_id") REFERENCES "clients"("id") ON DELETE CASCADE ON UPDATE CASCADE;

