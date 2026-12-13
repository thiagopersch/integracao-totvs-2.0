/**
 * "Linha do tempo" tab (components/clients/dashboard/timeline-tab.tsx): what happened with the
 * client and the notes people leave on it, as a list (paged) or as charts of the last 12 months.
 */
import { router } from "expo-router"
import { useState } from "react"
import { Alert, Text, View } from "react-native"

import { errorMessage } from "@/api/client"
import { rpc, useRpc, useRpcMutation } from "@/api/rpc"
import { InsightChart, OK_COLOR, FAIL_COLOR, WARN_COLOR, type ChartRow } from "@/components/charts"
import { DateField } from "@/components/datetime"
import { useToast } from "@/components/toast"
import { Button, Card, Chip, IconButton, Muted, Row, SegmentedControl, SkeletonList, TextField } from "@/components/ui"
import { formatDateTime } from "@/lib/format"
import { routeForHref } from "@/lib/nav"
import { font, spacing, useTheme } from "@/theme/theme"

import type { TabProps } from "./tabs"

type Type = "note" | "demand" | "error" | "triage" | "spike" | "backup" | "audit" | "meeting"
type Item = {
  id: string
  type: Type
  tone: "good" | "bad" | "warn" | "neutral"
  title: string
  detail: string | null
  at: string
  author: string | null
  href: string | null
}
type Timeline = { items: Item[]; next: string | null; types: Type[]; canWrite: boolean }
type TimelineChart = { types: Type[]; rows: ChartRow[] }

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
const TYPES = Object.keys(TYPE_LABELS) as Type[]
const colorOf = (type: Type) => `cat-${TYPES.indexOf(type) + 1}`

function Charts({ clientId, type }: { clientId: string; type: Type | null }) {
  const query = useRpc<TimelineChart>("clients.timelineChart", [clientId, { type }])
  if (!query.data) return <SkeletonList count={2} height={200} />
  const { types, rows } = query.data
  const totals = types
    .map((t) => ({
      type: t,
      name: TYPE_LABELS[t],
      value: rows.reduce((sum, row) => sum + Number(row[t] ?? 0), 0),
      color: colorOf(t),
    }))
    .filter((t) => t.value > 0)
  const empty = "Nada registrado nos últimos 12 meses"
  return (
    <View style={{ gap: spacing.md }}>
      <InsightChart
        title="Eventos por mês (últimos 12 meses)"
        data={totals.length ? rows : []}
        nameKey="month"
        series={totals.map((t) => ({ key: t.type, name: t.name, color: t.color }))}
        allowedKinds={["bar-v", "line"]}
        stacked
        emptyMessage={empty}
      />
      <InsightChart
        title="Eventos por tipo (últimos 12 meses)"
        data={totals}
        series={[{ key: "value", name: "Eventos" }]}
        colorKey="color"
        kind="donut"
        emptyMessage={empty}
      />
    </View>
  )
}

function NoteForm({ clientId }: { clientId: string }) {
  const toast = useToast()
  const [body, setBody] = useState("")
  const [date, setDate] = useState("")
  const add = useRpcMutation<{ success: boolean; error?: string }>("clients.addNote")
  return (
    <Card style={{ gap: spacing.md }}>
      <TextField label="Nova anotação" value={body} onChangeText={setBody} multiline maxLength={4000} />
      <DateField label="Data (vazio = agora)" value={date} onChange={setDate} />
      <Button
        title="Anotar"
        loading={add.isPending}
        disabled={!body.trim()}
        onPress={() =>
          add.mutate([clientId, { body, occurredOn: date || undefined }], {
            onSuccess: () => {
              setBody("")
              setDate("")
              toast("Anotação registrada")
            },
            onError: (error) => toast(errorMessage(error), "error"),
          })
        }
      />
    </Card>
  )
}

