/** Backups of one filter (web totvs/backups/[filterId]): sentences, history, view and restore. */
import { Stack, useLocalSearchParams } from "expo-router"
import { useState } from "react"
import { Alert, View } from "react-native"

import { errorMessage } from "@/api/client"
import { rpc, rpcWithTimeout, useRpc, useRpcList } from "@/api/rpc"
import { useSession } from "@/auth/session"
import { CodeField } from "@/components/code-field"
import { DateField } from "@/components/datetime"
import { PickerField } from "@/components/picker"
import { SheetModal } from "@/components/sheet-modal"
import { useToast } from "@/components/toast"
import {
  Badge,
  Banner,
  Button,
  Card,
  Chip,
  EmptyState,
  ErrorState,
  IconButton,
  Muted,
  Row,
  Screen,
  SectionTitle,
  SegmentedControl,
  SkeletonList,
  TextField,
} from "@/components/ui"
import { shareText } from "@/lib/files"
import { formatDateTime } from "@/lib/format"
import { ActionSheet, type Action } from "@/modules/projects/action-sheet"
import { spacing } from "@/theme/theme"

type Header = { id: string; filter: string; tbcId: string; client: string; tbc: string }
type Backup = {
  id: string
  codeSentence: string | null
  codColigada: string | null
  codSystem: string | null
  nameSentence: string | null
  createdAt: string
  restoreStatus: string
}
type Run = { id: string; startedAt: string }
type Scope = { type: "filter-latest" | "run" | "single"; id: string }
type Sheet =
  | { kind: "view"; backup: Backup }
  | { kind: "history"; code: string }
  | { kind: "run"; run: Run }
  | { kind: "restore"; scope: Scope }
  | { kind: "generate" }
  | { kind: "filters" }
  | null

const STATUS: Record<string, [string, string]> = {
  NOT_RESTORED: ["Não restaurado", "#64748b"],
  RESTORED: ["Restaurado", "#22c55e"],
  ERROR: ["Erro ao restaurar", "#ef4444"],
}
const SORTS = [
  ["codeSentence", "Código"],
  ["nameSentence", "Nome"],
  ["codColigada", "Coligada"],
  ["codSystem", "Sistema"],
  ["createdAt", "Data"],
  ["restoreStatus", "Restauração"],
] as const

function SentenceCard({ backup, onPress }: { backup: Backup; onPress: () => void }) {
  const [label, color] = STATUS[backup.restoreStatus] ?? ["-", "#64748b"]
  return (
    <Card onPress={onPress} style={{ gap: spacing.xs }}>
      <SectionTitle>{backup.codeSentence ?? "-"}</SectionTitle>
      <Muted>{backup.nameSentence ?? "-"}</Muted>
      <Muted>
        Coligada {backup.codColigada ?? "-"} · Sistema {backup.codSystem ?? "-"} · {formatDateTime(backup.createdAt)}
      </Muted>
      <Row>
        <Badge label={label} color={color} />
      </Row>
    </Card>
  )
}

/** SQL of one saved version. */
function ViewSheet({ backup, canRestore, onRestore, onClose }: { backup: Backup; canRestore: boolean; onRestore: () => void; onClose: () => void }) {
  const content = useRpc<string | null>("backups.content", [backup.id])
  const sql = content.data ?? ""
  return (
    <SheetModal visible title={backup.codeSentence ?? "Sentença"} onClose={onClose}>
      <Muted>{backup.nameSentence}</Muted>
      <Muted>{formatDateTime(backup.createdAt)}</Muted>
      {content.isPending ? (
        <SkeletonList height={48} />
      ) : content.isError ? (
        <Banner tone="error" message={errorMessage(content.error)} />
      ) : (
        <>
          <CodeField value={sql} readOnly language="sql" />
          <Button title="Compartilhar SQL" icon="share-outline" variant="secondary" onPress={() => void shareText(sql, `${backup.codeSentence ?? "sentenca"}.sql`)} />
        </>
      )}
      {canRestore ? <Button title="Restaurar esta versão" icon="refresh" onPress={onRestore} /> : null}
    </SheetModal>
  )
}

