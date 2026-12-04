-- Pages that borrowed another page's permission now have their own. Every role (custom ones
-- included) keeps its access: it receives the new permission when it had the borrowed one.
-- Only inserts. Names and descriptions are refreshed by scripts/sync-permissions.ts.
CREATE TEMPORARY TABLE "_page_permissions" (
  "resource" TEXT, "action" TEXT, "name" TEXT, "module" TEXT, "from_resource" TEXT, "from_action" TEXT
);

INSERT INTO "_page_permissions" VALUES
  ('soap_favorites', 'read', 'Visualizar Favoritos SOAP', 'soap', 'soap', 'execute'),
  ('soap_templates', 'read', 'Visualizar Templates SOAP', 'soap', 'soap', 'execute'),
  ('soap_endpoints', 'manage', 'Gerenciar Endpoints SOAP', 'soap', 'settings', 'manage'),
  ('tbc_permissions', 'read', 'Validar Permissões do TBC', 'totvs', 'tbcs', 'read'),
  ('tbc_checklist', 'read', 'Visualizar Checklist do TBC', 'totvs', 'tbcs', 'read'),
  ('ps_logic_docs', 'execute', 'Gerar Trilhas de Lógica', 'integrations', 'ps_docs', 'execute'),
  ('tpi', 'execute', 'Usar TPI TOTVS', 'integrations', 'integrations', 'execute'),
  ('cielo', 'execute', 'Usar Cielo', 'integrations', 'integrations', 'execute'),
  ('ai_settings', 'manage', 'Configurar Assistente IA', 'integrations', 'integrations', 'execute'),
  ('email_settings', 'manage', 'Configurar E-mail (SMTP)', 'integrations', 'integrations', 'execute');

INSERT INTO "permissions" ("id", "resource", "action", "name", "module")
SELECT gen_random_uuid()::text, "resource", "action", "name", "module"
FROM "_page_permissions"
ON CONFLICT ("resource", "action") DO NOTHING;

INSERT INTO "role_permissions" ("role_id", "permission_id")
SELECT rp."role_id", target."id"
FROM "_page_permissions" n
JOIN "permissions" source ON source."resource" = n."from_resource" AND source."action" = n."from_action"
JOIN "role_permissions" rp ON rp."permission_id" = source."id"
JOIN "permissions" target ON target."resource" = n."resource" AND target."action" = n."action"
ON CONFLICT DO NOTHING;

DROP TABLE "_page_permissions";
