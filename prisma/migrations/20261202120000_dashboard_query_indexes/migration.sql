-- Additive only: indexes that match how the dashboard insights filter (organization + date range, and
-- integration / client). Nothing is dropped or rewritten. The old SOAP rows are filled by
-- scripts/backfill-soap-log-context.ts (batched, idempotent) — not here, so this stays instant.

-- CreateIndex
CREATE INDEX "backup_runs_organization_id_started_at_idx" ON "backup_runs"("organization_id", "started_at");

-- CreateIndex
CREATE INDEX "api_logs_organization_id_integration_created_at_idx" ON "api_logs"("organization_id", "integration", "created_at");

-- CreateIndex
CREATE INDEX "rubeus_generations_organization_id_client_id_created_at_idx" ON "rubeus_generations"("organization_id", "client_id", "created_at");

-- CreateIndex
CREATE INDEX "rubeus_logs_organization_id_client_id_created_at_rubeus_idx" ON "rubeus_logs"("organization_id", "client_id", "created_at_rubeus");
