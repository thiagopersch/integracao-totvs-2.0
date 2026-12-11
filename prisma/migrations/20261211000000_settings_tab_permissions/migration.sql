-- Each tab of Configurações has its own permission. Every role that could manage the settings page
-- (custom ones included) receives the new ones, so nobody loses access. Only inserts; names and
-- descriptions are refreshed by scripts/sync-permissions.ts.
INSERT INTO "permissions" ("id", "resource", "action", "name", "module")
VALUES
  (gen_random_uuid()::text, 'totvs_rm_settings', 'manage', 'Configurar TOTVS RM (SOAP/TBC)', 'settings'),
  (gen_random_uuid()::text, 'rubeus_settings', 'manage', 'Configurar Rubeus', 'settings'),
  (gen_random_uuid()::text, 'cielo_settings', 'manage', 'Configurar Cielo', 'settings'),
  (gen_random_uuid()::text, 'tpi_settings', 'manage', 'Configurar TPI TOTVS', 'settings'),
  (gen_random_uuid()::text, 'sheets_settings', 'manage', 'Configurar Google Sheets', 'settings'),
  (gen_random_uuid()::text, 'storage_settings', 'manage', 'Configurar Armazenamento', 'settings')
ON CONFLICT ("resource", "action") DO NOTHING;

INSERT INTO "role_permissions" ("role_id", "permission_id")
SELECT rp."role_id", target."id"
FROM "permissions" source
JOIN "role_permissions" rp ON rp."permission_id" = source."id"
JOIN "permissions" target ON target."action" = 'manage' AND target."resource" IN
  ('totvs_rm_settings', 'rubeus_settings', 'cielo_settings', 'tpi_settings', 'sheets_settings', 'storage_settings')
WHERE source."resource" = 'settings' AND source."action" = 'manage'
ON CONFLICT DO NOTHING;
