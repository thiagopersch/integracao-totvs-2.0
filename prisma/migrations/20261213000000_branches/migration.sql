-- Client branches (filiais). Only adds: new tables, nullable column and defaulted arrays.
CREATE TABLE "branches" (
  "id" TEXT NOT NULL,
  "organization_id" TEXT NOT NULL,
  "client_id" TEXT NOT NULL,
  "name" TEXT NOT NULL,
  "code" TEXT,
  "color" TEXT NOT NULL DEFAULT '#6366f1',
  "status" BOOLEAN NOT NULL DEFAULT true,
  "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at" TIMESTAMP(3) NOT NULL,
  "deleted_at" TIMESTAMP(3),
  CONSTRAINT "branches_pkey" PRIMARY KEY ("id")
);
CREATE INDEX "branches_organization_id_deleted_at_idx" ON "branches"("organization_id", "deleted_at");
CREATE INDEX "branches_client_id_idx" ON "branches"("client_id");
ALTER TABLE "branches" ADD CONSTRAINT "branches_organization_id_fkey" FOREIGN KEY ("organization_id") REFERENCES "organizations"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "branches" ADD CONSTRAINT "branches_client_id_fkey" FOREIGN KEY ("client_id") REFERENCES "clients"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

CREATE TABLE "requester_branches" (
  "requester_id" TEXT NOT NULL,
  "branch_id" TEXT NOT NULL,
  CONSTRAINT "requester_branches_pkey" PRIMARY KEY ("requester_id", "branch_id")
);
CREATE INDEX "requester_branches_branch_id_idx" ON "requester_branches"("branch_id");
ALTER TABLE "requester_branches" ADD CONSTRAINT "requester_branches_requester_id_fkey" FOREIGN KEY ("requester_id") REFERENCES "requesters"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "requester_branches" ADD CONSTRAINT "requester_branches_branch_id_fkey" FOREIGN KEY ("branch_id") REFERENCES "branches"("id") ON DELETE CASCADE ON UPDATE CASCADE;

CREATE TABLE "department_branches" (
  "department_id" TEXT NOT NULL,
  "branch_id" TEXT NOT NULL,
  CONSTRAINT "department_branches_pkey" PRIMARY KEY ("department_id", "branch_id")
);
CREATE INDEX "department_branches_branch_id_idx" ON "department_branches"("branch_id");
ALTER TABLE "department_branches" ADD CONSTRAINT "department_branches_department_id_fkey" FOREIGN KEY ("department_id") REFERENCES "departments"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "department_branches" ADD CONSTRAINT "department_branches_branch_id_fkey" FOREIGN KEY ("branch_id") REFERENCES "branches"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "demands" ADD COLUMN "branch_id" TEXT;
CREATE INDEX "demands_branch_id_idx" ON "demands"("branch_id");
ALTER TABLE "demands" ADD CONSTRAINT "demands_branch_id_fkey" FOREIGN KEY ("branch_id") REFERENCES "branches"("id") ON DELETE SET NULL ON UPDATE CASCADE;

ALTER TABLE "demand_report_schedules" ADD COLUMN "branch_ids" TEXT[] DEFAULT ARRAY[]::TEXT[];
ALTER TABLE "demand_sheet_syncs" ADD COLUMN "branch_ids" TEXT[] DEFAULT ARRAY[]::TEXT[];

-- Whoever can do X on clients can do X on branches. Names/descriptions are refreshed by
-- scripts/sync-permissions.ts.
INSERT INTO "permissions" ("id", "resource", "action", "name", "module")
VALUES
  (gen_random_uuid()::text, 'branches', 'read', 'Visualizar Filiais', 'demands'),
  (gen_random_uuid()::text, 'branches', 'create', 'Criar Filiais', 'demands'),
  (gen_random_uuid()::text, 'branches', 'update', 'Editar Filiais', 'demands'),
  (gen_random_uuid()::text, 'branches', 'delete', 'Excluir Filiais', 'demands')
ON CONFLICT ("resource", "action") DO NOTHING;

INSERT INTO "role_permissions" ("role_id", "permission_id")
SELECT rp."role_id", target."id"
FROM "permissions" source
JOIN "role_permissions" rp ON rp."permission_id" = source."id"
JOIN "permissions" target ON target."resource" = 'branches' AND target."action" = source."action"
WHERE source."resource" = 'clients'
ON CONFLICT DO NOTHING;
