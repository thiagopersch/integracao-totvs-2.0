"use client"

// "Linha do tempo" tab: what happened with the client, and the notes people leave on it.

import { useEffect, useState } from "react"
import Link from "next/link"
import { Loader2, Trash2 } from "lucide-react"
import { addClientNote, deleteClientNote, getClientTimeline, type ClientTimeline } from "@/actions/client-timeline"
import { InsightsError } from "@/components/dashboard/insights/insight-parts"
import { ConfirmDialog } from "@/components/shared/confirm-dialog"
import { Button } from "@/components/ui/button"
import { Card, CardContent } from "@/components/ui/card"
import { DatePicker } from "@/components/ui/date-picker"
import { Field, FieldLabel } from "@/components/ui/field"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { Skeleton } from "@/components/ui/skeleton"
import { Textarea } from "@/components/ui/textarea"
import { toast } from "@/lib/toast"
import { formatDate } from "@/utils/format"
import type { TabProps } from "@/components/clients/dashboard/tabs"

type Item = ClientTimeline["items"][number]
type Type = Item["type"]

const TYPE_LABELS: Record<Type, string> = {
  note: "Anotações",
  demand: "Demandas",
  error: "Erros novos",
  triage: "Triagem de erros",
  spike: "Picos de erros",
  backup: "Backups",
  audit: "Alterações no cadastro",
  meeting: "Reuniões",
}
const TONE: Record<Item["tone"], string> = {
  good: "var(--chart-good)",
  bad: "var(--chart-critical)",
  warn: "var(--chart-warning)",
  neutral: "var(--muted-foreground)",
}
const ALL = "all"

function NoteForm({ clientId, onSaved }: { clientId: string; onSaved: () => void }) {
  const [body, setBody] = useState("")
  const [date, setDate] = useState("")
  const [saving, setSaving] = useState(false)

  async function save() {
    setSaving(true)
    try {
      const result = await addClientNote(clientId, { body, occurredOn: date || undefined })
      if (!result.success) {
        toast.error(result.error)
        return
      }
      setBody("")
      setDate("")
      onSaved()
    } finally {
      setSaving(false)
    }
  }

  return (
    <Card>
      <CardContent className="grid gap-3 md:grid-cols-[1fr_220px_auto] md:items-start">
        <Field>
          <FieldLabel>Nova anotação</FieldLabel>
          <Textarea value={body} onChange={(e) => setBody(e.target.value)} maxLength={4000} rows={2} />
        </Field>
        <Field>
          <FieldLabel>Data (vazio = agora)</FieldLabel>
          <DatePicker value={date} onValueChange={setDate} />
        </Field>
        <Button onClick={() => void save()} disabled={saving || !body.trim()}>
          {saving && <Loader2 className="mr-2 h-4 w-4 animate-spin" />} Anotar
        </Button>
      </CardContent>
    </Card>
  )
}

export function TimelineTab({ clientId }: TabProps) {
  const [type, setType] = useState<Type | null>(null)
  const [version, setVersion] = useState(0)
  const key = `${clientId}:${type ?? ALL}:${version}`
  const [state, setState] = useState<{ key: string; data: ClientTimeline | null; failed: boolean } | null>(null)
  const [loadingMore, setLoadingMore] = useState(false)
  const [removing, setRemoving] = useState<string | null>(null)

  useEffect(() => {
    let alive = true
    getClientTimeline(clientId, { type, cursor: null })
      .then((data) => alive && setState({ key, data, failed: false }))
      .catch(() => alive && setState({ key, data: null, failed: true }))
    return () => {
      alive = false
    }
  }, [clientId, type, key])

  const current = state?.key === key
  if (current && state.failed) return <InsightsError />
  const data = state?.data
  if (!data) return <Skeleton className="h-64 w-full" />

  async function loadMore() {
    if (!data?.next) return
    setLoadingMore(true)
    try {
      const page = await getClientTimeline(clientId, { type, cursor: data.next })
      setState((s) =>
        s?.key === key && s.data ? { ...s, data: { ...page, items: [...s.data.items, ...page.items] } } : s
      )
    } finally {
      setLoadingMore(false)
    }
  }

  async function remove(itemId: string) {
    const result = await deleteClientNote(clientId, itemId.slice("note:".length))
    setRemoving(null)
    if (!result.success) toast.error(result.error)
    setVersion((v) => v + 1)
  }

  const options = [{ value: ALL, label: "Tudo" }, ...data.types.map((value) => ({ value, label: TYPE_LABELS[value] }))]

  return (
    <div className="space-y-4">
      {data.canWrite && <NoteForm clientId={clientId} onSaved={() => setVersion((v) => v + 1)} />}
      <div className="max-w-xs">
        <Field>
          <FieldLabel>Mostrar</FieldLabel>
          <Select
            items={options}
            value={type ?? ALL}
            onValueChange={(v) => setType(!v || v === ALL ? null : (v as Type))}
          >
            <SelectTrigger className="w-full">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {options.map((o) => (
                <SelectItem key={o.value} value={o.value}>
                  {o.label}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </Field>
      </div>

      {!current ? (
        <Skeleton className="h-64 w-full" />
      ) : !data.items.length ? (
        <p className="py-8 text-center text-sm text-muted-foreground">Nada registrado até agora.</p>
      ) : (
        <ol className="space-y-3 border-l border-input pl-4">
          {data.items.map((item) => (
            <li key={item.id} className="relative">
              <span
                aria-hidden
                className="absolute top-1.5 -left-[21px] h-2.5 w-2.5 rounded-full"
                style={{ backgroundColor: TONE[item.tone] }}
              />
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0">
                  <div className="text-sm font-medium break-words">
                    {item.href ? (
                      <Link href={item.href} className="underline decoration-dotted underline-offset-4">
                        {item.title}
                      </Link>
                    ) : (
                      item.title
                    )}
                  </div>
                  {item.detail && <p className="text-sm break-words whitespace-pre-wrap">{item.detail}</p>}
                  <p className="text-xs text-muted-foreground">
                    {formatDate(item.at)}
                    {item.author && ` · ${item.author}`}
                  </p>
                </div>
                {item.type === "note" && data.canWrite && (
                  <Button variant="ghost" size="sm" aria-label="Excluir anotação" onClick={() => setRemoving(item.id)}>
                    <Trash2 className="h-4 w-4" />
                  </Button>
                )}
              </div>
            </li>
          ))}
        </ol>
      )}
      {current && data.next && (
        <Button variant="outline" onClick={() => void loadMore()} disabled={loadingMore}>
          {loadingMore && <Loader2 className="mr-2 h-4 w-4 animate-spin" />} Carregar mais
        </Button>
      )}
      <ConfirmDialog
        open={!!removing}
        onOpenChange={(open) => !open && setRemoving(null)}
        title="Excluir anotação?"
        description="Ela deixa de aparecer na linha do tempo."
        confirmLabel="Excluir"
        variant="destructive"
        onConfirm={() => removing && void remove(removing)}
      />
    </div>
  )
}
