/**
 * "Erros" tab of the client dashboard (components/clients/dashboard/errors-tab.tsx): KPIs, charts,
 * grouped errors with filters (situação, categoria, portal), triage of one group or of the selected
 * ones, the group's occurrences with what Rubeus sent / returned, and the history of the searches.
 */
import { Ionicons } from "@expo/vector-icons"
import { useMemo, useState } from "react"
import { Text, View } from "react-native"

import { errorMessage } from "@/api/client"
import { useRpc, useRpcMutation } from "@/api/rpc"
import {
  colored,
  FAIL_COLOR,
  Heatmap,
  InsightChart,
  KpiCard,
  KpiGrid,
  type ChartRow,
  type Series,
} from "@/components/charts"
import { CodeField } from "@/components/code-field"
import { SheetModal } from "@/components/sheet-modal"
import { Badge, Button, Card, Chip, Muted, Row, SectionTitle, SkeletonList, TextField } from "@/components/ui"
import { useToast } from "@/components/toast"
import { formatDateTime } from "@/lib/format"
import { font, spacing, useTheme } from "@/theme/theme"

import { HOUR_LABELS, periodArg, TabBody, WEEKDAYS, type TabProps } from "./tabs"

type Status = "NEW" | "ANALYSING" | "RESOLVED" | "IGNORED"

const STATUS: Record<Status, { label: string; color: string }> = {
  NEW: { label: "Novo", color: "#dc2626" },
  ANALYSING: { label: "Em análise", color: "#d97706" },
  RESOLVED: { label: "Resolvido", color: "#16a34a" },
  IGNORED: { label: "Ignorado", color: "#64748b" },
}
const STATUS_KEYS = Object.keys(STATUS) as Status[]
const SYNC_STATUS: Record<string, string> = {
  RUNNING: "Buscando",
  DONE: "Concluído",
  FAILED: "Falhou",
  SKIPPED: "Ignorado",
}
const COUNT: Series[] = [{ key: "value", name: "Erros", color: FAIL_COLOR }]

type Group = {
  id: string
  title: string
  category: string
  portals: string[]
  occurrences: number
  status: Status
  firstSeenAt: string
  lastSeenAt: string
}
type Sync = {
  id: string
  day: string
  startedAt: string
  trigger: string
  status: string
  found: number
  newLogs: number
  detailsFetched: number
  error: string | null
}
type ClientErrors = {
  windowLabel?: string | null
  truncated?: boolean
  total: number
  groups: Group[]
  daily: ChartRow[]
  categories: { name: string; value: number }[]
  portals: { name: string; value: number }[]
  processes: { name: string; value: number }[]
  durations: ChartRow[]
  syncs: Sync[]
  heatmap: number[][]
}
export type Occurrence = {
  id: number
  created_at: string
  description: string | null
  person_name: string | null
  portal_title: string | null
  selective_process_title: string | null
  duration: number | null
  hasDetail: boolean
}
type GroupDetail = {
  id: string
  title: string
  total: number
  status: Status
  occurrences: Occurrence[]
  events: { id: string; toStatus: Status; userName: string | null; createdAt: string; note: string | null }[]
}
type LogDetail = {
  id: number
  created_at: string
  user_name: string | null
  observation: string | null
  stage_title: string | null
  step_title: string | null
  log_location_title: string | null
  sent: string | null
  result: string | null
  sent_truncated?: boolean
  result_truncated?: boolean
}

const statusBadge = (status: Status) => <Badge label={STATUS[status].label} color={STATUS[status].color} />

function StatusForm({
  clientId,
  groupIds,
  current,
  onSaved,
}: {
  clientId: string
  groupIds: string[]
  current?: Status
  onSaved: () => void
}) {
  const toast = useToast()
  const [status, setStatus] = useState<Status>(current ?? "ANALYSING")
  const [note, setNote] = useState("")
  const save = useRpcMutation<{ success: boolean; changed?: number; error?: string }>("clients.setErrorStatus")
  return (
    <View style={{ gap: spacing.md }}>
      <Muted>Situação</Muted>
      <Row wrap gap={spacing.sm}>
        {STATUS_KEYS.map((key) => (
          <Chip key={key} label={STATUS[key].label} selected={status === key} onPress={() => setStatus(key)} />
        ))}
      </Row>
      <TextField label="Anotação (opcional)" value={note} onChangeText={setNote} multiline maxLength={2000} />
      <Button
        title="Salvar"
        loading={save.isPending}
        onPress={() =>
          save.mutate([clientId, { groupIds, status, note: note || undefined }], {
            onSuccess: (result) => {
              toast(result.changed ? "Triagem atualizada" : "Nada mudou")
              setNote("")
              onSaved()
            },
            onError: (error) => toast(errorMessage(error), "error"),
          })
        }
      />
    </View>
  )
}