function VersionsSheet({
  title,
  name,
  args,
  onView,
  onClose,
}: {
  title: string
  name: "backups.history" | "backups.runSentences"
  args: string[]
  onView: (backup: Backup) => void
  onClose: () => void
}) {
  const list = useRpc<Backup[]>(name, args)
  const [search, setSearch] = useState("")
  const [newestFirst, setNewestFirst] = useState(true)
  const term = search.trim().toLowerCase()
  const history = name === "backups.history"
  const rows = (list.data ?? [])
    .filter((b) => !term || `${b.codeSentence} ${b.nameSentence}`.toLowerCase().includes(term))
    .sort((a, b) =>
      history
        ? (newestFirst ? -1 : 1) * a.createdAt.localeCompare(b.createdAt)
        : (newestFirst ? 1 : -1) * (a.codeSentence ?? "").localeCompare(b.codeSentence ?? "")
    )
  return (
    <SheetModal visible title={title} onClose={onClose}>
      <TextField label="Buscar por código ou nome" value={search} onChangeText={setSearch} autoCorrect={false} />
      <Row>
        <Chip
          label={history ? (newestFirst ? "Mais recentes primeiro" : "Mais antigas primeiro") : newestFirst ? "Código A–Z" : "Código Z–A"}
          selected
          onPress={() => setNewestFirst((v) => !v)}
        />
      </Row>
      {list.isPending ? <SkeletonList height={72} /> : null}
      {list.isError ? <Banner tone="error" message={errorMessage(list.error)} /> : null}
      {rows.map((b) => (
        <SentenceCard key={b.id} backup={b} onPress={() => onView(b)} />
      ))}
      {list.data && !rows.length ? <Muted>Nenhuma sentença encontrada.</Muted> : null}
    </SheetModal>
  )
}

/** Restoring overwrites sentences on a live RM: choose the target TBC and confirm with the password. */
function RestoreSheet({ header, scope, onClose, onDone }: { header: Header; scope: Scope; onClose: () => void; onDone: () => void }) {
  const toast = useToast()
  const tbcs = useRpc<{ id: string; name: string; client?: { name: string } | null }[]>("backups.tbcOptions")
  const [target, setTarget] = useState("own")
  const [other, setOther] = useState("")
  const [password, setPassword] = useState("")
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const targetId = target === "own" ? header.tbcId : other

  const run = async () => {
    setBusy(true)
    setError(null)
    try {
      const result = await rpcWithTimeout<{ restored?: number; failed?: unknown[] }>(300_000, "backups.restore", scope, targetId, password)
      setPassword("")
      const failed = result.failed?.length ?? 0
      if (failed) {
        Alert.alert("Restauração", `${result.restored ?? 0} consulta(s) restaurada(s), ${failed} com erro. Veja os detalhes em Rastreamento de Atividades.`)
      } else {
        toast(`${result.restored ?? 0} consulta(s) restaurada(s) com sucesso`)
      }
      onDone()
    } catch (e) {
      setError(errorMessage(e))
    } finally {
      setBusy(false)
    }
  }

  return (
    <SheetModal
      visible
      title="Restaurar backup"
      onClose={onClose}
      applyLabel="Confirmar restauração"
      applyLoading={busy}
      applyDisabled={!targetId || !password}
      onApply={() => void run()}
    >
      <Muted>
        {header.client} · {header.tbc} · {header.filter}
      </Muted>
      <SegmentedControl value={target} onChange={setTarget} options={[{ value: "own", label: "Próprio TBC" }, { value: "other", label: "Outro TBC" }]} />
      {target === "other" ? (
        <PickerField
          label="TBC de destino"
          options={(tbcs.data ?? []).filter((t) => t.id !== header.tbcId).map((t) => ({ id: t.id, name: [t.client?.name, t.name].filter(Boolean).join(" | ") }))}
          value={other ? [other] : []}
          onChange={(ids) => setOther(ids[0] ?? "")}
        />
      ) : null}
      <Banner tone="warning" message="As sentenças do TOTVS RM de destino serão sobrescritas. Digite sua senha para confirmar." />
      <TextField label="Sua senha atual" value={password} onChangeText={setPassword} secureTextEntry secureToggle autoCapitalize="none" autoCorrect={false} />
      {error ? <Banner tone="error" message={error} /> : null}
    </SheetModal>
  )
}

function GenerateSheet({ filterId, onClose, onDone }: { filterId: string; onClose: () => void; onDone: () => void }) {
  const toast = useToast()
  const categories = useRpc<{ id: string; name: string }[]>("backups.categoryOptions")
  const [category, setCategory] = useState("")
  const [busy, setBusy] = useState(false)
  return (
    <SheetModal
      visible
      title="Realizar backup"
      onClose={onClose}
      applyLabel="Realizar backup"
      applyLoading={busy}
      onApply={() => {
        setBusy(true)
        rpcWithTimeout<{ queued?: boolean }>(300_000, "backups.generate", filterId, category)
          .then((result) => {
            toast(result.queued ? "Backup iniciado — você será notificado ao terminar" : "Backup realizado com sucesso")
            onDone()
          })
          .catch((error) => Alert.alert("Backup", errorMessage(error)))
          .finally(() => setBusy(false))
      }}
    >
      <PickerField
        label="Categoria das sentenças (opcional)"
        clearable
        options={(categories.data ?? []).map((c) => ({ id: c.id, name: c.name }))}
        value={category ? [category] : []}
        onChange={(ids) => setCategory(ids[0] ?? "")}
      />
    </SheetModal>
  )
}

