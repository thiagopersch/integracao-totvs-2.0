"use client"

import { useMemo, useState, useTransition } from "react"
import { Download, Loader2, Play } from "lucide-react"
import { exportCrmPostmanCollection, runCrmRequest } from "@/actions/rubeus-crm-requests"
import { PageHeader } from "@/components/shared/page-header"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Checkbox } from "@/components/ui/checkbox"
import { Field, FieldDescription, FieldLabel } from "@/components/ui/field"
import { Input } from "@/components/ui/input"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { Skeleton } from "@/components/ui/skeleton"
import { Textarea } from "@/components/ui/textarea"
import { CRM_COLLECTION } from "@/lib/rubeus-crm/collection"
import { toast } from "@/lib/toast"
import type { CrmTarget } from "./crm-search"
import { TargetLabel } from "./target-label"

interface Props {
  targets: CrmTarget[]
  accounts: { id: string; name: string; email: string }[]
}

export function CrmRequests({ targets, accounts }: Props) {
  const [channelId, setChannelId] = useState(targets[0]?.channelId ?? "")
  const [accountId, setAccountId] = useState(accounts[0]?.id ?? "")
  const [requestId, setRequestId] = useState(CRM_COLLECTION[0].id)
  const [values, setValues] = useState<Record<string, string>>({})
  const [confirmHeavy, setConfirmHeavy] = useState(false)
  const [pending, startTransition] = useTransition()
  const [output, setOutput] = useState<{ text: string; note: string; ok: boolean } | null>(null)

  const def = CRM_COLLECTION.find((r) => r.id === requestId)!
  const target = targets.find((t) => t.channelId === channelId)
  const targetItems = targets.map((t) => ({ value: t.channelId, label: <TargetLabel clientName={t.clientName} color={t.clientColor} detail={t.channelName} /> }))
  const requestItems = useMemo(() => CRM_COLLECTION.map((r) => ({ value: r.id, label: `${r.folder} › ${r.name}` })), [])
  const accountItems = accounts.map((a) => ({ value: a.id, label: `${a.name} (${a.email})` }))

  function run() {
    if (!target) return
    startTransition(async () => {
      const res = await runCrmRequest({
        clientId: target.clientId,
        channelId: target.channelId,
        credentialId: def.auth === "session" ? accountId || null : null,
        requestId,
        params: values,
        confirmHeavy,
      })
      if (res.success) setOutput({ text: res.json, note: `${(res.durationMs / 1000).toFixed(1)} s${res.truncated ? " — resposta cortada em 200 mil caracteres" : ""}`, ok: true })
      else setOutput({ text: res.error, note: res.kind, ok: false })
    })
  }

  async function download() {
    const text = await exportCrmPostmanCollection()
    const url = URL.createObjectURL(new Blob([text], { type: "application/json" }))
    const a = document.createElement("a")
    a.href = url
    a.download = "rubeus-crm.postman_collection.json"
    a.click()
    URL.revokeObjectURL(url)
    toast.success("Coleção exportada (sem token)")
  }

  const pick = (items: { value: string; label: React.ReactNode }[], value: string, set: (v: string) => void, width = "w-full") => (
    <Select items={items} value={value} onValueChange={(v) => v && set(v)}>
      <SelectTrigger className={width}>
        <SelectValue />
      </SelectTrigger>
      <SelectContent>
        {items.map((i) => (
          <SelectItem key={i.value} value={i.value}>
            {i.label}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  )

  return (
    <>
      <PageHeader title="Requisições CRM" description="Coleção de requisições de leitura ao CRM. Você informa só os parâmetros: URL, origem, token e sessão são resolvidos no servidor, e o token nunca aparece na resposta.">
        <Button variant="outline" onClick={() => void download()}>
          <Download className="mr-2 h-4 w-4" /> Exportar para o Postman
        </Button>
      </PageHeader>
      {targets.length === 0 ? (
        <p className="rounded-md border p-4 text-sm text-muted-foreground">Nenhum canal/API Rubeus ativo. Cadastre um em Clientes → ações → Canais/API Rubeus.</p>
      ) : (
        <div className="grid gap-6 lg:grid-cols-[minmax(0,26rem)_minmax(0,1fr)]">
          <div className="space-y-4">
            <Field>
              <FieldLabel>Cliente / canal</FieldLabel>
              {pick(targetItems, channelId, setChannelId)}
            </Field>
            <Field>
              <FieldLabel>Requisição</FieldLabel>
              {pick(requestItems, requestId, (v) => (setRequestId(v), setValues({}), setConfirmHeavy(false), setOutput(null)))}
              <FieldDescription>{def.description}</FieldDescription>
            </Field>
            <div className="flex flex-wrap items-center gap-2 text-xs">
              <Badge variant="outline">{def.method}</Badge>
              <code className="break-all">/api/{def.path}</code>
              <Badge variant="secondary">{def.auth === "public" ? "token + origem" : "sessão Rubeus"}</Badge>
            </div>
            {def.auth === "session" &&
              (accounts.length ? (
                <Field>
                  <FieldLabel>Conta Rubeus</FieldLabel>
                  {pick(accountItems, accountId, setAccountId)}
                </Field>
              ) : (
                <p className="text-sm text-muted-foreground">Cadastre uma conta em Rubeus → Contas Rubeus.</p>
              ))}
            {def.fields.map((f) => (
              <Field key={f.key}>
                <FieldLabel htmlFor={`rq-${f.key}`}>
                  {f.label}
                  {f.required ? " *" : ""}
                </FieldLabel>
                <Input id={`rq-${f.key}`} value={values[f.key] ?? f.default ?? ""} maxLength={200} onChange={(e) => setValues((v) => ({ ...v, [f.key]: e.target.value }))} autoComplete="off" />
                {f.hint && <FieldDescription>{f.hint}</FieldDescription>}
              </Field>
            ))}
            {def.heavy && (
              <label className="flex items-start gap-2 text-sm">
                <Checkbox checked={confirmHeavy} onCheckedChange={(c) => setConfirmHeavy(c === true)} />
                <span>Estou ciente: a resposta é muito grande e pesa no CRM do cliente.</span>
              </label>
            )}
            <Button onClick={run} disabled={pending || (def.auth === "session" && !accountId) || (!!def.heavy && !confirmHeavy)}>
              {pending ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <Play className="mr-2 h-4 w-4" />}
              Executar
            </Button>
          </div>
          <div className="min-w-0 space-y-2">
            {pending ? (
              <Skeleton className="h-80 w-full" />
            ) : output ? (
              <>
                <p className={output.ok ? "text-xs text-muted-foreground" : "text-xs text-destructive"}>{output.ok ? `Concluído em ${output.note}` : `Falha (${output.note})`}</p>
                <Textarea readOnly value={output.text} className="h-[32rem] font-mono text-xs" />
              </>
            ) : (
              <p className="rounded-md border p-4 text-sm text-muted-foreground">A resposta aparece aqui, com segredos mascarados (ex.: ********abcd).</p>
            )}
          </div>
        </div>
      )}
    </>
  )
}
