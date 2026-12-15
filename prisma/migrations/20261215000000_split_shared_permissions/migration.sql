-- TPC TOTVS and Logs do Integrador used to share a permission with another page (tpi:execute and
-- ps_log_analysis:execute). Each gets its own now. Every role that held the old permission receives
-- the new one, so nobody loses access; the old permissions stay untouched. Only inserts; names and
-- descriptions are refreshed by scripts/sync-permissions.ts.
INSERT INTO "permissions" ("id", "resource", "action", "name", "module")
VALUES
  (gen_random_uuid()::text, 'tpc', 'execute', 'Usar TPC TOTVS', 'integrations'),
  (gen_random_uuid()::text, 'integrator_logs', 'read', 'Visualizar Logs do Integrador', 'integrations')
ON CONFLICT ("resource", "action") DO NOTHING;

INSERT INTO "role_permissions" ("role_id", "permission_id")
SELECT rp."role_id", target."id"
FROM "permissions" source
JOIN "role_permissions" rp ON rp."permission_id" = source."id"
JOIN "permissions" target ON target."resource" = 'tpc' AND target."action" = 'execute'
WHERE source."resource" = 'tpi' AND source."action" = 'execute'
ON CONFLICT DO NOTHING;

INSERT INTO "role_permissions" ("role_id", "permission_id")
SELECT rp."role_id", target."id"
FROM "permissions" source
JOIN "role_permissions" rp ON rp."permission_id" = source."id"
JOIN "permissions" target ON target."resource" = 'integrator_logs' AND target."action" = 'read'
WHERE source."resource" = 'ps_log_analysis' AND source."action" = 'execute'
ON CONFLICT DO NOTHING;