type Filters = { codColigada: string; codSystem: string; dateFrom: string; dateTo: string }
const NO_FILTERS: Filters = { codColigada: "", codSystem: "", dateFrom: "", dateTo: "" }

function FiltersSheet({ value, onApply, onClose }: { value: Filters; onApply: (f: Filters) => void; onClose: () => void }) {
  const [draft, setDraft] = useState(value)
  return (
    <SheetModal visible title="Filtros" onClose={onClose} onApply={() => onApply(draft)} onClear={() => onApply(NO_FILTERS)}>
      <TextField label="Coligada" value={draft.codColigada} onChangeText={(t) => setDraft({ ...draft, codColigada: t })} placeholder="Ex: 00001" />
      <TextField label="Sistema" value={draft.codSystem} onChangeText={(t) => setDraft({ ...draft, codSystem: t })} placeholder="Ex: S" autoCapitalize="characters" />
      <DateField label="De" value={draft.dateFrom} onChange={(v) => setDraft({ ...draft, dateFrom: v })} />
      <DateField label="Até" value={draft.dateTo} onChange={(v) => setDraft({ ...draft, dateTo: v })} />
    </SheetModal>
  )
}

export default function BackupsScreen() {
  const { filterId } = useLocalSearchParams<{ filterId: string }>()
  const { can } = useSession()
  const [tab, setTab] = useState("sentences")
  const [search, setSearch] = useState("")
  const [filters, setFilters] = useState(NO_FILTERS)
  const [sort, setSort] = useState<{ field: string; direction: "asc" | "desc" }>({ field: "codeSentence", direction: "asc" })
  const [runsDirection, setRunsDirection] = useState<"asc" | "desc">("desc")
  const [sheet, setSheet] = useState<Sheet>(null)
  const [menu, setMenu] = useState<{ title: string; actions: Action[] } | null>(null)
  const canRestore = can("backups", "restore")

  const header = useRpc<Header>("backups.screen", [filterId])
  const sentences = useRpcList<Backup>(
    "backups.latest",
    { search: search.trim() || undefined, sort, filters: Object.fromEntries(Object.entries(filters).filter(([, v]) => v)) },
    [filterId],
    tab === "sentences"
  )
  const runs = useRpcList<Run>("backups.runs", { sort: { field: "startedAt", direction: runsDirection } }, [filterId], tab === "history")
  const list = tab === "sentences" ? sentences : runs
  const refresh = () => {
    void sentences.refetch()
    void runs.refetch()
  }
  const title = <Stack.Screen options={{ title: "Backups" }} />

  if (header.isError) {
    return (
      <Screen>
        {title}
        <ErrorState message={errorMessage(header.error)} onRetry={() => void header.refetch()} />
      </Screen>
    )
  }

  // Latest version of the code, as the web's "Visualizar".
  const view = async (backup: Backup) => {
    if (!backup.codeSentence) return setSheet({ kind: "view", backup })
    try {
      const latest = await rpc<Backup | null>("backups.latestByCode", filterId, backup.codeSentence)
      setSheet({ kind: "view", backup: latest ?? backup })
    } catch (error) {
      Alert.alert("Erro ao buscar a versão mais recente da sentença", errorMessage(error))
    }
  }
  const sentenceMenu = (backup: Backup) =>
    setMenu({
      title: backup.codeSentence ?? "Sentença",
      actions: [
        { label: "Visualizar", icon: "eye-outline", onPress: () => void view(backup) },
        ...(backup.codeSentence
          ? [{ label: "Histórico de alterações", icon: "time-outline" as const, onPress: () => setSheet({ kind: "history", code: backup.codeSentence! }) }]
          : []),
      ],
    })
  const filtered = Object.values(filters).filter(Boolean).length
  const items = sentences.data?.pages.flatMap((p) => p.data) ?? []
  const runItems = runs.data?.pages.flatMap((p) => p.data) ?? []

  return (
    <Screen refreshing={list.isRefetching && !list.isFetchingNextPage} onRefresh={refresh}>
      {title}
      {header.data ? (
        <Muted>
          {header.data.client} · {header.data.tbc} · {header.data.filter}
        </Muted>
      ) : null}
      <Row gap={spacing.sm} wrap>
        {can("backups", "create") ? (
          <Button title="Realizar backup" icon="cloud-download-outline" compact onPress={() => setSheet({ kind: "generate" })} />
        ) : null}
        {canRestore ? (
          <Button
            title="Restaurar mais recentes"
            icon="refresh"
            variant="secondary"
            compact
            onPress={() => setSheet({ kind: "restore", scope: { type: "filter-latest", id: filterId } })}
          />
        ) : null}
      </Row>
      <SegmentedControl value={tab} onChange={setTab} options={[{ value: "sentences", label: "Sentenças" }, { value: "history", label: "Histórico" }]} />

      {tab === "sentences" ? (
        <>
          <Row gap={spacing.sm} style={{ alignItems: "flex-end" }}>
            <View style={{ flex: 1 }}>
              <TextField label="Buscar por código, coligada, sistema ou nome" value={search} onChangeText={setSearch} autoCorrect={false} />
            </View>
            <IconButton icon="filter" label="Filtros" badge={filtered > 0} onPress={() => setSheet({ kind: "filters" })} />
          </Row>
          <Row gap={spacing.sm} wrap>
            {SORTS.map(([field, label]) => (
              <Chip
                key={field}
                label={sort.field === field ? `${label} ${sort.direction === "asc" ? "↑" : "↓"}` : label}
                selected={sort.field === field}
                onPress={() => setSort({ field, direction: sort.field === field && sort.direction === "asc" ? "desc" : "asc" })}
              />
            ))}
          </Row>
        </>
      ) : (
        <Row>
          <Chip
            label={runsDirection === "desc" ? "Mais recentes primeiro" : "Mais antigos primeiro"}
            selected
            onPress={() => setRunsDirection((d) => (d === "desc" ? "asc" : "desc"))}
          />
        </Row>
      )}

      {list.isPending ? (
        <SkeletonList height={84} />
      ) : list.isError ? (
        <ErrorState message={errorMessage(list.error)} onRetry={() => void list.refetch()} />
      ) : tab === "sentences" ? (
        items.map((backup) => <SentenceCard key={backup.id} backup={backup} onPress={() => sentenceMenu(backup)} />)
      ) : (
        runItems.map((run) => (
          <Card
            key={run.id}
            onPress={() =>
              setMenu({
                title: formatDateTime(run.startedAt),
                actions: [
                  { label: "Visualizar sentenças", icon: "eye-outline", onPress: () => setSheet({ kind: "run", run }) },
                  ...(canRestore
                    ? [{ label: "Restaurar backup", icon: "refresh" as const, onPress: () => setSheet({ kind: "restore", scope: { type: "run", id: run.id } }) }]
                    : []),
                ],
              })
            }
          >
            <SectionTitle>{formatDateTime(run.startedAt)}</SectionTitle>
          </Card>
        ))
      )}
      {!list.isPending && !list.isError && !(tab === "sentences" ? items : runItems).length ? (
        <EmptyState icon="archive-outline" title="Nada por aqui" message="Nenhum backup para os filtros aplicados." />
      ) : null}
      {list.hasNextPage ? (
        <Button title="Carregar mais" variant="secondary" loading={list.isFetchingNextPage} onPress={() => void list.fetchNextPage()} />
      ) : null}

      {sheet?.kind === "view" ? (
        <ViewSheet
          backup={sheet.backup}
          canRestore={canRestore}
          onRestore={() => setSheet({ kind: "restore", scope: { type: "single", id: sheet.backup.id } })}
          onClose={() => setSheet(null)}
        />
      ) : null}
      {sheet?.kind === "history" ? (
        <VersionsSheet title={`Histórico — ${sheet.code}`} name="backups.history" args={[filterId, sheet.code]} onView={(backup) => setSheet({ kind: "view", backup })} onClose={() => setSheet(null)} />
      ) : null}
      {sheet?.kind === "run" ? (
        <VersionsSheet title={formatDateTime(sheet.run.startedAt)} name="backups.runSentences" args={[sheet.run.id]} onView={(backup) => setSheet({ kind: "view", backup })} onClose={() => setSheet(null)} />
      ) : null}
      {sheet?.kind === "restore" && header.data ? (
        <RestoreSheet
          header={header.data}
          scope={sheet.scope}
          onClose={() => setSheet(null)}
          onDone={() => {
            setSheet(null)
            refresh()
          }}
        />
      ) : null}
      {sheet?.kind === "generate" ? (
        <GenerateSheet
          filterId={filterId}
          onClose={() => setSheet(null)}
          onDone={() => {
            setSheet(null)
            refresh()
          }}
        />
      ) : null}
      {sheet?.kind === "filters" ? (
        <FiltersSheet
          value={filters}
          onClose={() => setSheet(null)}
          onApply={(next) => {
            setFilters(next)
            setSheet(null)
          }}
        />
      ) : null}
      <ActionSheet visible={!!menu} title={menu?.title ?? ""} actions={menu?.actions ?? []} onClose={() => setMenu(null)} />
    </Screen>
  )
}