/** What one stored log sent and got back (also used by the client's "Logs" page). */
export function LogDetailSheet({
  clientId,
  log,
  onClose,
}: {
  clientId: string
  log: Occurrence | null
  onClose: () => void
}) {
  const query = useRpc<{ success: boolean; details: LogDetail[] }>("clients.logDetail", [clientId, log?.id], {
    enabled: !!log?.hasDetail,
  })
  const detail = query.data?.details?.[0]
  return (
    <SheetModal visible={!!log} title={log ? formatDateTime(log.created_at) : ""} onClose={onClose}>
      {log ? (
        <View style={{ gap: spacing.md }}>
          <Muted>{log.description || "-"}</Muted>
          <Muted>
            {[log.person_name, log.portal_title, log.selective_process_title].filter(Boolean).join(" · ") || "-"}
          </Muted>
          {!log.hasDetail ? (
            <Muted>O retorno desta ocorrência não foi salvo.</Muted>
          ) : !detail ? (
            <SkeletonList count={2} height={120} />
          ) : (
            <>
              {[detail.stage_title, detail.step_title, detail.log_location_title].some(Boolean) ? (
                <Muted>
                  {[detail.stage_title, detail.step_title, detail.log_location_title].filter(Boolean).join(" › ")}
                </Muted>
              ) : null}
              {detail.observation ? <Muted>{detail.observation}</Muted> : null}
              <CodeField
                label={`Enviado${detail.sent_truncated ? " (cortado)" : ""}`}
                value={detail.sent ?? ""}
                readOnly
              />
              <CodeField
                label={`Retornado${detail.result_truncated ? " (cortado)" : ""}`}
                value={detail.result ?? ""}
                readOnly
              />
            </>
          )}
        </View>
      ) : null}
    </SheetModal>
  )
}

function GroupSheet({ clientId, groupId, onClose }: { clientId: string; groupId: string | null; onClose: () => void }) {
  const { colors } = useTheme()
  const query = useRpc<GroupDetail | null>("clients.errorGroup", [clientId, groupId], { enabled: !!groupId })
  const [search, setSearch] = useState("")
  const [selected, setSelected] = useState<Occurrence | null>(null)
  const group = query.data
  const occurrences = (group?.occurrences ?? []).filter((o) =>
    !search.trim()
      ? true
      : [o.description, o.person_name, o.portal_title, o.selective_process_title]
          .join(" ")
          .toLowerCase()
          .includes(search.trim().toLowerCase())
  )
  return (
    <SheetModal visible={!!groupId} title={group?.title ?? "Carregando..."} onClose={onClose}>
      {!group ? (
        <SkeletonList count={3} />
      ) : (
        <View style={{ gap: spacing.lg }}>
          <Muted>{group.total} ocorrência(s) guardada(s). Toque em uma para ver o que foi enviado e retornado.</Muted>
          <StatusForm
            key={group.status}
            clientId={clientId}
            groupIds={[group.id]}
            current={group.status}
            onSaved={() => void query.refetch()}
          />
          <SectionTitle>Ocorrências</SectionTitle>
          <TextField label="Buscar ocorrência" value={search} onChangeText={setSearch} />
          {!occurrences.length ? <Muted>Nenhuma ocorrência guardada.</Muted> : null}
          {occurrences.map((o) => (
            <Card key={o.id} onPress={() => setSelected(o)} style={{ gap: 2 }}>
              <Text style={[font.small, { color: colors.text, fontWeight: "600" }]}>
                {formatDateTime(o.created_at)}
              </Text>
              <Text style={[font.small, { color: colors.text }]} numberOfLines={3}>
                {o.description || "-"}
              </Text>
              <Muted numberOfLines={2}>
                {[o.person_name, o.portal_title, o.selective_process_title].filter(Boolean).join(" · ") || "-"}
                {o.hasDetail ? " · Retorno salvo" : ""}
              </Muted>
            </Card>
          ))}
          <SectionTitle>Histórico da triagem</SectionTitle>
          {!group.events.length ? <Muted>Sem alterações até agora.</Muted> : null}
          {group.events.map((event) => (
            <View key={event.id} style={{ gap: 4 }}>
              <Row gap={spacing.sm}>
                {statusBadge(event.toStatus)}
                <Muted>
                  {event.userName ?? "Automático"} · {formatDateTime(event.createdAt)}
                </Muted>
              </Row>
              {event.note ? <Text style={[font.small, { color: colors.text }]}>{event.note}</Text> : null}
            </View>
          ))}
        </View>
      )}
      <LogDetailSheet clientId={clientId} log={selected} onClose={() => setSelected(null)} />
    </SheetModal>
  )
}

const ALL = "all"

