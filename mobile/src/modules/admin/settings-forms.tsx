/** SMTP, Google Agenda and AI assistant settings. Secrets typed here stay only in component state. */
import * as Clipboard from "expo-clipboard"
import { useState } from "react"

import { useRpc } from "@/api/rpc"
import { PickerField } from "@/components/picker"
import { useToast } from "@/components/toast"
import { Button, Card, Muted, SectionTitle, SwitchRow, TextField } from "@/components/ui"
import { emails, Loaded, useAct } from "@/modules/integrations/shared"

type Email = { host: string; port: number; user: string; from: string; enabled: boolean; contractAlertEmail: string | null } | null

export function EmailSettings() {
  const query = useRpc<{ settings: Email }>("settings.email", [], { gcTime: 0 })
  return <Loaded query={query}>{(d) => <EmailForm initial={d.settings} refresh={() => void query.refetch()} />}</Loaded>
}

function EmailForm({ initial, refresh }: { initial: Email; refresh: () => void }) {
  const [form, setForm] = useState({
    host: initial?.host ?? "",
    port: String(initial?.port ?? 587),
    user: initial?.user ?? "",
    password: "",
    from: initial?.from ?? "",
    enabled: initial?.enabled ?? true,
    contractAlertEmail: initial?.contractAlertEmail ?? "",
  })
  const act = useAct(refresh)
  const patch = (p: Partial<typeof form>) => setForm((f) => ({ ...f, ...p }))
  return (
    <Card>
      <SectionTitle>Servidor de e-mail</SectionTitle>
      <TextField label="Servidor SMTP" value={form.host} onChangeText={(host) => patch({ host })} autoCapitalize="none" />
      <TextField label="Porta" value={form.port} onChangeText={(port) => patch({ port })} keyboardType="number-pad" />
      <TextField label="Usuário" value={form.user} onChangeText={(user) => patch({ user })} autoCapitalize="none" />
      <TextField label={initial ? "Nova senha" : "Senha"} value={form.password} onChangeText={(password) => patch({ password })} secureTextEntry autoCapitalize="none" />
      <TextField label="Remetente" value={form.from} onChangeText={(from) => patch({ from })} autoCapitalize="none" />
      <TextField label="E-mail para alertas de contrato" value={form.contractAlertEmail} onChangeText={(contractAlertEmail) => patch({ contractAlertEmail })} autoCapitalize="none" keyboardType="email-address" />
      <SwitchRow label="Envio de e-mail ativo" value={form.enabled} onChange={(enabled) => patch({ enabled })} />
      <Button
        title="Salvar"
        onPress={async () => {
          if (await act("settings.saveEmail", [form], "Configuração salva")) patch({ password: "" })
        }}
      />
    </Card>
  )
}

type Agenda = { redirectUri: string | null; settings: { clientId: string; allowedDomains: string[]; enabled: boolean } | null }

export function AgendaSettings() {
  const query = useRpc<Agenda>("settings.agenda", [])
  return <Loaded query={query}>{(d) => <AgendaForm data={d} refresh={() => void query.refetch()} />}</Loaded>
}

function AgendaForm({ data: { settings, redirectUri }, refresh }: { data: Agenda; refresh: () => void }) {
  const [clientId, setClientId] = useState(settings?.clientId ?? "")
  const [clientSecret, setClientSecret] = useState("")
  const [domains, setDomains] = useState(settings?.allowedDomains.join(", ") ?? "")
  const [enabled, setEnabled] = useState(settings?.enabled ?? true)
  const act = useAct(refresh)
  const toast = useToast()
  return (
    <Card>
      <SectionTitle>Google Agenda</SectionTitle>
      <TextField label="Client ID" value={clientId} onChangeText={setClientId} autoCapitalize="none" />
      <TextField label={settings ? "Novo client secret" : "Client secret"} value={clientSecret} onChangeText={setClientSecret} secureTextEntry autoCapitalize="none" />
      <TextField label="Domínios permitidos" hint="Separados por vírgula" value={domains} onChangeText={setDomains} autoCapitalize="none" />
      <SwitchRow label="Integração ativa" value={enabled} onChange={setEnabled} />
      {redirectUri ? (
        <>
          <Muted>URL de redirecionamento: {redirectUri}</Muted>
          <Button title="Copiar URL" compact variant="ghost" onPress={() => void Clipboard.setStringAsync(redirectUri).then(() => toast("URL copiada"))} />
        </>
      ) : null}
      <Button
        title="Salvar"
        onPress={async () => {
          if (await act("settings.saveAgenda", [{ clientId, clientSecret, allowedDomains: emails(domains), enabled }], "Configuração salva")) setClientSecret("")
        }}
      />
    </Card>
  )
}

type Ai = {
  settings: { provider: string; model: string; enabled: boolean; timeoutSeconds: number } | null
  providers: Record<string, string>
  models: Record<string, string>
}

export function AiConfig() {
  const query = useRpc<Ai>("settings.ai", [])
  return <Loaded query={query}>{(d) => <AiForm data={d} refresh={() => void query.refetch()} />}</Loaded>
}

function AiForm({ data: { settings, providers, models }, refresh }: { data: Ai; refresh: () => void }) {
  const [provider, setProvider] = useState(settings?.provider ?? "ANTHROPIC")
  const [model, setModel] = useState(settings?.model ?? models.ANTHROPIC)
  const [apiKey, setApiKey] = useState("")
  const [enabled, setEnabled] = useState(settings?.enabled ?? true)
  const [timeoutSeconds, setTimeoutSeconds] = useState(String(settings?.timeoutSeconds ?? 120))
  const act = useAct(refresh)
  return (
    <Card>
      <SectionTitle>Assistente de IA</SectionTitle>
      <PickerField
        label="Provedor"
        options={Object.entries(providers).map(([id, name]) => ({ id, name }))}
        value={[provider]}
        onChange={(v) => {
          if (!v[0]) return
          setProvider(v[0])
          setModel(v[0] === settings?.provider ? settings.model : models[v[0]])
        }}
      />
      <TextField label="Modelo" value={model} onChangeText={setModel} autoCapitalize="none" />
      <TextField label={settings?.provider === provider ? "Nova chave de API" : "Chave de API"} value={apiKey} onChangeText={setApiKey} secureTextEntry autoCapitalize="none" />
      <TextField label="Tempo limite da IA (segundos)" value={timeoutSeconds} onChangeText={setTimeoutSeconds} keyboardType="number-pad" />
      <SwitchRow label="Assistente ativo" value={enabled} onChange={setEnabled} />
      <Button
        title="Salvar"
        onPress={async () => {
          if (await act("settings.saveAi", [{ provider, model, apiKey, enabled, timeoutSeconds }], "Configuração salva")) setApiKey("")
        }}
      />
      <Button title="Testar conexão" variant="secondary" disabled={!settings} onPress={() => void act("settings.testAi", [], "Conexão funcionando")} />
    </Card>
  )
}
