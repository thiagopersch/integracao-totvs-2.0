"use client"

import { useMemo, useRef, useState } from "react"
import { Download, Loader2, Play, Square } from "lucide-react"
import { exportCrmPostmanCollection, runCrmRequest } from "@/actions/rubeus-crm-requests"
import { PageHeader } from "@/components/shared/page-header"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Checkbox } from "@/components/ui/checkbox"
import { Field, FieldDescription, FieldLabel } from "@/components/ui/field"
import { Input } from "@/components/ui/input"
import { Combobox, type ComboboxItem } from "@/components/ui/combobox"
import { Skeleton } from "@/components/ui/skeleton"
import { CRM_COLLECTION } from "@/lib/rubeus-crm/collection"
import { statusLabel, type StatusTone } from "@/lib/rubeus-crm/response-views"
import { toast } from "@/lib/toast"
import type { CrmTarget } from "./crm-search"
import { ResponseViewer } from "./response-viewer"
import { TargetLabel } from "./target-label"

type Output =
  | { ok: true; text: string; durationMs: number; truncated: boolean; httpStatus: number; key: number }
  | { ok: false; text: string; kind: string; httpStatus?: number; key: number }

const TONE_VARIANT: Record<StatusTone, "success" | "secondary" | "destructive" | "outline"> = { success: "success", warning: "secondary", danger: "destructive", muted: "outline" }

function StatusBadge({ status }: { status: number }) {
  const { text, tone } = statusLabel(status)
  return (
    <Badge variant={TONE_VARIANT[tone]} className={tone === "warning" ? "bg-amber-500/15 text-amber-700 dark:text-amber-300" : undefined}>
      HTTP {text}
    </Badge>
  )
}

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
  // Server Actions cannot be aborted, so "Parar" frees the screen and drops the late answer (runId no longer matches).
  const [pending, setPending] = useState(false)
  const runId = useRef(0)
  const [output, setOutput] = useState<Output | null>(null)

  const def = CRM_COLLECTION.find((r) => r.id === requestId)!
  const target = targets.find((t) => t.channelId === channelId)
  const targetItems = useMemo<ComboboxItem[]>(() => targets.map((t) => ({ value: t.channelId, label: `${t.clientName} · ${t.channelName}`, group: t.clientName })), [targets])
  const requestItems = useMemo<ComboboxItem[]>(() => CRM_COLLECTION.map((r) => ({ value: r.id, label: r.name, group: r.folder })), [])
  const accountItems = useMemo<ComboboxItem[]>(() => accounts.map((a) => ({ value: a.id, label: `${a.name} (${a.email})` })), [accounts])

  async function run() {
    if (!target) return
    const id = ++runId.current
    setPending(true)
    try {
      const res = await runCrmRequest({
        clientId: target.clientId,
        channelId: target.channelId,
        credentialId: def.auth === "session" ? accountId || null : null,
        requestId,
        params: values,
        confirmHeavy,
      })
      if (id !== runId.current) return
      if (res.success) setOutput({ ok: true, text: res.json, durationMs: res.durationMs, truncated: res.truncated, httpStatus: res.httpStatus, key: id })
      else setOutput({ ok: false, text: res.error, kind: res.kind, httpStatus: res.httpStatus, key: id })
    } catch {
      if (id === runId.current) setOutput({ ok: false, text: "Falha ao executar a requisição.", kind: "invalid", key: id })
    } finally {
      if (id === runId.current) setPending(false)
    }
  }

  function stop() {
    runId.current++
    setPending(false)
    setOutput(null)
    toast.info("Requisição cancelada")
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
              <Combobox
                items={targetItems}
                value={channelId}
                onValueChange={(v) => v && setChannelId(v)}
                placeholder="Buscar cliente ou canal..."
                renderItem={(item) => <span className="truncate">{targets.find((t) => t.channelId === item.value)?.channelName ?? item.label}</span>}
                renderValue={(item) => {
                  const t = targets.find((x) => x.channelId === item.value)
                  return t ? <TargetLabel clientName={t.clientName} color={t.clientColor} detail={t.channelName} /> : item.label
                }}
              />
            </Field>
            <Field>
              <FieldLabel>Requisição</FieldLabel>
              <Combobox
                items={requestItems}
                value={requestId}
                onValueChange={(v) => {
                  if (!v || v === requestId) return
                  setRequestId(v)
                  setValues({})
                  setConfirmHeavy(false)
                  setOutput(null)
                }}
                placeholder="Buscar requisição..."
              />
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
                  <Combobox items={accountItems} value={accountId} onValueChange={(v) => v && setAccountId(v)} placeholder="Buscar conta..." />
                </Field>
              ) : (
                <p className="text-sm text-muted-foreground">Cadastre uma conta em Administração → Gerais → Rubeus → Contas Rubeus.</p>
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
            <div className="flex items-center gap-2">
              <Button variant="outline" onClick={stop} disabled={!pending}>
                <Square className="mr-2 h-4 w-4" />
                Parar
              </Button>
              <Button onClick={() => void run()} disabled={pending || (def.auth === "session" && !accountId) || (!!def.heavy && !confirmHeavy)}>
                {pending ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <Play className="mr-2 h-4 w-4" />}
                Executar
              </Button>
            </div>
          </div>
          <div className="min-w-0 space-y-2">
            {pending ? (
              <Skeleton className="h-80 w-full" />
            ) : output ? (
              <>
                <div className="flex flex-wrap items-center gap-2 text-xs">
                  {output.ok ? <span className="text-muted-foreground">Concluído em {(output.durationMs / 1000).toFixed(1)} s</span> : <span className="text-destructive">Falha ({output.kind})</span>}
                  {output.httpStatus !== undefined && <StatusBadge status={output.httpStatus} />}
                  {output.ok && output.truncated && <span className="text-muted-foreground">resposta cortada em 200 mil caracteres</span>}
                </div>
                {output.ok ? <ResponseViewer text={output.text} runKey={output.key} truncated={output.truncated} /> : <p className="rounded-md border border-destructive/40 p-4 text-sm text-destructive">{output.text}</p>}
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