function GroupsList({ clientId, groups, onChanged }: { clientId: string; groups: Group[]; onChanged: () => void }) {
  const { colors } = useTheme()
  const empty = { status: ALL, category: ALL, portal: ALL }
  const [filter, setFilter] = useState(empty)
  const [draft, setDraft] = useState(empty)
  const [filtersOpen, setFiltersOpen] = useState(false)
  const [search, setSearch] = useState("")
  const [open, setOpen] = useState<string | null>(null)
  const [selecting, setSelecting] = useState(false)
  const [picked, setPicked] = useState<string[]>([])
  const [bulkOpen, setBulkOpen] = useState(false)
  const categories = useMemo(
    () => [...new Set(groups.map((g) => g.category))].sort((a, b) => a.localeCompare(b, "pt-BR")),
    [groups]
  )
  const portals = useMemo(
    () => [...new Set(groups.flatMap((g) => g.portals))].sort((a, b) => a.localeCompare(b, "pt-BR")),
    [groups]
  )
  const filtered = groups.filter(
    (g) =>
      (filter.status === ALL || g.status === filter.status) &&
      (filter.category === ALL || g.category === filter.category) &&
      (filter.portal === ALL || g.portals.includes(filter.portal)) &&
      (!search.trim() || g.title.toLowerCase().includes(search.trim().toLowerCase()))
  )
  const active = Object.values(filter).filter((v) => v !== ALL).length
  const toggle = (id: string) => setPicked((p) => (p.includes(id) ? p.filter((x) => x !== id) : [...p, id]))

  const choice = (
    label: string,
    key: keyof typeof empty,
    options: { id: string; name: string }[],
    allLabel: string
  ) => (
    <View style={{ gap: spacing.sm }}>
      <Muted>{label}</Muted>
      <Row wrap gap={spacing.sm}>
        <Chip label={allLabel} selected={draft[key] === ALL} onPress={() => setDraft((d) => ({ ...d, [key]: ALL }))} />
        {options.map((o) => (
          <Chip
            key={o.id}
            label={o.name}
            selected={draft[key] === o.id}
            onPress={() => setDraft((d) => ({ ...d, [key]: o.id }))}
          />
        ))}
      </Row>
    </View>
  )

  return (
    <View style={{ gap: spacing.md }}>
      <SectionTitle>Erros agrupados</SectionTitle>
      <TextField label="Buscar no texto do erro" value={search} onChangeText={setSearch} />
      <Row wrap gap={spacing.sm}>
        <Chip
          label={active ? `${active} filtro(s)` : "Filtros"}
          icon="filter"
          selected={!!active}
          onPress={() => {
            setDraft(filter)
            setFiltersOpen(true)
          }}
        />
        {active ? <Chip label="Limpar" icon="close" onPress={() => setFilter(empty)} /> : null}
        <Chip
          label={selecting ? "Cancelar seleção" : "Selecionar"}
          icon="checkbox-outline"
          selected={selecting}
          onPress={() => {
            setSelecting((s) => !s)
            setPicked([])
          }}
        />
        {selecting && picked.length ? (
          <Chip label={`Alterar situação (${picked.length})`} icon="create-outline" onPress={() => setBulkOpen(true)} />
        ) : null}
      </Row>
      {!filtered.length ? <Muted>Nenhum erro no período.</Muted> : null}
      {filtered.map((g) => (
        <Card key={g.id} onPress={() => (selecting ? toggle(g.id) : setOpen(g.id))} style={{ gap: 4 }}>
          <Row gap={spacing.sm} style={{ alignItems: "flex-start" }}>
            {selecting ? (
              <Ionicons
                name={picked.includes(g.id) ? "checkbox" : "square-outline"}
                size={20}
                color={picked.includes(g.id) ? colors.primary : colors.muted}
              />
            ) : null}
            <Text style={[font.small, { color: colors.text, fontWeight: "600", flex: 1 }]} numberOfLines={4}>
              {g.title}
            </Text>
          </Row>
          <Row wrap gap={spacing.sm}>
            {statusBadge(g.status)}
            <Badge label={g.category} color={colors.muted} />
            <Badge label={`${g.occurrences} no período`} color={FAIL_COLOR} />
          </Row>
          <Muted>
            Última vez {formatDateTime(g.lastSeenAt)} · Primeira vez {formatDateTime(g.firstSeenAt)}
          </Muted>
        </Card>
      ))}
      <SheetModal
        visible={filtersOpen}
        title="Filtros"
        onClose={() => setFiltersOpen(false)}
        onClear={() => setDraft(empty)}
        onApply={() => {
          setFilter(draft)
          setFiltersOpen(false)
        }}
      >
        <View style={{ gap: spacing.lg }}>
          {choice(
            "Situação",
            "status",
            STATUS_KEYS.map((k) => ({ id: k, name: STATUS[k].label })),
            "Todas"
          )}
          {choice(
            "Categoria",
            "category",
            categories.map((c) => ({ id: c, name: c })),
            "Todas"
          )}
          {choice(
            "Portal",
            "portal",
            portals.map((p) => ({ id: p, name: p })),
            "Todos"
          )}
        </View>
      </SheetModal>
      <SheetModal visible={bulkOpen} title={`Alterar ${picked.length} erro(s)`} onClose={() => setBulkOpen(false)}>
        <View style={{ gap: spacing.md }}>
          <Muted>A situação e a anotação valem para todos os selecionados.</Muted>
          <StatusForm
            clientId={clientId}
            groupIds={picked}
            onSaved={() => {
              setBulkOpen(false)
              setPicked([])
              setSelecting(false)
              onChanged()
            }}
          />
        </View>
      </SheetModal>
      <GroupSheet
        clientId={clientId}
        groupId={open}
        onClose={() => {
          setOpen(null)
          onChanged()
        }}
      />
    </View>
  )
}

