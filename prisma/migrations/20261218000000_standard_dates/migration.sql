-- Standard dates: created_at / updated_at / deleted_at where a table lacked them. Additive only; existing rows get the migration time.

ALTER TABLE "soap_endpoint_types"
  ADD COLUMN "deleted_at" TIMESTAMP(3) NULL;

ALTER TABLE "soap_endpoint_methods"
  ADD COLUMN "deleted_at" TIMESTAMP(3) NULL;

ALTER TABLE "user_clients"
  ADD COLUMN "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  ADD COLUMN "updated_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP;

ALTER TABLE "user_clients" ALTER COLUMN "updated_at" DROP DEFAULT;

ALTER TABLE "user_branches"
  ADD COLUMN "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  ADD COLUMN "updated_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP;

ALTER TABLE "user_branches" ALTER COLUMN "updated_at" DROP DEFAULT;

ALTER TABLE "user_calendars"
  ADD COLUMN "updated_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  ADD COLUMN "deleted_at" TIMESTAMP(3) NULL;

ALTER TABLE "user_calendars" ALTER COLUMN "updated_at" DROP DEFAULT;

CREATE INDEX "user_calendars_organization_id_deleted_at_idx" ON "user_calendars"("organization_id", "deleted_at");

ALTER TABLE "tbc_checklist_processos"
  ADD COLUMN "updated_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  ADD COLUMN "deleted_at" TIMESTAMP(3) NULL;

ALTER TABLE "tbc_checklist_processos" ALTER COLUMN "updated_at" DROP DEFAULT;

ALTER TABLE "tbc_checklist_dataservers"
  ADD COLUMN "deleted_at" TIMESTAMP(3) NULL;

ALTER TABLE "backup_runs"
  ADD COLUMN "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP;

ALTER TABLE "ficha_automation_runs"
  ADD COLUMN "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP;

ALTER TABLE "data_source_pages"
  ADD COLUMN "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  ADD COLUMN "updated_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  ADD COLUMN "deleted_at" TIMESTAMP(3) NULL;

ALTER TABLE "data_source_pages" ALTER COLUMN "updated_at" DROP DEFAULT;

ALTER TABLE "data_source_documents"
  ADD COLUMN "deleted_at" TIMESTAMP(3) NULL;

ALTER TABLE "data_source_images"
  ADD COLUMN "updated_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  ADD COLUMN "deleted_at" TIMESTAMP(3) NULL;

ALTER TABLE "data_source_images" ALTER COLUMN "updated_at" DROP DEFAULT;

ALTER TABLE "soap_templates"
  ADD COLUMN "deleted_at" TIMESTAMP(3) NULL;

CREATE INDEX "soap_templates_organization_id_deleted_at_idx" ON "soap_templates"("organization_id", "deleted_at");

ALTER TABLE "soap_favorites"
  ADD COLUMN "updated_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP;

ALTER TABLE "soap_favorites" ALTER COLUMN "updated_at" DROP DEFAULT;

ALTER TABLE "permissions"
  ADD COLUMN "updated_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP;

ALTER TABLE "permissions" ALTER COLUMN "updated_at" DROP DEFAULT;

ALTER TABLE "roles"
  ADD COLUMN "deleted_at" TIMESTAMP(3) NULL;

CREATE INDEX "roles_organization_id_deleted_at_idx" ON "roles"("organization_id", "deleted_at");

ALTER TABLE "role_permissions"
  ADD COLUMN "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  ADD COLUMN "updated_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP;

ALTER TABLE "role_permissions" ALTER COLUMN "updated_at" DROP DEFAULT;

ALTER TABLE "user_roles"
  ADD COLUMN "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  ADD COLUMN "updated_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP;

ALTER TABLE "user_roles" ALTER COLUMN "updated_at" DROP DEFAULT;

ALTER TABLE "uploaded_files"
  ADD COLUMN "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP;

ALTER TABLE "client_contracts"
  ADD COLUMN "deleted_at" TIMESTAMP(3) NULL;

