"use client"

import { useState } from "react"
import { useRouter } from "next/navigation"
import { Loader2, PlugZap } from "lucide-react"
import { toast } from "@/lib/toast"
import { Button } from "@/components/ui/button"
import { Card, CardContent } from "@/components/ui/card"
import { Checkbox } from "@/components/ui/checkbox"
import { Field, FieldDescription, FieldLabel } from "@/components/ui/field"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { PasswordInput } from "@/components/ui/password-input"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { saveAiSettings, testAiSettings } from "@/actions/integrations/ai-settings"
import {
  AI_DEFAULT_MODEL,
  AI_MODEL_SUGGESTIONS,
  AI_PROVIDER_LABELS,
  AI_RETRY_DEFAULT,
  AI_RETRY_MAX,
  AI_TIMEOUT_DEFAULT_SECONDS,
  AI_TIMEOUT_MAX_SECONDS,
  AI_TIMEOUT_MIN_SECONDS,
  type AiProviderId,
} from "@/lib/ai/types"
import { ActionBar } from "@/components/shared/action-bar"

interface AiSettingsClientProps {
  initialSettings: {
    provider: AiProviderId
    model: string
    enabled: boolean
    timeoutSeconds: number
    hasApiKey: boolean
    retryAttempts: number
    fallbackModel: string | null
    fallbackProvider: AiProviderId | null
    fallbackProviderModel: string | null
    hasFallbackApiKey: boolean
  } | null
}

const PROVIDERS: AiProviderId[] = ["ANTHROPIC", "OPENAI", "GEMINI"]

