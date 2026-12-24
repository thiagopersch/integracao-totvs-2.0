"use client"

import { useMemo, useState } from "react"
import { Link2, Loader2 } from "lucide-react"
import { createShareLink, updateShareLink } from "@/actions/admin/share-links"
import { ClientSelect } from "@/components/shared/client-select"
import { Alert, AlertDescription } from "@/components/ui/alert"
import { Button } from "@/components/ui/button"
import { Checkbox } from "@/components/ui/checkbox"
import { Dialog, DialogBody, DialogContent, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog"
import { Field, FieldDescription, FieldLabel } from "@/components/ui/field"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { MultiSelect } from "@/components/ui/multi-select"
import { PasswordInput } from "@/components/ui/password-input"
import { Switch } from "@/components/ui/switch"
import { toast } from "@/lib/toast"
import { branchesOfClient, type BranchOption } from "@/lib/branches"
import type { ShareDurationKey } from "@/lib/share/durations"
import { SHARE_DOC_TOOLS, SHARE_DOC_TOOL_LABELS, SHARE_FEATURES, SHARE_FEATURE_LABELS, type ShareDocTool, type ShareFeature } from "@/lib/share/features"
import { DurationSelect } from "./duration-select"
import type { ClientOption, ShareLinkRow, TbcOption } from "./shared"

interface FormState {
  name: string
  clientId: string
  features: ShareFeature[]
  tbcIds: string[]
  checklistIds: string[]
  docTools: ShareDocTool[]
  branchIds: string[]
  duration: ShareDurationKey
  pin: string
  removePin: boolean
}

const FEATURE_HINTS: Record<ShareFeature, string> = {
  LOGS: "Logs do Rubeus já analisados e salvos para o cliente.",
  DEMANDS: "Lista de demandas do cliente (sem anotações internas).",
  CHECKLIST: "Consulta ao vivo no TOTVS RM com a conexão (TBC) do cliente.",
  DOCS: "Documentações já geradas e salvas para o cliente.",
  REQUESTS: "O cliente abre pedidos e comenta; a equipe responde em Operação › Solicitações.",
  CLOSING: "Horas dos últimos meses, para o cliente aprovar ou contestar.",
}

function toForm(link?: ShareLinkRow): FormState {
  return {
    name: link?.name ?? "",
    clientId: link?.clientId ?? "",
    features: (link?.features as ShareFeature[]) ?? ["LOGS", "DEMANDS", "DOCS"],
    tbcIds: link?.config.tbcIds ?? [],
    checklistIds: link?.config.checklistIds ?? [],
    docTools: link?.config.docTools ?? [],
    branchIds: link?.config.branchIds ?? [],
    duration: "1w",
    pin: "",
    removePin: false,
  }
}

interface Props {
  open: boolean
  onOpenChange: (open: boolean) => void
  /** Link being edited; absent when creating. The parent remounts the dialog (`key`) per opening. */
  link?: ShareLinkRow
  clients: ClientOption[]
  tbcs: TbcOption[]
  branches: BranchOption[]
  onSaved: () => void
  /** Create only: receives the secret token — the one and only time it is available. */
  onCreated: (result: { name: string; token: string }) => void
}

export function ShareLinkFormDialog({ open, onOpenChange, link, clients, tbcs, branches, onSaved, onCreated }: Props) {
  const [form, setForm] = useState<FormState>(() => toForm(link))
  const [saving, setSaving] = useState(false)
  const patch = (p: Partial<FormState>) => setForm((f) => ({ ...f, ...p }))

  const clientBranches = branchesOfClient(branches, form.clientId)
  const clientTbcs = useMemo(() => tbcs.filter((t) => t.clientId === form.clientId), [tbcs, form.clientId])
  const checklistItems = useMemo(
    () =>
      clientTbcs
        .filter((t) => form.tbcIds.includes(t.id))
        .flatMap((t) => t.checklists.map((c) => ({ value: c.id, label: `${c.name} · ${t.name}` }))),
    [clientTbcs, form.tbcIds]
  )

  function toggleFeature(feature: ShareFeature, checked: boolean) {
    patch({ features: checked ? [...form.features, feature] : form.features.filter((f) => f !== feature) })
  }

  async function handleSave() {
    setSaving(true)
    const config = {
      tbcIds: form.features.includes("CHECKLIST") ? form.tbcIds : [],
      checklistIds: form.features.includes("CHECKLIST") ? form.checklistIds.filter((id) => checklistItems.some((c) => c.value === id)) : [],
      docTools: form.features.includes("DOCS") ? form.docTools : [],
      branchIds: form.features.includes("DEMANDS") ? form.branchIds : [],
    }
    if (link) {
      const result = await updateShareLink(link.id, {
        name: form.name,
        features: form.features,
        config,
        pin: form.pin,
        removePin: form.removePin,
      })
      setSaving(false)
      if (!result.success) return void toast.error(result.error || "Erro ao salvar o link")
      toast.success("Link atualizado")
      onOpenChange(false)
      onSaved()
      return
    }
    const result = await createShareLink({
      name: form.name,
      clientId: form.clientId,
      features: form.features,
      config,
      duration: form.duration,
      pin: form.pin,
    })
    setSaving(false)
    if (!result.success) return void toast.error(result.error || "Erro ao criar o link")
    onOpenChange(false)
    onSaved()
    onCreated({ name: form.name, token: result.token })
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <Link2 className="h-4 w-4" /> {link ? "Editar link compartilhado" : "Novo link compartilhado"}
          </DialogTitle>
        </DialogHeader>
        <DialogBody className="space-y-4">
          <div className="grid gap-4 md:grid-cols-2">
            <Field>
              <FieldLabel htmlFor="sl-name">Nome</FieldLabel>
              <Input id="sl-name" value={form.name} maxLength={120} onChange={(e) => patch({ name: e.target.value })} placeholder="Ex.: Acompanhamento de dezembro" />
            </Field>
            <Field>
              <FieldLabel>Cliente</FieldLabel>
              <ClientSelect
                clients={clients}
                value={form.clientId}
                onValueChange={(clientId) => patch({ clientId, tbcIds: [], checklistIds: [], branchIds: [] })}
                disabled={!!link}
                searchable
              />
              {link && <FieldDescription>O cliente não muda depois de criado.</FieldDescription>}
            </Field>
          </div>

          <Field>
            <FieldLabel>O que o cliente pode ver</FieldLabel>
            <div className="grid gap-2 sm:grid-cols-2">
              {SHARE_FEATURES.map((feature) => (
                <label key={feature} className="flex cursor-pointer items-start gap-2 rounded-md border border-border p-2.5">
                  <Checkbox checked={form.features.includes(feature)} onCheckedChange={(checked) => toggleFeature(feature, checked)} />
                  <span className="min-w-0">
                    <span className="block text-sm font-medium">{SHARE_FEATURE_LABELS[feature]}</span>
                    <span className="block text-xs text-muted-foreground">{FEATURE_HINTS[feature]}</span>
                  </span>
                </label>
              ))}
            </div>
          </Field>

          {form.features.includes("DEMANDS") && clientBranches.length > 0 && (
            <Field>
              <FieldLabel>Filiais das demandas</FieldLabel>
              <MultiSelect
                items={clientBranches.map((b) => ({ value: b.id, label: b.name, color: b.color }))}
                value={form.branchIds}
                onValueChange={(branchIds) => patch({ branchIds })}
                placeholder="Todas as filiais"
              />
              <FieldDescription>Vazio = todas. Com filiais escolhidas, o cliente vê só as demandas delas.</FieldDescription>
            </Field>
          )}

          {form.features.includes("CHECKLIST") && (
            <div className="grid gap-4 md:grid-cols-2">
              <Field>
                <FieldLabel>TBCs do checklist</FieldLabel>
                <MultiSelect
                  items={clientTbcs.map((t) => ({ value: t.id, label: t.name }))}
                  value={form.tbcIds}
                  onValueChange={(tbcIds) => patch({ tbcIds })}
                  placeholder={form.clientId ? "Selecione os TBCs" : "Escolha o cliente primeiro"}
                  disabled={!form.clientId}
                />
                <FieldDescription>A consulta usa o usuário e a senha cadastrados em cada TBC; o cliente nunca os vê.</FieldDescription>
              </Field>
              <Field>
                <FieldLabel>Checklists</FieldLabel>
                <MultiSelect
                  items={checklistItems}
                  value={form.checklistIds}
                  onValueChange={(checklistIds) => patch({ checklistIds })}
                  placeholder="Todos dos TBCs selecionados"
                  disabled={checklistItems.length === 0}
                />
              </Field>
            </div>
          )}

          {form.features.includes("DOCS") && (
            <Field>
              <FieldLabel>Tipos de documentação</FieldLabel>
              <MultiSelect
                items={SHARE_DOC_TOOLS.map((t) => ({ value: t, label: SHARE_DOC_TOOL_LABELS[t] }))}
                value={form.docTools}
                onValueChange={(docTools) => patch({ docTools: docTools as ShareDocTool[] })}
                placeholder="Todos os tipos"
              />
            </Field>
          )}

          {!link && (
            <Field>
              <FieldLabel htmlFor="sl-duration">Validade</FieldLabel>
              <DurationSelect id="sl-duration" value={form.duration} onValueChange={(duration) => patch({ duration })} />
              <FieldDescription>Contada a partir de agora. Dá para alterar ou cancelar o link depois.</FieldDescription>
            </Field>
          )}

          <Field>
            <FieldLabel htmlFor="sl-pin">{link?.hasPin ? "Novo código de acesso" : "Código de acesso (opcional)"}</FieldLabel>
            <PasswordInput id="sl-pin" value={form.pin} onChange={(pin) => patch({ pin, removePin: false })} autoComplete="new-password" />
            <FieldDescription>
              {link?.hasPin
                ? "Deixe em branco para manter o atual. Trocar o código encerra os acessos abertos."
                : "Se preenchido, quem abrir o link precisa digitar o código — envie por outro canal (ex.: o link por e-mail e o código por WhatsApp). Mínimo de 6 caracteres."}
            </FieldDescription>
          </Field>
          {link?.hasPin && (
            <div className="flex items-center gap-2">
              <Switch id="sl-remove-pin" checked={form.removePin} onCheckedChange={(removePin) => patch({ removePin, pin: removePin ? "" : form.pin })} />
              <Label htmlFor="sl-remove-pin">Remover o código de acesso</Label>
            </div>
          )}

          {!link && (
            <Alert variant="warning">
              <AlertDescription>
                O link completo aparece uma única vez, ao salvar. Se perdê-lo, use &quot;Gerar novo link&quot; (o anterior deixa de funcionar).
              </AlertDescription>
            </Alert>
          )}
        </DialogBody>
        <DialogFooter>
          <Button variant="ghost" onClick={() => onOpenChange(false)}>
            Cancelar
          </Button>
          <Button onClick={handleSave} disabled={saving}>
            {saving && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
            {link ? "Salvar" : "Criar link"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