ALTER TABLE "contract_analysts"
  ADD COLUMN "updated_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  ADD COLUMN "deleted_at" TIMESTAMP(3) NULL;

ALTER TABLE "contract_analysts" ALTER COLUMN "updated_at" DROP DEFAULT;

ALTER TABLE "contract_extra_hours"
  ADD COLUMN "updated_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  ADD COLUMN "deleted_at" TIMESTAMP(3) NULL;

ALTER TABLE "contract_extra_hours" ALTER COLUMN "updated_at" DROP DEFAULT;

ALTER TABLE "contract_usage_alerts"
  ADD COLUMN "updated_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  ADD COLUMN "deleted_at" TIMESTAMP(3) NULL;

ALTER TABLE "contract_usage_alerts" ALTER COLUMN "updated_at" DROP DEFAULT;

CREATE INDEX "contract_usage_alerts_organization_id_deleted_at_idx" ON "contract_usage_alerts"("organization_id", "deleted_at");

ALTER TABLE "requester_branches"
  ADD COLUMN "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  ADD COLUMN "updated_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP;

ALTER TABLE "requester_branches" ALTER COLUMN "updated_at" DROP DEFAULT;

ALTER TABLE "department_branches"
  ADD COLUMN "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  ADD COLUMN "updated_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP;

ALTER TABLE "department_branches" ALTER COLUMN "updated_at" DROP DEFAULT;

ALTER TABLE "requester_clients"
  ADD COLUMN "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  ADD COLUMN "updated_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP;

ALTER TABLE "requester_clients" ALTER COLUMN "updated_at" DROP DEFAULT;

ALTER TABLE "department_clients"
  ADD COLUMN "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  ADD COLUMN "updated_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP;

ALTER TABLE "department_clients" ALTER COLUMN "updated_at" DROP DEFAULT;

ALTER TABLE "department_requesters"
  ADD COLUMN "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  ADD COLUMN "updated_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP;

ALTER TABLE "department_requesters" ALTER COLUMN "updated_at" DROP DEFAULT;

ALTER TABLE "demand_recurrences"
  ADD COLUMN "deleted_at" TIMESTAMP(3) NULL;

CREATE INDEX "demand_recurrences_organization_id_deleted_at_idx" ON "demand_recurrences"("organization_id", "deleted_at");

ALTER TABLE "attachments"
  ADD COLUMN "updated_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  ADD COLUMN "deleted_at" TIMESTAMP(3) NULL;

ALTER TABLE "attachments" ALTER COLUMN "updated_at" DROP DEFAULT;

ALTER TABLE "comments"
  ADD COLUMN "deleted_at" TIMESTAMP(3) NULL;

ALTER TABLE "tags"
  ADD COLUMN "updated_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  ADD COLUMN "deleted_at" TIMESTAMP(3) NULL;

ALTER TABLE "tags" ALTER COLUMN "updated_at" DROP DEFAULT;

CREATE INDEX "tags_organization_id_deleted_at_idx" ON "tags"("organization_id", "deleted_at");

ALTER TABLE "demand_tags"
  ADD COLUMN "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  ADD COLUMN "updated_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP;

ALTER TABLE "demand_tags" ALTER COLUMN "updated_at" DROP DEFAULT;

ALTER TABLE "demand_analysts"
  ADD COLUMN "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  ADD COLUMN "updated_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP;

ALTER TABLE "demand_analysts" ALTER COLUMN "updated_at" DROP DEFAULT;

ALTER TABLE "demand_requesters"
  ADD COLUMN "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  ADD COLUMN "updated_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP;

ALTER TABLE "demand_requesters" ALTER COLUMN "updated_at" DROP DEFAULT;

ALTER TABLE "demand_departments"
  ADD COLUMN "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  ADD COLUMN "updated_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP;

ALTER TABLE "demand_departments" ALTER COLUMN "updated_at" DROP DEFAULT;

ALTER TABLE "demand_demand_types"
  ADD COLUMN "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  ADD COLUMN "updated_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP;

