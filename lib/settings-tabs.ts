import type { IntegrationKind } from "@/generated/prisma/client"
import { hasPermission } from "@/lib/permissions"

/** Tabs of Configurações (/admin/settings?tab=…), each opened by its own permission. Single source
 *  for the page, the menu gate and the integration settings actions. */
export const SETTINGS_TABS = [
  { value: "totvs", label: "TOTVS RM", resource: "totvs_rm_settings", action: "manage", integration: "SOAP" },
  { value: "rubeus", label: "Rubeus", resource: "rubeus_settings", action: "manage", integration: "RUBEUS" },
  { value: "cielo", label: "Cielo", resource: "cielo_settings", action: "manage", integration: "CIELO" },
  { value: "tpi", label: "TPI TOTVS", resource: "tpi_settings", action: "manage", integration: "TPI" },
  { value: "sheets", label: "Google Sheets", resource: "sheets_settings", action: "manage", integration: "GOOGLE_SHEETS" },
  { value: "storage", label: "Armazenamento", resource: "storage_settings", action: "manage", integration: "BLOB" },
  { value: "email", label: "E-mail (SMTP)", resource: "email_settings", action: "manage", integration: "SMTP" },
  { value: "agenda", label: "Google Agenda", resource: "google_agenda_settings", action: "manage", integration: null },
  { value: "ia", label: "Assistente IA", resource: "ai_settings", action: "manage", integration: null },
  { value: "legal", label: "Textos legais", resource: "settings", action: "manage", integration: null },
  { value: "audit", label: "Auditoria", resource: "activity_logs", action: "read", integration: null },
] as const satisfies readonly {
  value: string
  label: string
  resource: string
  action: string
  integration: IntegrationKind | null
}[]

export type SettingsTab = (typeof SETTINGS_TABS)[number]["value"]

export const visibleSettingsTabs = (permissions: string[]) =>
  SETTINGS_TABS.filter((tab) => hasPermission(permissions, tab.resource, tab.action))

export const settingsTabOfIntegration = (integration: IntegrationKind) =>
  SETTINGS_TABS.find((tab) => tab.integration === integration)!
