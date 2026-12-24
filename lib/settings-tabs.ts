import type { IntegrationKind } from "@/generated/prisma/client"
import { hasPermission } from "@/lib/permissions"

/** Sections of the Rubeus tab besides the connection itself (/admin/settings?tab=rubeus&section=…). */
/** Sections of the Assistente IA tab (/admin/settings?tab=ia&sub=…), each opened by its own permission. */
export const AI_SECTIONS = {
  assistants: { resource: "ai_assistants", action: "read" },
  instructions: { resource: "ai_settings", action: "manage" },
} as const

export const RUBEUS_SECTIONS = {
  routine: { resource: "rubeus_routine", action: "read" },
  accounts: { resource: "rubeus_credentials", action: "read" },
} as const

/** Tabs of Configurações (/admin/settings?tab=…), each opened by its own permission. Single source
 *  for the page, the menu gate and the integration settings actions. */
export const SETTINGS_TABS = [
  { value: "totvs", label: "TOTVS RM", resource: "totvs_rm_settings", action: "manage", integration: "SOAP" },
  {
    value: "rubeus",
    label: "Rubeus",
    resource: "rubeus_settings",
    action: "manage",
    integration: "RUBEUS",
    // The tab also hosts Rotina de erros and Contas Rubeus, each gated by its own permission.
    also: [RUBEUS_SECTIONS.routine, RUBEUS_SECTIONS.accounts],
  },
  { value: "cielo", label: "Cielo", resource: "cielo_settings", action: "manage", integration: "CIELO" },
  { value: "tpi", label: "TPI TOTVS", resource: "tpi_settings", action: "manage", integration: "TPI" },
  {
    value: "sheets",
    label: "Google Sheets",
    resource: "sheets_settings",
    action: "manage",
    integration: "GOOGLE_SHEETS",
  },
  { value: "storage", label: "Armazenamento", resource: "storage_settings", action: "manage", integration: "BLOB" },
  { value: "email", label: "E-mail (SMTP)", resource: "email_settings", action: "manage", integration: "SMTP" },
  { value: "agenda", label: "Google Agenda", resource: "google_agenda_settings", action: "manage", integration: null },
  {
    value: "ia",
    label: "Assistente IA",
    resource: "ai_settings",
    action: "manage",
    integration: null,
    // The tab also hosts the assistants table, gated by its own permission.
    also: [AI_SECTIONS.assistants],
  },
  { value: "legal", label: "Textos legais", resource: "settings", action: "manage", integration: null },
  { value: "audit", label: "Auditoria", resource: "activity_logs", action: "read", integration: null },
  // Platform-wide (not per-organization — see prisma/schema.prisma SecuritySettings); ADMIN-only
  // by default (config/permissions.ts never grants it to MANAGER).
  { value: "security", label: "Segurança", resource: "security_settings", action: "manage", integration: null },
] as const satisfies readonly {
  value: string
  label: string
  resource: string
  action: string
  integration: IntegrationKind | null
  /** Other permissions that also open the tab (it hosts sections with their own gate). */
  also?: readonly { resource: string; action: string }[]
}[]

export type SettingsTab = (typeof SETTINGS_TABS)[number]["value"]

type TabGate = { resource: string; action: string; also?: readonly { resource: string; action: string }[] }

/** Every permission that opens a tab: its own plus those of the sections it hosts. */
export const tabGates = (tab: TabGate) => [{ resource: tab.resource, action: tab.action }, ...(tab.also ?? [])]

/** Every permission that opens the Configurações page (used as the menu gate). */
export const SETTINGS_GATES = SETTINGS_TABS.flatMap((tab) => tabGates(tab))

export const visibleSettingsTabs = (permissions: string[]) =>
  SETTINGS_TABS.filter((tab) => tabGates(tab).some((g) => hasPermission(permissions, g.resource, g.action)))

export const settingsTabOfIntegration = (integration: IntegrationKind) =>
  SETTINGS_TABS.find((tab) => tab.integration === integration)!
