"use client"

import { useState } from "react"
import { CheckCircle2, Loader2, PlugZap, Sparkles, XCircle } from "lucide-react"
import { createAiAssistant, testAiAssistantDraft, updateAiAssistant } from "@/actions/integrations/ai-assistants"
import { Button } from "@/components/ui/button"
import { Dialog, DialogBody, DialogContent, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog"
import { Field, FieldDescription, FieldLabel } from "@/components/ui/field"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { PasswordInput } from "@/components/ui/password-input"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { Switch } from "@/components/ui/switch"
import {
  AI_DEFAULT_MODEL,
  AI_MODEL_SUGGESTIONS,
  AI_PROVIDER_LABELS,
  AI_RETRY_MAX,
  AI_TIMEOUT_DEFAULT_SECONDS,
  AI_TIMEOUT_MAX_SECONDS,
  AI_TIMEOUT_MIN_SECONDS,
  AI_RETRY_DEFAULT,
  type AiProviderId,
} from "@/lib/ai/types"
import { toast } from "@/lib/toast"
import type { AiAssistantRow } from "./shared"

const PROVIDERS = Object.keys(AI_PROVIDER_LABELS) as AiProviderId[]
const PROVIDER_ITEMS = PROVIDERS.map((p) => ({ value: p, label: AI_PROVIDER_LABELS[p] }))

type Test = { status: "idle" | "testing" | "ok" | "error"; error?: string; for?: string }

interface Props {
  open: boolean
  onOpenChange: (open: boolean) => void
  /** Assistant being edited; absent when creating. The parent remounts the dialog (`key`) per opening. */
  assistant?: AiAssistantRow
  /** Providers that already have a saved key: a new assistant of one of them doesn't ask for it again. */
  providersWithKey: AiProviderId[]
  onSaved: () => void
}

export function AiAssistantFormDialog({ open, onOpenChange, assistant, providersWithKey, onSaved }: Props) {
  const [provider, setProvider] = useState<AiProviderId>(assistant?.provider ?? "GEMINI")
  const [model, setModel] = useState(assistant?.model ?? AI_DEFAULT_MODEL.GEMINI)
  // Never prefilled: the saved key does not come back to the browser.
  const [apiKey, setApiKey] = useState("")
  const [timeoutSeconds, setTimeoutSeconds] = useState(String(assistant?.timeoutSeconds ?? AI_TIMEOUT_DEFAULT_SECONDS))
  const [retryAttempts, setRetryAttempts] = useState(String(assistant?.retryAttempts ?? AI_RETRY_DEFAULT))
  const [isActive, setIsActive] = useState(assistant?.isActive ?? true)
  const [test, setTest] = useState<Test>({ status: "idle" })
  const [saving, setSaving] = useState(false)

  // A new assistant, or a different provider/model/key, has to answer before it can be saved. Changing only
  // the limits or the active flag keeps the saved key and needs no test.
  const needsTest = !assistant || assistant.provider !== provider || assistant.model !== model.trim() || !!apiKey
  const fingerprint = `${provider}|${model.trim()}|${apiKey}`
  const tested = test.status === "ok" && test.for === fingerprint
  const keySaved = assistant?.provider === provider || providersWithKey.includes(provider)
  const keyPlaceholder =
    assistant?.provider === provider
      ? "Deixe em branco para manter a chave atual"
      : keySaved
        ? "Deixe em branco para usar a chave já cadastrada deste provedor"
        : "Cole a chave de API do provedor"

  function changeProvider(next: AiProviderId) {
    if (next === provider) return
    // Keeps a model the user typed; only swaps the suggestion when it still is the previous provider's default.
    if (!model.trim() || model === AI_DEFAULT_MODEL[provider]) setModel(AI_DEFAULT_MODEL[next])
    setProvider(next)
    setApiKey("")
  }

  const payload = () => ({
    provider,
    model,
    timeoutSeconds: Number(timeoutSeconds),
    retryAttempts: Number(retryAttempts),
    ...(apiKey ? { apiKey } : {}),
  })

  async function handleTest() {
    setTest({ status: "testing" })
    const stamp = fingerprint
    const result = await testAiAssistantDraft({ ...payload(), ...(assistant ? { id: assistant.id } : {}) })
    setTest(result.success ? { status: "ok", for: stamp } : { status: "error", error: result.error, for: stamp })
  }

  async function handleSave() {
    setSaving(true)
    const body = { ...payload(), isActive }
    const result = assistant ? await updateAiAssistant(assistant.id, body) : await createAiAssistant(body)
    setSaving(false)
    setApiKey("")
    if (!result.success) {
      toast.error(result.error || "Erro ao salvar o assistente")
      return
    }
    toast.success(assistant ? "Assistente atualizado" : "Assistente cadastrado")
    onOpenChange(false)
    onSaved()
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <Sparkles className="h-4 w-4" /> {assistant ? "Editar assistente" : "Novo assistente"}
          </DialogTitle>
        </DialogHeader>
        <DialogBody className="space-y-4">
          <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
            <Field>
              <FieldLabel>Provedor</FieldLabel>
              <Select items={PROVIDER_ITEMS} value={provider} onValueChange={(v) => v && changeProvider(v as AiProviderId)}>
                <SelectTrigger className="w-full">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {PROVIDER_ITEMS.map((item) => (
                    <SelectItem key={item.value} value={item.value}>
                      {item.label}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </Field>
            <Field>
              <FieldLabel htmlFor="aa-model">Modelo</FieldLabel>
              <Input id="aa-model" value={model} maxLength={100} onChange={(e) => setModel(e.target.value)} list="aa-model-suggestions" />
              <datalist id="aa-model-suggestions">
                {AI_MODEL_SUGGESTIONS[provider].map((m) => (
                  <option key={m} value={m} />
                ))}
              </datalist>
              <FieldDescription>Sugestões: {AI_MODEL_SUGGESTIONS[provider].join(", ")}</FieldDescription>
            </Field>
          </div>
          <Field>
            <FieldLabel htmlFor="aa-key">Chave de API</FieldLabel>
            <PasswordInput id="aa-key" value={apiKey} onChange={setApiKey} placeholder={keyPlaceholder} autoComplete="new-password" />
            <FieldDescription>
              Armazenada criptografada; nunca é exibida novamente. {assistant ? "Só trocar o modelo não pede a chave de novo." : ""}
            </FieldDescription>
          </Field>
          <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
            <Field>
              <FieldLabel htmlFor="aa-timeout">Tempo limite (segundos)</FieldLabel>
              <Input
                id="aa-timeout"
                type="number"
                inputMode="numeric"
                min={AI_TIMEOUT_MIN_SECONDS}
                max={AI_TIMEOUT_MAX_SECONDS}
                step={1}
                value={timeoutSeconds}
                onChange={(e) => setTimeoutSeconds(e.target.value)}
              />
              <FieldDescription>
                Estourou, passa para o próximo assistente. De {AI_TIMEOUT_MIN_SECONDS} a {AI_TIMEOUT_MAX_SECONDS} s.
              </FieldDescription>
            </Field>
            <Field>
              <FieldLabel htmlFor="aa-retry">Tentativas</FieldLabel>
              <Input
                id="aa-retry"
                type="number"
                inputMode="numeric"
                min={1}
                max={AI_RETRY_MAX}
                step={1}
                value={retryAttempts}
                onChange={(e) => setRetryAttempts(e.target.value)}
              />
              <FieldDescription>Em caso de sobrecarga, de 1 (não repetir) a {AI_RETRY_MAX}, antes de passar ao próximo.</FieldDescription>
            </Field>
          </div>
          <div className="flex items-center gap-2">
            <Switch id="aa-active" checked={isActive} onCheckedChange={setIsActive} />
            <Label htmlFor="aa-active">Ativo</Label>
          </div>
          <div className="space-y-2 rounded-lg border p-3">
            <div className="flex flex-wrap items-center gap-3">
              <Button type="button" variant="outline" size="sm" disabled={test.status === "testing" || !model.trim()} onClick={() => void handleTest()}>
                {test.status === "testing" ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <PlugZap className="mr-2 h-4 w-4" />}
                Testar conexão
              </Button>
              {tested && (
                <span className="flex items-center gap-1.5 text-sm text-green-600 dark:text-green-500">
                  <CheckCircle2 className="size-4" /> Funcionando
                </span>
              )}
              {test.status === "error" && test.for === fingerprint && (
                <span className="flex min-w-0 items-start gap-1.5 text-sm text-destructive">
                  <XCircle className="mt-0.5 size-4 shrink-0" /> <span className="min-w-0 break-words">{test.error}</span>
                </span>
              )}
            </div>
            <p className="text-xs text-muted-foreground">
              {needsTest
                ? "Para salvar um assistente novo, ou com outro provedor, modelo ou chave, o teste precisa passar antes."
                : "Só o modelo e a chave exigem teste; os demais campos salvam direto."}
            </p>
          </div>
        </DialogBody>
        <DialogFooter>
          <Button variant="ghost" onClick={() => onOpenChange(false)}>
            Cancelar
          </Button>
          <Button onClick={handleSave} disabled={saving || (needsTest && !tested)}>
            {saving && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
            Salvar
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
