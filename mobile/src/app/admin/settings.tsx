/** Configurações (web admin/settings?tab=…): each tab opens with its own permission. */
import { Stack, useLocalSearchParams } from "expo-router"
import { useState } from "react"

import { useSession } from "@/auth/session"
import { PickerField } from "@/components/picker"
import { Muted, Screen, SegmentedControl } from "@/components/ui"
import { Audit } from "@/modules/admin/audit"
import { IntegrationCard } from "@/modules/admin/integration-card"
import { AgendaSettings, AiConfig, EmailSettings } from "@/modules/admin/settings-forms"
import { AiInstructions, LegalTexts } from "@/modules/admin/texts"

/** Same list and permissions as lib/settings-tabs (web). */
const TABS = [
  { id: "totvs", name: "TOTVS RM", resource: "totvs_rm_settings", action: "manage", integration: "SOAP" },
  { id: "rubeus", name: "Rubeus", resource: "rubeus_settings", action: "manage", integration: "RUBEUS" },
  { id: "cielo", name: "Cielo", resource: "cielo_settings", action: "manage", integration: "CIELO" },
  { id: "tpi", name: "TPI TOTVS", resource: "tpi_settings", action: "manage", integration: "TPI" },
  { id: "sheets", name: "Google Sheets", resource: "sheets_settings", action: "manage", integration: "GOOGLE_SHEETS" },
  { id: "storage", name: "Armazenamento", resource: "storage_settings", action: "manage", integration: "BLOB" },
  { id: "email", name: "E-mail (SMTP)", resource: "email_settings", action: "manage", integration: "SMTP" },
  { id: "agenda", name: "Google Agenda", resource: "google_agenda_settings", action: "manage", integration: null },
  { id: "ia", name: "Assistente IA", resource: "ai_settings", action: "manage", integration: null },
  { id: "legal", name: "Textos legais", resource: "settings", action: "manage", integration: null },
  { id: "audit", name: "Auditoria", resource: "activity_logs", action: "read", integration: null },
] as const

export default function SettingsScreen() {
  const { tab, source } = useLocalSearchParams<{ tab?: string; source?: string }>()
  const { can } = useSession()
  const tabs = TABS.filter((t) => can(t.resource, t.action))
  const [chosen, setChosen] = useState<string | undefined>(tab)
  const [aiView, setAiView] = useState("config")
  const current = tabs.find((t) => t.id === chosen) ?? tabs[0]

  return (
    <Screen keyboard>
      <Stack.Screen options={{ title: "Configurações" }} />
      {!current ? (
        <Muted>Sem permissão para as configurações.</Muted>
      ) : (
        <>
          <PickerField label="Seção" options={[...tabs]} value={[current.id]} onChange={(v) => v[0] && setChosen(v[0])} />
          {current.id === "email" ? <EmailSettings /> : null}
          {current.integration ? <IntegrationCard key={current.id} integration={current.integration} /> : null}
          {current.id === "agenda" ? <AgendaSettings /> : null}
          {current.id === "ia" ? (
            <>
              <SegmentedControl
                options={[{ value: "config", label: "Configuração" }, { value: "instructions", label: "Instruções" }]}
                value={aiView}
                onChange={setAiView}
              />
              {aiView === "config" ? <AiConfig /> : <AiInstructions />}
            </>
          ) : null}
          {current.id === "legal" ? <LegalTexts /> : null}
          {current.id === "audit" ? <Audit source={source} /> : null}
        </>
      )}
    </Screen>
  )
}
