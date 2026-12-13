/**
 * TBCs › Checklist de Configuração (web components/tbc-checklist): the saved checklists of the TBC,
 * their Data Servers ("Estrutura"), processos seletivos and the values read from TOTVS ("Dados").
 */
import { Stack, useLocalSearchParams } from "expo-router"
import { useRef, useState } from "react"
import { Alert, View } from "react-native"

import { errorMessage } from "@/api/client"
import { rpc, useRpc } from "@/api/rpc"
import { useSession } from "@/auth/session"
import { PickerField } from "@/components/picker"
import { useToast } from "@/components/toast"
import {
  Badge,
  Banner,
  Button,
  Card,
  EmptyState,
  ErrorState,
  IconButton,
  Muted,
  Row,
  Screen,
  SectionTitle,
  SegmentedControl,
  SkeletonList,
} from "@/components/ui"
import { ActionSheet, type Action } from "@/modules/projects/action-sheet"
import { Collapsible, DataserverResult } from "@/modules/tbc/results"
import { FieldsSheet, LinksSheet, NameSheet, SearchSheet, SqlSheet, type SearchSetup } from "@/modules/tbc/sheets"
import {
  contextForm,
  toContext,
  type Checklist,
  type ContextForm,
  type Link,
  type LoadState,
  type Loaded,
  type Processo,
  type RelatedState,
  type ScreenData,
} from "@/modules/tbc/types"
import { spacing } from "@/theme/theme"

type Sheet =
  | { kind: "create" }
  | { kind: "rename" }
  | { kind: "fields"; code: string | null }
  | { kind: "links"; code: string }
  | { kind: "search" }
  | { kind: "sql" }
  | null