export function AiSettingsClient({ initialSettings }: AiSettingsClientProps) {
  const router = useRouter()
  const [provider, setProvider] = useState<AiProviderId>(initialSettings?.provider ?? "ANTHROPIC")
  const [model, setModel] = useState(initialSettings?.model ?? AI_DEFAULT_MODEL.ANTHROPIC)
  const [apiKey, setApiKey] = useState("")
  const [enabled, setEnabled] = useState(initialSettings?.enabled ?? true)
  const [timeoutSeconds, setTimeoutSeconds] = useState(String(initialSettings?.timeoutSeconds ?? AI_TIMEOUT_DEFAULT_SECONDS))
  const [retryAttempts, setRetryAttempts] = useState(String(initialSettings?.retryAttempts ?? AI_RETRY_DEFAULT))
  const [fallbackModel, setFallbackModel] = useState(initialSettings?.fallbackModel ?? "")
  const [fallbackProvider, setFallbackProvider] = useState<AiProviderId | "NONE">(initialSettings?.fallbackProvider ?? "NONE")
  const [fallbackProviderModel, setFallbackProviderModel] = useState(initialSettings?.fallbackProviderModel ?? "")
  const [fallbackApiKey, setFallbackApiKey] = useState("")
  const [saving, setSaving] = useState(false)
  const [testing, setTesting] = useState(false)

  const keyStoredForProvider = !!initialSettings?.hasApiKey && initialSettings.provider === provider

  const fallbackKeyStored =
    !!initialSettings?.hasFallbackApiKey && initialSettings.fallbackProvider === fallbackProvider
  const fallbackProviders = [
    { value: "NONE", label: "Nenhum" },
    ...PROVIDERS.filter((p) => p !== provider).map((p) => ({ value: p, label: AI_PROVIDER_LABELS[p] })),
  ]

  function changeFallbackProvider(next: AiProviderId | "NONE") {
    setFallbackProvider(next)
    setFallbackProviderModel(next === "NONE" ? "" : AI_DEFAULT_MODEL[next])
    setFallbackApiKey("")
  }

  function changeProvider(next: AiProviderId) {
    setProvider(next)
    // A backup model belongs to the old provider, and the backup provider can't be the primary.
    setFallbackModel("")
    if (next === fallbackProvider) changeFallbackProvider("NONE")
    if (AI_MODEL_SUGGESTIONS[provider].includes(model) || !model) setModel(AI_DEFAULT_MODEL[next])
  }

  async function handleSave(e: React.FormEvent) {
    e.preventDefault()
    setSaving(true)
    const result = await saveAiSettings({
      provider,
      model,
      apiKey,
      enabled,
      timeoutSeconds,
      retryAttempts,
      fallbackModel,
      fallbackProvider: fallbackProvider === "NONE" ? "" : fallbackProvider,
      fallbackProviderModel,
      fallbackApiKey,
    })
    setSaving(false)
    if (result.success) {
      toast.success("Configuração de IA salva")
      setApiKey("")
      setFallbackApiKey("")
      router.refresh()
    } else {
      toast.error(result.error || "Erro ao salvar")
    }
  }

  async function handleTest() {
    setTesting(true)
    const result = await testAiSettings()
    setTesting(false)
    if (result.success) toast.success(result.message)
    else toast.error(result.error)
  }

  return (
    <div className="space-y-4">
      <p className="text-sm text-muted-foreground">
        Provedor de IA usado pelo &quot;Assistente IA&quot; para criar cadastros (demandas, clientes, projetos, propriedades...) a partir de texto livre.
      </p>

      <Card>
        <CardContent className="pt-6">
          <form onSubmit={handleSave} className="space-y-4">
            <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
              <Field>
                <FieldLabel>Provedor</FieldLabel>
                <Select
                  items={PROVIDERS.map((p) => ({ value: p, label: AI_PROVIDER_LABELS[p] }))}
                  value={provider}
                  onValueChange={(v) => v && changeProvider(v as AiProviderId)}
                >
                  <SelectTrigger className="w-full">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {PROVIDERS.map((p) => (
                      <SelectItem key={p} value={p}>
                        {AI_PROVIDER_LABELS[p]}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </Field>
              <Field>
                <FieldLabel htmlFor="ai-model">Modelo</FieldLabel>
                <Input id="ai-model" value={model} onChange={(e) => setModel(e.target.value)} list="ai-model-suggestions" />
                <datalist id="ai-model-suggestions">
                  {AI_MODEL_SUGGESTIONS[provider].map((m) => (
                    <option key={m} value={m} />
                  ))}
                </datalist>
                <FieldDescription>Sugestões: {AI_MODEL_SUGGESTIONS[provider].join(", ")}</FieldDescription>
              </Field>
            </div>

            <Field>
              <FieldLabel htmlFor="ai-key">{keyStoredForProvider ? "Nova chave de API" : "Chave de API"}</FieldLabel>
              <PasswordInput
                id="ai-key"
                value={apiKey}
                onChange={setApiKey}
                placeholder={keyStoredForProvider ? "Deixe em branco para manter a chave atual" : "Cole a chave de API do provedor"}
              />
              <FieldDescription>Armazenada criptografada; nunca é exibida novamente.</FieldDescription>
            </Field>

            <Field className="md:max-w-xs">
              <FieldLabel htmlFor="ai-timeout">Tempo limite da IA (segundos)</FieldLabel>
              <Input
                id="ai-timeout"
                type="number"
                inputMode="numeric"
                min={AI_TIMEOUT_MIN_SECONDS}
                max={AI_TIMEOUT_MAX_SECONDS}
                step={1}
                value={timeoutSeconds}
                onChange={(e) => setTimeoutSeconds(e.target.value)}
              />
              <FieldDescription>
                Quanto tempo esperar a resposta. Lotes grandes (20+ demandas) podem levar mais de 1 minuto. De {AI_TIMEOUT_MIN_SECONDS} a{" "}
                {AI_TIMEOUT_MAX_SECONDS} s.
              </FieldDescription>
            </Field>

            <div className="space-y-1">
              <h3 className="text-sm font-medium">Quando o provedor estiver sobrecarregado</h3>
              <p className="text-sm text-muted-foreground">
                A chamada é repetida; se continuar falhando, passa para o modelo reserva e depois para o provedor reserva.
              </p>
            </div>

            <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
              <Field>
                <FieldLabel htmlFor="ai-retry">Tentativas</FieldLabel>
                <Input
                  id="ai-retry"
                  type="number"
                  inputMode="numeric"
                  min={1}
                  max={AI_RETRY_MAX}
                  step={1}
                  value={retryAttempts}
                  onChange={(e) => setRetryAttempts(e.target.value)}
                />
                <FieldDescription>Total por modelo, de 1 (não repetir) a {AI_RETRY_MAX}.</FieldDescription>
              </Field>
              <Field>
                <FieldLabel htmlFor="ai-fallback-model">Modelo reserva</FieldLabel>
                <Input
                  id="ai-fallback-model"
                  value={fallbackModel}
                  onChange={(e) => setFallbackModel(e.target.value)}
                  list="ai-model-suggestions"
                />
                <FieldDescription>Do mesmo provedor, com a mesma chave. Em branco não usa.</FieldDescription>
              </Field>
              <Field>
                <FieldLabel>Provedor reserva</FieldLabel>
                <Select
                  items={fallbackProviders}
                  value={fallbackProvider}
                  onValueChange={(v) => v && changeFallbackProvider(v as AiProviderId | "NONE")}
                >
                  <SelectTrigger className="w-full">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {fallbackProviders.map((p) => (
                      <SelectItem key={p.value} value={p.value}>
                        {p.label}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </Field>
              {fallbackProvider !== "NONE" && (
                <>
                  <Field>
                    <FieldLabel htmlFor="ai-fallback-provider-model">Modelo do provedor reserva</FieldLabel>
                    <Input
                      id="ai-fallback-provider-model"
                      value={fallbackProviderModel}
                      onChange={(e) => setFallbackProviderModel(e.target.value)}
                    />
                    <FieldDescription>Sugestões: {AI_MODEL_SUGGESTIONS[fallbackProvider].join(", ")}</FieldDescription>
                  </Field>
                  <Field className="md:col-span-2">
                    <FieldLabel htmlFor="ai-fallback-key">Chave do provedor reserva</FieldLabel>
                    <PasswordInput
                      id="ai-fallback-key"
                      value={fallbackApiKey}
                      onChange={setFallbackApiKey}
                      placeholder={fallbackKeyStored ? "Deixe em branco para manter a chave atual" : "Cole a chave de API do provedor"}
                    />
                    <FieldDescription>Armazenada criptografada; nunca é exibida novamente.</FieldDescription>
                  </Field>
                </>
              )}
            </div>

            <div className="flex items-center gap-2">
              <Checkbox id="ai-enabled" checked={enabled} onCheckedChange={(v) => setEnabled(v === true)} />
              <Label htmlFor="ai-enabled">Assistente ativo</Label>
            </div>

            <ActionBar>
              <Button type="submit" disabled={saving}>
                {saving && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
                Salvar
              </Button>
              <Button type="button" variant="outline" onClick={handleTest} disabled={testing || !initialSettings}>
                {testing ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <PlugZap className="mr-2 h-4 w-4" />}
                Testar conexão
              </Button>
            </ActionBar>
          </form>
        </CardContent>
      </Card>
    </div>
  )
}