ALTER TABLE "demand_demand_types" ALTER COLUMN "updated_at" DROP DEFAULT;

ALTER TABLE "notification_settings"
  ADD COLUMN "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  ADD COLUMN "updated_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP;

ALTER TABLE "notification_settings" ALTER COLUMN "updated_at" DROP DEFAULT;

ALTER TABLE "mapeador_etapas"
  ADD COLUMN "deleted_at" TIMESTAMP(3) NULL;

ALTER TABLE "mapeador_temas"
  ADD COLUMN "deleted_at" TIMESTAMP(3) NULL;

CREATE INDEX "mapeador_temas_organization_id_deleted_at_idx" ON "mapeador_temas"("organization_id", "deleted_at");

ALTER TABLE "mapeador_templates_projeto"
  ADD COLUMN "deleted_at" TIMESTAMP(3) NULL;

CREATE INDEX "mapeador_templates_projeto_organization_id_deleted_at_idx" ON "mapeador_templates_projeto"("organization_id", "deleted_at");

ALTER TABLE "project_members"
  ADD COLUMN "updated_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  ADD COLUMN "deleted_at" TIMESTAMP(3) NULL;

ALTER TABLE "project_members" ALTER COLUMN "updated_at" DROP DEFAULT;

ALTER TABLE "project_task_dependencies"
  ADD COLUMN "updated_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP;

ALTER TABLE "project_task_dependencies" ALTER COLUMN "updated_at" DROP DEFAULT;

ALTER TABLE "project_task_checklist_items"
  ADD COLUMN "deleted_at" TIMESTAMP(3) NULL;

ALTER TABLE "project_task_tags"
  ADD COLUMN "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  ADD COLUMN "updated_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP;

ALTER TABLE "project_task_tags" ALTER COLUMN "updated_at" DROP DEFAULT;

ALTER TABLE "project_task_due_alerts"
  ADD COLUMN "updated_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  ADD COLUMN "deleted_at" TIMESTAMP(3) NULL;

ALTER TABLE "project_task_due_alerts" ALTER COLUMN "updated_at" DROP DEFAULT;

CREATE INDEX "project_task_due_alerts_organization_id_deleted_at_idx" ON "project_task_due_alerts"("organization_id", "deleted_at");

ALTER TABLE "background_jobs"
  ADD COLUMN "updated_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP;

ALTER TABLE "background_jobs" ALTER COLUMN "updated_at" DROP DEFAULT;

ALTER TABLE "totvs_dictionary_columns"
  ADD COLUMN "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP;

ALTER TABLE "totvs_table_links"
  ADD COLUMN "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP;

ALTER TABLE "rubeus_generations"
  ADD COLUMN "updated_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP;

ALTER TABLE "rubeus_generations" ALTER COLUMN "updated_at" DROP DEFAULT;

ALTER TABLE "rubeus_log_payloads"
  ADD COLUMN "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP;

ALTER TABLE "calendar_event_links"
  ADD COLUMN "updated_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  ADD COLUMN "deleted_at" TIMESTAMP(3) NULL;

ALTER TABLE "calendar_event_links" ALTER COLUMN "updated_at" DROP DEFAULT;

CREATE INDEX "calendar_event_links_organization_id_deleted_at_idx" ON "calendar_event_links"("organization_id", "deleted_at");

ALTER TABLE "rubeus_sync_runs"
  ADD COLUMN "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP;

ALTER TABLE "rubeus_sync_items"
  ADD COLUMN "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  ADD COLUMN "updated_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP;

ALTER TABLE "rubeus_sync_items" ALTER COLUMN "updated_at" DROP DEFAULT;

ALTER TABLE "client_error_alerts"
  ADD COLUMN "updated_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  ADD COLUMN "deleted_at" TIMESTAMP(3) NULL;

ALTER TABLE "client_error_alerts" ALTER COLUMN "updated_at" DROP DEFAULT;

CREATE INDEX "client_error_alerts_organization_id_deleted_at_idx" ON "client_error_alerts"("organization_id", "deleted_at");