function SyncList({ syncs }: { syncs: Sync[] }) {
  const { colors } = useTheme()
  return (
    <View style={{ gap: spacing.sm }}>
      <SectionTitle>Buscas da rotina</SectionTitle>
      {!syncs.length ? <Muted>A rotina ainda não buscou este cliente.</Muted> : null}
      {syncs.map((s) => (
        <Card key={s.id} style={{ gap: 2 }}>
          <Row style={{ justifyContent: "space-between" }}>
            <Text style={[font.small, { color: colors.text, fontWeight: "600" }]}>{formatDateTime(s.startedAt)}</Text>
            <Muted>{SYNC_STATUS[s.status] ?? s.status}</Muted>
          </Row>
          <Muted>
            {s.trigger === "SCHEDULE" ? "Agendada" : "Manual"} · {s.found} no período · {s.newLogs} novos ·{" "}
            {s.detailsFetched} retornos salvos
          </Muted>
          {s.error ? <Muted>{s.error}</Muted> : null}
        </Card>
      ))}
    </View>
  )
}

export function ErrorsTab({ clientId, period }: TabProps) {
  const query = useRpc<ClientErrors>("clients.errors", [clientId, periodArg(period)])
  return (
    <TabBody query={query}>
      {(data, pending) => {
        const count = (status: Status) => data.groups.filter((g) => g.status === status).length
        return (
          <>
            {data.windowLabel ? <Muted>{data.windowLabel}</Muted> : null}
            {data.truncated ? <Muted>Os gráficos consideram os 20.000 erros mais recentes do período.</Muted> : null}
            <KpiGrid>
              <KpiCard
                title="Erros no período"
                value={data.total}
                tone={data.total ? "bad" : "good"}
                pending={pending}
              />
              <KpiCard title="Erros distintos" value={data.groups.length} pending={pending} />
              <KpiCard
                title="Novos (sem triagem)"
                value={count("NEW")}
                tone={count("NEW") ? "warn" : "good"}
                pending={pending}
              />
              <KpiCard title="Em análise" value={count("ANALYSING")} pending={pending} />
            </KpiGrid>
            <InsightChart
              title="Erros por dia"
              data={data.daily}
              nameKey="day"
              series={[{ key: "errors", name: "Erros", color: FAIL_COLOR }]}
              emptyMessage="Nenhum erro guardado no período"
            />
            <InsightChart
              title="Por categoria"
              data={colored(data.categories)}
              series={COUNT}
              colorKey="color"
              kind="bar-h"
            />
            <InsightChart
              title="Por portal"
              data={colored(data.portals)}
              series={COUNT}
              colorKey="color"
              kind="donut"
            />
            <InsightChart
              title="Por processo seletivo"
              data={colored(data.processes)}
              series={COUNT}
              colorKey="color"
              kind="bar-h"
            />
            <InsightChart title="Duração das chamadas com erro" data={data.durations} series={COUNT} />
            <InsightChart
              title="Erros novos por busca"
              data={[...data.syncs].reverse().map((s) => ({ day: s.day, novos: s.newLogs }))}
              nameKey="day"
              series={[{ key: "novos", name: "Novos", color: "cat-4" }]}
              emptyMessage="A rotina ainda não buscou este cliente"
            />
            <Heatmap
              title="Quando os erros acontecem"
              values={data.heatmap}
              rowLabels={WEEKDAYS}
              colLabels={HOUR_LABELS}
              unit="erros"
              color={FAIL_COLOR}
            />
            <GroupsList clientId={clientId} groups={data.groups} onChanged={() => void query.refetch()} />
            <SyncList syncs={data.syncs} />
          </>
        )
      }}
    </TabBody>
  )
}