export function TimelineTab({ clientId }: TabProps) {
  const { colors } = useTheme()
  const toast = useToast()
  const [type, setType] = useState<Type | null>(null)
  const [view, setView] = useState<"list" | "chart">("list")
  const query = useRpc<Timeline>("clients.timeline", [clientId, { type, cursor: null }])
  const [more, setMore] = useState<{ key: string; items: Item[]; next: string | null } | null>(null)
  const [loadingMore, setLoadingMore] = useState(false)
  const remove = useRpcMutation<{ success: boolean; error?: string }>("clients.deleteNote")
  const key = `${type ?? "all"}:${query.dataUpdatedAt}`
  const data = query.data
  if (!data) return <SkeletonList count={4} />

  const extra = more?.key === key ? more : null
  const items = [...data.items, ...(extra?.items ?? [])]
  const next = extra ? extra.next : data.next
  const tone = { good: OK_COLOR, bad: FAIL_COLOR, warn: WARN_COLOR, neutral: colors.muted }

  const loadMore = async () => {
    if (!next) return
    setLoadingMore(true)
    try {
      const page = await rpc<Timeline>("clients.timeline", clientId, { type, cursor: next })
      setMore({ key, items: [...(extra?.items ?? []), ...page.items], next: page.next })
    } catch (error) {
      toast(errorMessage(error), "error")
    } finally {
      setLoadingMore(false)
    }
  }

  const confirmRemove = (item: Item) =>
    Alert.alert("Excluir anotação?", "Ela deixa de aparecer na linha do tempo.", [
      { text: "Cancelar", style: "cancel" },
      {
        text: "Excluir",
        style: "destructive",
        onPress: () =>
          remove.mutate([clientId, item.id.slice("note:".length)], {
            onError: (error) => toast(errorMessage(error), "error"),
          }),
      },
    ])

  return (
    <View style={{ gap: spacing.md }}>
      {data.canWrite ? <NoteForm clientId={clientId} /> : null}
      <Muted>Mostrar</Muted>
      <Row wrap gap={spacing.sm}>
        <Chip label="Tudo" selected={!type} onPress={() => setType(null)} />
        {data.types.map((t) => (
          <Chip key={t} label={TYPE_LABELS[t]} selected={type === t} onPress={() => setType(t)} />
        ))}
      </Row>
      <SegmentedControl
        value={view}
        onChange={setView}
        options={[
          { value: "list", label: "Lista" },
          { value: "chart", label: "Gráfico" },
        ]}
      />
      {view === "chart" ? (
        <Charts clientId={clientId} type={type} />
      ) : !items.length ? (
        <Muted>Nada registrado até agora.</Muted>
      ) : (
        items.map((item) => {
          const target = item.href ? routeForHref(item.href) : null
          return (
            <Card key={item.id} onPress={target ? () => router.push(target) : undefined} style={{ gap: 4 }}>
              <Row gap={spacing.sm} style={{ alignItems: "flex-start" }}>
                <View
                  style={{ width: 10, height: 10, borderRadius: 5, marginTop: 5, backgroundColor: tone[item.tone] }}
                />
                <View style={{ flex: 1, gap: 2 }}>
                  <Text style={[font.small, { color: target ? colors.primary : colors.text, fontWeight: "600" }]}>
                    {item.title}
                  </Text>
                  {item.detail ? <Text style={[font.small, { color: colors.text }]}>{item.detail}</Text> : null}
                  <Muted>
                    {formatDateTime(item.at)}
                    {item.author ? ` · ${item.author}` : ""}
                  </Muted>
                </View>
                {item.type === "note" && data.canWrite ? (
                  <IconButton icon="trash-outline" label="Excluir anotação" onPress={() => confirmRemove(item)} />
                ) : null}
              </Row>
            </Card>
          )
        })
      )}
      {view === "list" && next ? (
        <Button title="Carregar mais" variant="secondary" loading={loadingMore} onPress={() => void loadMore()} />
      ) : null}
    </View>
  )
}