export default function ChecklistScreen() {
  const { id: tbcId } = useLocalSearchParams<{ id: string }>()
  const { can } = useSession()
  const toast = useToast()
  const canWrite = can("tbcs", "update")
  const query = useRpc<ScreenData>("checklist.screen", [tbcId])
  const [activeId, setActiveId] = useState<string | null>(null)
  const [view, setView] = useState("structure")
  const [sheet, setSheet] = useState<Sheet>(null)
  const [menu, setMenu] = useState<{ title: string; actions: Action[] } | null>(null)
  const [processo, setProcesso] = useState<Processo | null>(null)
  const [loads, setLoads] = useState<Record<string, LoadState>>({})
  // Bumped on every new selection: late answers of the previous one are dropped.
  const run = useRef(0)
  const loadsRef = useRef<Record<string, LoadState>>({})

  const checklists = query.data?.checklists ?? []
  const active = checklists.find((c) => c.id === activeId) ?? checklists[0] ?? null
  const nameOf = (code: string) => query.data?.dataservers.find((d) => d.code === code)?.name ?? code

  const publish = (next: Record<string, LoadState>) => {
    loadsRef.current = next
    setLoads(next)
  }
  const reset = () => {
    run.current++
    setProcesso(null)
    publish({})
  }

  /** Runs a change and refreshes the screen; the error (web toast) comes back as an alert. */
  const change = async (name: string, args: unknown[], success?: string) => {
    try {
      const result = await rpc<{ data?: Checklist }>(name, ...args)
      await query.refetch()
      if (success) toast(success)
      return result.data ?? null
    } catch (error) {
      Alert.alert("Não foi possível salvar", errorMessage(error))
      throw error
    }
  }
  const quietly = (promise: Promise<unknown>) => void promise.catch(() => {})

  /** Loads the Data Servers one after another, a linked one after its parents. */
  const load = async (target: Processo, checklist: Checklist, only?: string[]) => {
    const selection = ++run.current
    const entries = checklist.dataservers
    const codes = only ?? entries.map((d) => d.dataserverCode)
    const start: Record<string, LoadState> = only ? { ...loadsRef.current } : {}
    for (const code of codes) start[code] = { status: "waiting" }
    publish(start)
    const waiting = entries.filter((d) => codes.includes(d.dataserverCode))
    const settled = new Set(entries.map((d) => d.dataserverCode).filter((c) => !codes.includes(c)))
    while (waiting.length) {
      let index = waiting.findIndex((d) => d.links.every((l) => settled.has(l.parentCode)))
      if (index < 0) index = 0
      const [entry] = waiting.splice(index, 1)
      const code = entry.dataserverCode
      publish({ ...loadsRef.current, [code]: { status: "loading" } })
      const parents = entry.links.flatMap((link) => {
        const parent = loadsRef.current[link.parentCode]
        return parent?.status === "loaded"
          ? [{ code: link.parentCode, name: nameOf(link.parentCode), mainResult: parent.data.mainResult, truncated: parent.data.truncated }]
          : []
      })
      let next: LoadState
      if (parents.length < entry.links.length) {
        next = { status: "error", error: "Está vinculado a um Data Server que não carregou." }
      } else {
        try {
          const result = await rpc<{ data: Loaded }>("checklist.load", {
            tbcId,
            checklistId: checklist.id,
            processoId: target.id,
            code,
            parents,
          })
          next = { status: "loaded", data: result.data, related: {} }
        } catch (error) {
          next = { status: "error", error: errorMessage(error) }
        }
      }
      if (run.current !== selection) return
      settled.add(code)
      publish({ ...loadsRef.current, [code]: next })
    }
  }

  const select = (target: Processo) => {
    if (!active) return
    setProcesso(target)
    setView("data")
    void load(target, active)
  }

  const loadRelated = async (code: string, tables: string[], parentKeys: string[]) => {
    const current = loadsRef.current[code]
    if (current?.status !== "loaded" || !active) return
    const pending = (table: string, key: string) => {
      const status = current.related[table]?.[key]?.status
      return status !== "loading" && status !== "loaded"
    }
    const wanted = tables.filter((t) => parentKeys.some((k) => pending(t, k)))
    const parents = current.data.parents.filter((p) => parentKeys.includes(p.key) && wanted.some((t) => pending(t, p.key)))
    if (!wanted.length || !parents.length) return
    const selection = run.current
    const set = (value: (table: string, key: string) => RelatedState) => {
      const state = loadsRef.current[code]
      if (run.current !== selection || state?.status !== "loaded") return
      const related = { ...state.related }
      for (const table of wanted) {
        related[table] = { ...related[table] }
        for (const parent of parents) related[table][parent.key] = value(table, parent.key)
      }
      publish({ ...loadsRef.current, [code]: { ...state, related } })
    }
    set(() => ({ status: "loading" }))
    try {
      const result = await rpc<{ groups: { parentKey: string; results: Record<string, unknown> }[] }>("checklist.related", {
        tbcId,
        checklistId: active.id,
        code,
        tables: current.data.tables.filter((t) => wanted.includes(t.name)),
        parents,
        matchValues: current.data.matchValues,
        context: current.data.context,
      })
      set((table, key) => {
        const found = result.groups.find((g) => g.parentKey === key)?.results[table]
        return found
          ? { status: "loaded", result: found as Extract<RelatedState, { status: "loaded" }>["result"] }
          : { status: "error", error: "Registro não retornado pelo TOTVS." }
      })
    } catch (error) {
      set(() => ({ status: "error", error: errorMessage(error) }))
    }
  }

  const saveFields = async (code: string, fields: { table: string; name: string }[], form: ContextForm) => {
    if (!active) return
    const saved = await change("checklist.saveFields", [active.id, { dataserverCode: code, fields }], "Campos do checklist salvos")
    setSheet(null)
    const context = toContext(form)
    // A checklist with no Contexto yet keeps the one its first fields were fetched with.
    if (saved && saved.coligateContext === null && context) {
      await change("checklist.saveListing", [
        active.id,
        {
          coligateContext: context.coligate,
          branchContext: context.branch,
          levelEducationContext: context.levelEducation,
          listingDataserverCode:
            saved.listingDataserverCode ??
            (query.data?.dataservers.some((d) => d.code === "EduPSProcessoSeletivoData") ? "EduPSProcessoSeletivoData" : null),
          listingIdFields: saved.listingIdFields,
          listingLabelField: saved.listingLabelField,
        },
      ])
    }
    if (processo && saved) void load(processo, saved, [code])
  }

  const saveLinks = async (code: string, links: Link[]) => {
    if (!active) return
    const saved = await change("checklist.saveLinks", [active.id, { dataserverCode: code, links }], links.length ? "Vínculos salvos" : "Vínculos removidos")
    setSheet(null)
    if (processo && saved) void load(processo, saved)
  }

  const searched = (setup: SearchSetup) => {
    if (!active || !canWrite) return
    const toInt = (value: string) => (value.trim() === "" ? null : Number(value))
    quietly(
      change("checklist.saveListing", [
        active.id,
        {
          coligateContext: toInt(setup.context.coligate),
          branchContext: toInt(setup.context.branch),
          levelEducationContext: toInt(setup.context.levelEducation),
          listingDataserverCode: setup.dataserverCode,
          listingIdFields: active.listingIdFields,
          listingLabelField: active.listingLabelField,
        },
      ])
    )
  }

  const move = (index: number, delta: number) => {
    if (!active) return
    const codes = active.dataservers.map((d) => d.dataserverCode)
    const [item] = codes.splice(index, 1)
    codes.splice(index + delta, 0, item)
    quietly(change("checklist.reorder", [tbcId, active.id, codes]))
  }

  const confirm = (title: string, message: string, label: string, onPress: () => void) =>
    Alert.alert(title, message, [
      { text: "Cancelar", style: "cancel" },
      { text: label, style: "destructive", onPress },
    ])

  const importFrom = async () => {
    if (!active) return
    try {
      const result = await rpc<{ data: { id: string; name: string; tbcName?: string; dataserverCount?: number }[] }>(
        "checklist.importSources",
        active.id
      )
      if (!result.data.length) return Alert.alert("Importar estrutura", "Não há outro checklist para importar.")
      const run = (sourceId: string, mode: "merge" | "replace") => {
        quietly(
          change("checklist.import", [active.id, { sourceId, mode }], "Estrutura importada").then((saved) => {
            if (processo && saved) void load(processo, saved)
          })
        )
      }
      setMenu({
        title: "Importar estrutura de…",
        actions: result.data.map((source) => ({
          label: [source.name, source.tbcName].filter(Boolean).join(" · "),
          onPress: () => {
            if (!active.dataservers.length) return run(source.id, "replace")
            Alert.alert("Importar estrutura", "O checklist já tem Data Servers.", [
              { text: "Cancelar", style: "cancel" },
              { text: "Mesclar", onPress: () => run(source.id, "merge") },
              { text: "Substituir", style: "destructive", onPress: () => run(source.id, "replace") },
            ])
          },
        })),
      })
    } catch (error) {
      Alert.alert("Importar estrutura", errorMessage(error))
    }
  }

  const checklistMenu = () =>
    setMenu({
      title: active?.name ?? "Checklist",
      actions: [
        ...(canWrite
          ? [
              { label: "Novo checklist", icon: "add" as const, onPress: () => setSheet({ kind: "create" }) },
              { label: "Renomear", icon: "create-outline" as const, onPress: () => setSheet({ kind: "rename" }) },
              { label: "Importar estrutura", icon: "download-outline" as const, onPress: () => void importFrom() },
            ]
          : []),
        { label: "Gerar SQL", icon: "code-slash-outline" as const, onPress: () => setSheet({ kind: "sql" }) },
        ...(canWrite && active
          ? [
              {
                label: "Excluir checklist",
                icon: "trash-outline" as const,
                destructive: true,
                onPress: () =>
                  confirm("Excluir checklist?", `“${active.name}” será excluído.`, "Excluir", () => {
                    reset()
                    setActiveId(null)
                    quietly(change("checklist.delete", [active.id], "Checklist excluído"))
                  }),
              },
            ]
          : []),
      ],
    })

  const title = <Stack.Screen options={{ title: "Checklist" }} />
  if (query.isPending) {
    return (
      <Screen>
        {title}
        <SkeletonList height={64} />
      </Screen>
    )
  }
  if (query.isError) {
    return (
      <Screen>
        {title}
        <ErrorState message={errorMessage(query.error)} onRetry={() => void query.refetch()} />
      </Screen>
    )
  }

  return (
    <Screen refreshing={query.isRefetching} onRefresh={() => void query.refetch()}>
      {title}
      <Muted>
        {[query.data.tbc.client, query.data.tbc.name].filter(Boolean).join(" · ")}
      </Muted>
      {active ? (
        <Row gap={spacing.sm} style={{ alignItems: "flex-end" }}>
          <View style={{ flex: 1 }}>
            <PickerField
              label="Checklist"
              options={checklists.map((c) => ({ id: c.id, name: c.name }))}
              value={[active.id]}
              onChange={(ids) => {
                if (!ids[0] || ids[0] === active.id) return
                reset()
                setActiveId(ids[0])
              }}
            />
          </View>
          <IconButton icon="ellipsis-horizontal" label="Ações do checklist" onPress={checklistMenu} />
        </Row>
      ) : (
        <EmptyState
          icon="list-outline"
          title="Nenhum checklist"
          message="Crie um e escolha os campos de cada Data Server que devem ser validados."
          action={canWrite ? <Button title="Criar checklist" icon="add" onPress={() => setSheet({ kind: "create" })} /> : undefined}
        />
      )}

      {active ? (
        <>
          <SegmentedControl
            value={view}
            onChange={setView}
            options={[
              { value: "structure", label: "Estrutura" },
              { value: "processos", label: "Processos" },
              { value: "data", label: "Dados" },
            ]}
          />

          {view === "structure" ? (
            <>
              {active.orderProblems.map((p) => (
                <Banner key={`${p.child}-${p.parent}`} tone="error" message={`"${nameOf(p.child)}" está vinculado a "${nameOf(p.parent)}" e precisa vir depois.`} />
              ))}
              {active.dataservers.map((entry, index) => (
                <Card key={entry.id} style={{ gap: spacing.sm }}>
                  <Row gap={spacing.sm}>
                    <View style={{ flex: 1, gap: 2 }}>
                      <SectionTitle>{nameOf(entry.dataserverCode)}</SectionTitle>
                      <Muted>{entry.dataserverCode} · {entry.fields.length} campo(s)</Muted>
                      {entry.links.length ? <Muted>Vinculado a {entry.links.map((l) => nameOf(l.parentCode)).join(", ")}</Muted> : null}
                    </View>
                    {canWrite ? (
                      <IconButton
                        icon="ellipsis-horizontal"
                        label="Ações do Data Server"
                        onPress={() =>
                          setMenu({
                            title: nameOf(entry.dataserverCode),
                            actions: [
                              { label: "Editar campos", icon: "checkbox-outline", onPress: () => setSheet({ kind: "fields", code: entry.dataserverCode }) },
                              { label: "Vínculos", icon: "link-outline", onPress: () => setSheet({ kind: "links", code: entry.dataserverCode }) },
                              ...(index > 0 ? [{ label: "Mover para cima", icon: "arrow-up" as const, onPress: () => move(index, -1) }] : []),
                              ...(index < active.dataservers.length - 1
                                ? [{ label: "Mover para baixo", icon: "arrow-down" as const, onPress: () => move(index, 1) }]
                                : []),
                              {
                                label: "Remover",
                                icon: "trash-outline",
                                destructive: true,
                                onPress: () =>
                                  confirm("Remover Data Server?", `"${nameOf(entry.dataserverCode)}" e os campos escolhidos deixarão o checklist.`, "Remover", () => {
                                    reset()
                                    quietly(change("checklist.removeDataserver", [active.id, entry.dataserverCode], "Data Server removido"))
                                  }),
                              },
                            ],
                          })
                        }
                      />
                    ) : null}
                  </Row>
                </Card>
              ))}
              {!active.dataservers.length ? <Muted>Nenhum Data Server neste checklist.</Muted> : null}
              {canWrite ? <Button title="Adicionar Data Server" icon="add" onPress={() => setSheet({ kind: "fields", code: null })} /> : null}
            </>
          ) : null}

          {view === "processos" ? (
            !active.dataservers.length ? (
              <Muted>Adicione um Data Server antes de listar processos seletivos.</Muted>
            ) : (
              <>
                {canWrite ? <Button title="Adicionar processos" icon="add" onPress={() => setSheet({ kind: "search" })} /> : null}
                {active.processos.map((p) => (
                  <Card key={p.id} onPress={() => select(p)}>
                    <Row gap={spacing.sm}>
                      <View style={{ flex: 1, gap: 2 }}>
                        <SectionTitle>{`${p.idps} - ${p.name}`}</SectionTitle>
                        <Muted>Coligada {p.codColigada} · Filial {p.codFilial} · Tipo de curso {p.levelEducation}</Muted>
                        {processo?.id === p.id ? <Row><Badge label="Selecionado" color="#22c55e" /></Row> : null}
                      </View>
                      {canWrite ? (
                        <IconButton
                          icon="trash-outline"
                          label="Remover processo"
                          onPress={() =>
                            confirm("Remover processo seletivo?", p.name, "Remover", () => {
                              if (processo?.id === p.id) reset()
                              quietly(change("checklist.removeProcesso", [active.id, p.id], "Processo seletivo removido"))
                            })
                          }
                        />
                      ) : null}
                    </Row>
                  </Card>
                ))}
                {!active.processos.length ? <Muted>Nenhum processo seletivo salvo.</Muted> : null}
              </>
            )
          ) : null}

          {view === "data" ? (
            !processo ? (
              <Muted>Escolha um processo seletivo na aba Processos.</Muted>
            ) : (
              <>
                <SectionTitle>{`${processo.idps} - ${processo.name}`}</SectionTitle>
                <Button title="Atualizar do TOTVS" icon="refresh" variant="secondary" onPress={() => select(processo)} />
                {active.dataservers.map((entry) => {
                  const code = entry.dataserverCode
                  const state = loads[code]
                  return (
                    <Card key={code} style={{ gap: spacing.sm }}>
                      <Collapsible
                        title={nameOf(code)}
                        subtitle={
                          !state || state.status === "waiting"
                            ? "Aguardando…"
                            : state.status === "loading"
                              ? "Carregando do TOTVS…"
                              : state.status === "error"
                                ? "Não carregado"
                                : `${state.data.parents.length || state.data.main.records.length} registro(s)`
                        }
                      >
                        {() =>
                          state?.status === "loaded" ? (
                            <DataserverResult data={state.data} related={state.related} onLoad={(t, k) => void loadRelated(code, t, k)} />
                          ) : state?.status === "error" ? (
                            <Banner tone="error" message={state.error} />
                          ) : (
                            <SkeletonList height={40} />
                          )
                        }
                      </Collapsible>
                    </Card>
                  )
                })}
              </>
            )
          ) : null}
        </>
      ) : null}

      {sheet?.kind === "create" || sheet?.kind === "rename" ? (
        <NameSheet
          title={sheet.kind === "create" ? "Novo checklist" : "Renomear checklist"}
          initial={sheet.kind === "rename" ? (active?.name ?? "") : ""}
          onClose={() => setSheet(null)}
          onSave={async (name) => {
            const saved =
              sheet.kind === "create"
                ? await change("checklist.create", [tbcId, name], "Checklist criado")
                : await change("checklist.rename", [active!.id, name], "Checklist renomeado")
            if (saved && sheet.kind === "create") {
              reset()
              setActiveId(saved.id)
            }
            setSheet(null)
          }}
        />
      ) : null}
      {sheet?.kind === "fields" && active ? (
        <FieldsSheet tbcId={tbcId} dataservers={query.data.dataservers} checklist={active} code={sheet.code} onClose={() => setSheet(null)} onSave={saveFields} />
      ) : null}
      {sheet?.kind === "links" && active ? (
        <LinksSheet tbcId={tbcId} checklist={active} code={sheet.code} nameOf={nameOf} onClose={() => setSheet(null)} onSave={(links) => saveLinks(sheet.code, links)} />
      ) : null}
      {sheet?.kind === "search" && active ? (
        <SearchSheet
          tbcId={tbcId}
          dataservers={query.data.dataservers}
          checklist={active}
          onClose={() => setSheet(null)}
          onSearched={searched}
          onAdd={async (processos) => {
            await change("checklist.addProcessos", [active.id, { processos }], "Processos adicionados ao checklist")
            setSheet(null)
          }}
        />
      ) : null}
      {sheet?.kind === "sql" && active ? (
        <SqlSheet
          tbcId={tbcId}
          checklist={active}
          context={processo ? { coligate: String(processo.codColigada), branch: String(processo.codFilial), levelEducation: String(processo.levelEducation) } : contextForm(active)}
          onClose={() => setSheet(null)}
        />
      ) : null}
      <ActionSheet visible={!!menu} title={menu?.title ?? ""} actions={menu?.actions ?? []} onClose={() => setMenu(null)} />
    </Screen>
  )
}
