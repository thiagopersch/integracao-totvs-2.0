-- Performance audit 2026-12-12: indexes for every foreign key that had none (Postgres does not
-- index FKs by itself; joins, cascades and "by user" filters scanned the whole table) and trigram
-- indexes for the TOTVS dictionary search (ILIKE %term% over ~136k rows). Additive only.
CREATE EXTENSION IF NOT EXISTS pg_trgm;

-- CreateIndex
CREATE INDEX IF NOT EXISTS "attachments_uploaded_by_id_idx" ON "attachments"("uploaded_by_id");

-- CreateIndex
CREATE INDEX IF NOT EXISTS "backups_organization_id_idx" ON "backups"("organization_id");

-- CreateIndex
CREATE INDEX IF NOT EXISTS "backups_restored_by_user_id_idx" ON "backups"("restored_by_user_id");

-- CreateIndex
CREATE INDEX IF NOT EXISTS "calendar_event_links_created_by_user_id_idx" ON "calendar_event_links"("created_by_user_id");

-- CreateIndex
CREATE INDEX IF NOT EXISTS "client_error_alerts_organization_id_idx" ON "client_error_alerts"("organization_id");

-- CreateIndex
CREATE INDEX IF NOT EXISTS "client_notes_organization_id_idx" ON "client_notes"("organization_id");

-- CreateIndex
CREATE INDEX IF NOT EXISTS "comments_user_id_idx" ON "comments"("user_id");

-- CreateIndex
CREATE INDEX IF NOT EXISTS "comments_parent_id_idx" ON "comments"("parent_id");

-- CreateIndex
CREATE INDEX IF NOT EXISTS "contract_usage_alerts_organization_id_idx" ON "contract_usage_alerts"("organization_id");

-- CreateIndex
CREATE INDEX IF NOT EXISTS "demand_report_schedules_template_id_idx" ON "demand_report_schedules"("template_id");

-- CreateIndex
CREATE INDEX IF NOT EXISTS "ficha_automation_runs_user_id_idx" ON "ficha_automation_runs"("user_id");

-- CreateIndex
CREATE INDEX IF NOT EXISTS "filters_client_id_idx" ON "filters"("client_id");

-- CreateIndex
CREATE INDEX IF NOT EXISTS "filters_last_backup_by_user_id_idx" ON "filters"("last_backup_by_user_id");

-- CreateIndex
CREATE INDEX IF NOT EXISTS "filters_schedule_category_id_idx" ON "filters"("schedule_category_id");

-- CreateIndex
CREATE INDEX IF NOT EXISTS "mapeador_projetos_cliente_id_idx" ON "mapeador_projetos"("cliente_id");

-- CreateIndex
CREATE INDEX IF NOT EXISTS "notifications_organization_id_idx" ON "notifications"("organization_id");

-- CreateIndex
CREATE INDEX IF NOT EXISTS "project_risks_owner_id_idx" ON "project_risks"("owner_id");

-- CreateIndex
CREATE INDEX IF NOT EXISTS "project_task_comments_user_id_idx" ON "project_task_comments"("user_id");

-- CreateIndex
CREATE INDEX IF NOT EXISTS "project_task_due_alerts_organization_id_idx" ON "project_task_due_alerts"("organization_id");

-- CreateIndex
CREATE INDEX IF NOT EXISTS "role_permissions_permission_id_idx" ON "role_permissions"("permission_id");

-- CreateIndex
CREATE INDEX IF NOT EXISTS "rubeus_generations_user_id_idx" ON "rubeus_generations"("user_id");

-- CreateIndex
CREATE INDEX IF NOT EXISTS "rubeus_routine_settings_credential_id_idx" ON "rubeus_routine_settings"("credential_id");

-- CreateIndex
CREATE INDEX IF NOT EXISTS "soap_endpoint_methods_endpoint_type_id_sort_order_idx" ON "soap_endpoint_methods"("endpoint_type_id", "sort_order");

-- CreateIndex
CREATE INDEX IF NOT EXISTS "soap_favorites_user_id_idx" ON "soap_favorites"("user_id");

-- CreateIndex
CREATE INDEX IF NOT EXISTS "soap_logs_endpoint_type_id_idx" ON "soap_logs"("endpoint_type_id");

-- CreateIndex
CREATE INDEX IF NOT EXISTS "soap_logs_method_id_idx" ON "soap_logs"("method_id");

-- CreateIndex
CREATE INDEX IF NOT EXISTS "soap_templates_user_id_idx" ON "soap_templates"("user_id");

-- CreateIndex
CREATE INDEX IF NOT EXISTS "tbc_checklists_organization_id_idx" ON "tbc_checklists"("organization_id");

-- CreateIndex
CREATE INDEX IF NOT EXISTS "totvs_dictionary_columns_column_idx" ON "totvs_dictionary_columns"("column");

-- CreateIndex
CREATE INDEX IF NOT EXISTS "totvs_dictionary_columns_table_trgm_idx" ON "totvs_dictionary_columns" USING GIN ("table" gin_trgm_ops);

-- CreateIndex
CREATE INDEX IF NOT EXISTS "totvs_dictionary_columns_column_trgm_idx" ON "totvs_dictionary_columns" USING GIN ("column" gin_trgm_ops);

-- CreateIndex
CREATE INDEX IF NOT EXISTS "totvs_dictionary_columns_description_trgm_idx" ON "totvs_dictionary_columns" USING GIN ("description" gin_trgm_ops);

-- CreateIndex
CREATE INDEX IF NOT EXISTS "user_roles_role_id_idx" ON "user_roles"("role_id");

