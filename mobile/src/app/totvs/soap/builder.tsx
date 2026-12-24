/** TOTVS RM › SOAP (web totvs/soap/builder). The request is composed by the server from this form. */
import { useQuery } from "@tanstack/react-query"
import { Stack, useLocalSearchParams } from "expo-router"
import { useState } from "react"
import { Alert, View } from "react-native"

import { errorMessage } from "@/api/client"
import { rpc, rpcWithTimeout, useRpc } from "@/api/rpc"
import { useSession } from "@/auth/session"
import { CodeField } from "@/components/code-field"
import { PickerField } from "@/components/picker"
import { SheetModal } from "@/components/sheet-modal"
import { useToast } from "@/components/toast"
import { Banner, Button, Chip, EmptyState, ErrorState, Muted, Row, Screen, SectionTitle, SkeletonList, TextField } from "@/components/ui"
import { shareText } from "@/lib/files"
import { ActionSheet, type Action } from "@/modules/projects/action-sheet"
import { LeafFields, RecordFields } from "@/modules/soap/fields"
import { ResponseView } from "@/modules/soap/response"
import type { Response, SavedCall, Schema, SoapScreenData, Snapshot } from "@/modules/soap/types"
import { spacing } from "@/theme/theme"

const XML_PARAM = ["EXECUTEWITHXMLPARAMS", "EXECUTEWITHXMLPARAMSASYNC", "SAVERECORD", "DELETERECORD"]
const SQL_METHODS = ["REALIZARCONSULTASQL", "REALIZARCONSULTASQLCONTEXTO"]
const PK_METHODS = ["READRECORD", "DELETERECORDBYKEY"]

const EMPTY_SQL = { codColigada: "", codSentenca: "", parameters: "", context: "" }
const EMPTY_GUIDED = {
  readViewPk: {} as Record<string, string>,
  pkValues: {} as Record<string, string>,
  record: {} as Record<string, Record<string, string>>,
  leaf: {} as Record<string, { path: number[]; value: string }>,
  manualXml: null as string | null,
  manualJson: null as string | null,
}

const initialForm = {
  typeId: "",
  methodId: "",
  dataserverId: "",
  processId: "",
  sistemaId: "",
  clientId: "",
  tbcId: "",
  coligate: "",
  branch: "",
  levelEducation: "",
  codSystem: "",
  user: "",
  timeout: "30000",
  sql: EMPTY_SQL,
  ...EMPTY_GUIDED,
}
type Form = typeof initialForm
type Sentence = { found: boolean; parameters?: string[] }
type Composed = { xml: string; json: string; envelope: string; url: string }

const num = (value: string) => (value.trim() === "" || Number.isNaN(Number(value)) ? null : Number(value))

export default function SoapBuilderScreen() {
  const { can } = useSession()
  const allowed = can("soap", "execute")
  const data = useRpc<SoapScreenData>("soap.screen", [], { enabled: allowed })
  const params = useLocalSearchParams<{ favorite?: string; template?: string }>()
  const title = <Stack.Screen options={{ title: "SOAP" }} />

  if (!allowed || data.isPending || data.isError) {
    return (
      <Screen>
        {title}
        {!allowed ? (
          <EmptyState icon="lock-closed-outline" title="Sem permissão" message="Você não pode executar chamadas SOAP." />
        ) : data.isError ? (
          <ErrorState message={errorMessage(data.error)} onRetry={() => void data.refetch()} />
        ) : (
          <SkeletonList height={56} />
        )}
      </Screen>
    )
  }
  const requested = [...data.data.favorites, ...data.data.templates].find((c) => c.id === (params.favorite ?? params.template))
  return (
    <>
      {title}
      <Builder screen={data.data} initial={requested ?? null} refetch={() => void data.refetch()} />
    </>
  )
}

function Builder({ screen, initial, refetch }: { screen: SoapScreenData; initial: SavedCall | null; refetch: () => void }) {
  const toast = useToast()
  const restore = (call: SavedCall): Form | null => {
    const snap = call.snapshot
    const type = snap && screen.types.find((t) => t.id === snap.typeId)
    if (!snap || !type || !type.methods.some((m) => m.id === snap.methodId)) return null
    const has = <T extends { id: string }>(list: T[], id: string) => (list.some((x) => x.id === id) ? id : "")
    return {
      ...initialForm,
      typeId: snap.typeId,
      methodId: snap.methodId,
      dataserverId: has(screen.dataservers, snap.dataserverId),
      processId: has(screen.processes, snap.processId),
      sistemaId: has(screen.sistemas, snap.sistemaId),
      clientId: has(screen.clients, snap.clientId),
      tbcId: has(screen.tbcs, snap.tbcId),
      coligate: String(snap.context.coligate ?? ""),
      branch: String(snap.context.branch ?? ""),
      levelEducation: String(snap.context.levelEducation ?? ""),
      codSystem: snap.context.codSystem,
      user: snap.context.user,
      timeout: String(snap.timeout),
      sql: snap.sql ?? EMPTY_SQL,
      manualXml: call.xml,
    }
  }
  const [form, setForm] = useState<Form>(() => (initial && restore(initial)) || initialForm)
  const [loaded, setLoaded] = useState<SavedCall | null>(initial)
  const [sentence, setSentence] = useState<Sentence | null>(null)
  const [values, setValues] = useState<Record<string, string>>({})
  const [response, setResponse] = useState<Response | null>(null)
  const [responseId, setResponseId] = useState(0)
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState<"execute" | "sentence" | "save" | "preview" | null>(null)
  const [preview, setPreview] = useState<Composed | null>(null)
  const [menu, setMenu] = useState<{ title: string; actions: Action[] } | null>(null)
  const [template, setTemplate] = useState<{ name: string; description: string } | null>(null)

  const type = screen.types.find((t) => t.id === form.typeId)
  const method = type?.methods.find((m) => m.id === form.methodId)?.method ?? ""
  const dataserver = screen.dataservers.find((d) => d.id === form.dataserverId)
  const process = screen.processes.find((p) => p.id === form.processId)
  const sistema = screen.sistemas.find((s) => s.id === form.sistemaId)
  const tbc = screen.tbcs.find((t) => t.id === form.tbcId)
  const entity = type?.type === "dataserver" ? dataserver?.code : type?.type === "process" ? process?.code : undefined

  const isReadView = (type?.type === "dataserver" || type?.type === "process") && method === "READVIEW"
  const isPk = type?.type === "dataserver" && PK_METHODS.includes(method)
  const isXmlParam = XML_PARAM.includes(method)
  const isSql = type?.type === "consulta" && SQL_METHODS.includes(method)
  const guided = isReadView || isPk || isXmlParam
  const contextComplete = [form.coligate, form.branch, form.levelEducation].every((v) => num(v) !== null) && !!form.codSystem.trim() && !!form.user.trim()

  const context = {
    coligate: num(form.coligate),
    branch: num(form.branch),
    levelEducation: num(form.levelEducation),
    codSystem: form.codSystem,
    user: form.user,
  }
  const base = {
    typeId: form.typeId,
    methodId: form.methodId,
    dataserverCode: dataserver?.code ?? "",
    processCode: process?.code ?? "",
    sistemaCode: sistema?.code ?? "",
    tbcId: form.tbcId,
    context,
    timeout: num(form.timeout) ?? 30_000,
    sql: form.sql,
  }

  const schema = useQuery({
    // One read per entity/TBC, as on the web (the context is only needed to make it).
    queryKey: ["soap-schema", form.typeId, form.methodId, entity, form.tbcId],
    queryFn: () => rpcWithTimeout<Schema>(180_000, "soap.schema", base),
    enabled: guided && !!entity && !!form.tbcId && contextComplete,
    staleTime: Infinity,
    retry: false,
  })
  const loadedSchema = guided ? schema.data : undefined

  const state = () => ({
    ...base,
    manualXml: form.manualXml,
    manualJson: form.manualJson,
    readViewPk: form.readViewPk,
    pkValues: form.pkValues,
    record: form.record,
    leafEdits: Object.values(form.leaf),
    ...(loadedSchema?.kind === "pk"
      ? { mainTable: loadedSchema.mainTable, pkFields: loadedSchema.pk.map((f) => f.name), tables: loadedSchema.tables }
      : {}),
    ...(loadedSchema?.kind === "record" ? { tables: loadedSchema.tables, rootName: loadedSchema.rootName } : {}),
    ...(loadedSchema?.kind === "process" ? { processXml: loadedSchema.processXml } : {}),
  })

  const set = (patch: Partial<Form>) => setForm((prev) => ({ ...prev, ...patch }))
  /** A change of the guided fields rebuilds the XML, dropping what was typed by hand. */
  const guidedSet = (patch: Partial<Form>) => set({ ...patch, manualXml: null, manualJson: null })
  /** A new type / method / entity starts its parameters over. */
  const reset = (patch: Partial<Form>) => {
    set({ ...EMPTY_GUIDED, sql: EMPTY_SQL, ...patch })
    setSentence(null)
    setValues({})
  }

  const selectClient = (clientId: string) => {
    const own = screen.tbcs.filter((t) => t.client?.id === clientId)
    const tbcId = own.length === 1 ? own[0].id : own.some((t) => t.id === form.tbcId) ? form.tbcId : ""
    set({ clientId, tbcId, ...(own.length === 1 ? { user: own[0].user } : {}) })
  }

  const searchSentence = async () => {
    setBusy("sentence")
    setSentence(null)
    setValues({})
    try {
      const result = await rpc<Sentence>("soap.lookupSentence", {
        tbcId: form.tbcId,
        codColigada: form.sql.codColigada,
        codSistema: sistema?.code,
        codSentenca: form.sql.codSentenca,
        context,
      })
      setSentence(result)
      if (!result.found) return Alert.alert("Sentença", "Sentença não encontrada no TOTVS RM para os códigos informados")
      if (!result.parameters?.length) guidedSet({ sql: { ...form.sql, parameters: "" } })
      toast(result.parameters?.length ? `Sentença encontrada — ${result.parameters.length} parâmetro(s)` : "Sentença encontrada — sem parâmetros")
    } catch (e) {
      setSentence({ found: false })
      Alert.alert("Sentença", errorMessage(e))
    } finally {
      setBusy(null)
    }
  }

  const setParameter = (name: string, value: string) => {
    const next = { ...values, [name]: value }
    setValues(next)
    const parameters = (sentence?.parameters ?? []).filter((p) => (next[p] ?? "") !== "").map((p) => `${p}=${next[p]}`).join(";")
    guidedSet({ sql: { ...form.sql, parameters } })
  }

  const missing = !form.typeId
    ? "Selecione o sistema/endpoint"
    : !form.methodId
      ? "Selecione o método"
      : !form.tbcId
        ? "Selecione o TBC"
        : guided && !loadedSchema && form.manualXml === null
          ? "Aguarde a estrutura de parâmetros ser carregada"
          : isSql && !form.sql.codColigada.trim()
            ? "Informe a coligada da sentença"
            : isSql && !form.sql.codSentenca.trim()
              ? "Informe o código da sentença"
              : isSql && !sistema
                ? "Selecione o Sistema TOTVS — o codSistema é obrigatório"
                : isSql && sentence?.parameters?.some((p) => !values[p])
                  ? "Preencha todos os parâmetros da sentença"
                  : null

  /** Asks first when the method changes data in the client's RM. */
  const execute = () => {
    if (missing) return Alert.alert("Executar", missing)
    if (!screen.confirmWrites || !/^(SAVERECORD|DELETERECORD|EXECUTEPROCESS|EXECUTEWITHXMLPARAMS)/i.test(method)) return void run()
    Alert.alert(
      "Executar no TOTVS RM?",
      `Este método altera dados no RM.\n\nTBC: ${tbc?.client?.name ?? tbc?.name ?? "—"}\nDestino: ${dataserver?.code ?? process?.code ?? "—"}\nMétodo: ${method}`,
      [
        { text: "Cancelar", style: "cancel" },
        { text: "Executar", style: "destructive", onPress: () => void run() },
      ],
    )
  }

  const run = async () => {
    setBusy("execute")
    setError(null)
    setResponse(null)
    try {
      const result = await rpcWithTimeout<Response>(300_000, "soap.execute", state())
      setResponse(result)
      setResponseId((v) => v + 1)
      if (result.warning) Alert.alert("Nenhum dado retornado", result.warning)
      else toast(`Executado em ${(result.duration / 1000).toFixed(2)} s`)
    } catch (e) {
      setError(errorMessage(e))
    } finally {
      setBusy(null)
    }
  }

  const compose = async () => {
    setBusy("preview")
    try {
      setPreview(await rpc<Composed>("soap.compose", state()))
    } catch (e) {
      Alert.alert("Requisição", errorMessage(e))
    } finally {
      setBusy(null)
    }
  }

  // ---------- Favorites / templates ----------
  const snapshot = (): Snapshot => ({
    typeId: form.typeId,
    methodId: form.methodId,
    sistemaId: form.sistemaId,
    clientId: form.clientId,
    tbcId: form.tbcId,
    dataserverId: form.dataserverId,
    processId: form.processId,
    context,
    timeout: base.timeout,
    ...(isSql ? { sql: form.sql } : {}),
  })
  const suggestedName = [
    type?.methods.find((m) => m.id === form.methodId)?.label ?? method,
    dataserver?.code ?? process?.code ?? type?.label,
    tbc?.client?.name ?? tbc?.name,
  ]
    .filter(Boolean)
    .join(" · ")
  const favorite = screen.favorites.find(
    (f) =>
      f.snapshot &&
      f.snapshot.typeId === form.typeId &&
      f.snapshot.methodId === form.methodId &&
      f.snapshot.tbcId === form.tbcId &&
      f.snapshot.dataserverId === form.dataserverId &&
      f.snapshot.processId === form.processId
  )
  const callInput = async (name: string, description?: string) => {
    const composed = await rpc<Composed>("soap.compose", state())
    return {
      name,
      description,
      dataserver: dataserver?.code,
      process: process?.code,
      method: method || undefined,
      xml: composed.xml,
      snapshot: snapshot(),
    }
  }
  const save = async (work: () => Promise<string>) => {
    if (!form.typeId || !form.methodId) return Alert.alert("Salvar", "Selecione o tipo e o método antes.")
    setBusy("save")
    try {
      toast(await work())
      refetch()
    } catch (e) {
      Alert.alert("Salvar", errorMessage(e))
    } finally {
      setBusy(null)
    }
  }
  const updateLoaded = () =>
    save(async () => {
      const call = loaded!
      const input = await callInput(call.name, call.description ?? undefined)
      await rpc(call.kind === "favorite" ? "soap.updateFavorite" : "soap.updateTemplate", call.id, input)
      setLoaded({ ...call, xml: input.xml, snapshot: input.snapshot })
      return `${call.kind === "favorite" ? "Favorito" : "Template"} "${call.name}" atualizado`
    })
  const toggleFavorite = () =>
    save(async () => {
      const result = await rpc<{ favorited: boolean }>("soap.toggleFavorite", await callInput(favorite?.name ?? suggestedName))
      return result.favorited ? "Adicionado aos favoritos" : "Removido dos favoritos"
    })
  const askSave = (title: string, create: () => void) => {
    if (!loaded) return create()
    Alert.alert(title, `"${loaded.name}" está aberto. Atualizar ou criar um novo?`, [
      { text: "Cancelar", style: "cancel" },
      { text: `Atualizar "${loaded.name}"`, onPress: () => void updateLoaded() },
      { text: "Criar novo", onPress: create },
    ])
  }
  const open = (call: SavedCall) => {
    const next = restore(call)
    if (!next) return Alert.alert("Abrir", "O tipo ou método salvo não existe mais em Endpoints SOAP.")
    setForm(next)
    setLoaded(call)
    setSentence(null)
    setValues({})
    setResponse(null)
    setError(null)
    toast(`${call.kind === "favorite" ? "Favorito" : "Template"} "${call.name}" carregado`)
    if (call.snapshot?.tbcId && !next.tbcId) Alert.alert("TBC", "O TBC salvo não está mais disponível — selecione outro")
  }
  const openMenu = () => {
    const calls = [...screen.favorites, ...screen.templates].filter((c) => c.snapshot)
    if (!calls.length) return Alert.alert("Abrir", "Nenhum favorito ou template salvo")
    setMenu({
      title: "Favoritos e templates",
      actions: calls.map((call) => ({
        label: call.name,
        icon: call.kind === "favorite" ? ("star-outline" as const) : ("bookmark-outline" as const),
        onPress: () => open(call),
      })),
    })
  }

  const tbcOptions = form.clientId ? screen.tbcs.filter((t) => t.client?.id === form.clientId) : screen.tbcs
  const one = (ids: string[]) => ids[0] ?? ""
  const picker = (value: string) => (value ? [value] : [])

  return (
    <Screen>
      <Row gap={spacing.sm} wrap>
        <Button
          title={favorite ? "Favoritado" : "Favoritar"}
          icon={favorite ? "star" : "star-outline"}
          variant="secondary"
          compact
          onPress={() => askSave("Favoritar", () => void toggleFavorite())}
        />
        <Button title="Salvar template" icon="bookmark-outline" variant="secondary" compact onPress={() => askSave("Salvar template", () => setTemplate({ name: suggestedName, description: "" }))} />
        <Button title="Abrir" icon="folder-open-outline" variant="secondary" compact onPress={openMenu} />
      </Row>
      {loaded ? <Muted>Aberto: {loaded.name}</Muted> : null}

      <SectionTitle>Destino da chamada</SectionTitle>
      <PickerField
        label="Tipo"
        options={screen.types.map((t) => ({ id: t.id, name: `${t.label} (${t.type})` }))}
        value={picker(form.typeId)}
        onChange={(ids) => {
          const next = screen.types.find((t) => t.id === one(ids))
          if (next) reset({ typeId: next.id, methodId: next.methods[0]?.id ?? "", dataserverId: "", processId: "" })
        }}
      />
      {type?.type === "dataserver" ? (
        <PickerField label="Dataserver" options={screen.dataservers.map((d) => ({ id: d.id, name: `${d.name} (${d.code})` }))} value={picker(form.dataserverId)} onChange={(ids) => reset({ dataserverId: one(ids) })} />
      ) : null}
      {type?.type === "process" ? (
        <PickerField label="Processo" options={screen.processes.map((p) => ({ id: p.id, name: `${p.name} (${p.code})` }))} value={picker(form.processId)} onChange={(ids) => reset({ processId: one(ids) })} />
      ) : null}
      <PickerField label="Método" options={(type?.methods ?? []).map((m) => ({ id: m.id, name: `${m.label} (${m.method})` }))} value={picker(form.methodId)} onChange={(ids) => reset({ methodId: one(ids) })} />
      <PickerField
        label="Sistema TOTVS"
        options={screen.sistemas.map((s) => ({ id: s.id, name: `${s.code} - ${s.internalName}` }))}
        value={picker(form.sistemaId)}
        onChange={(ids) => {
          const next = screen.sistemas.find((s) => s.id === one(ids))
          setSentence(null)
          setValues({})
          guidedSet({ sistemaId: one(ids), ...(next ? { codSystem: next.code } : {}) })
        }}
      />
      <PickerField label="Cliente" options={screen.clients} value={picker(form.clientId)} onChange={(ids) => selectClient(one(ids))} />
      <PickerField
        label="TBC"
        options={tbcOptions.map((t) => ({ id: t.id, name: `${t.name}${t.client ? ` (${t.client.name})` : ""}` }))}
        value={picker(form.tbcId)}
        onChange={(ids) => {
          const next = screen.tbcs.find((t) => t.id === one(ids))
          set({ tbcId: one(ids), ...(next ? { user: next.user } : {}) })
        }}
      />
      <TextField label="Tempo limite (ms)" value={form.timeout} onChangeText={(t) => set({ timeout: t })} keyboardType="number-pad" />

      <SectionTitle>Contexto de execução</SectionTitle>
      <Row gap={spacing.sm} style={{ alignItems: "flex-start" }}>
        {([["coligate", "Coligada"], ["branch", "Filial"], ["levelEducation", "Nível de ensino"]] as const).map(([key, label]) => (
          <View key={key} style={{ flex: 1 }}>
            <TextField label={label} value={form[key]} onChangeText={(t) => set({ [key]: t })} keyboardType="number-pad" />
          </View>
        ))}
      </Row>
      <TextField label="Código do Sistema" value={form.codSystem} onChangeText={(t) => set({ codSystem: t })} autoCapitalize="characters" />
      <TextField label="Usuário" value={form.user} onChangeText={(t) => set({ user: t })} autoCapitalize="none" autoCorrect={false} />

      {guided || isSql ? <SectionTitle>Parâmetros do método</SectionTitle> : null}
      {guided && schema.isFetching ? <SkeletonList height={48} /> : null}
      {guided && !schema.isFetching && !loadedSchema && !schema.isError ? (
        <Muted>{contextComplete ? "Selecione a entidade e o TBC para carregar a estrutura automaticamente." : "Preencha coligada, filial e nível de ensino para carregar a estrutura."}</Muted>
      ) : null}
      {guided && schema.isError ? (
        <>
          <Banner tone="error" message={`Falha ao carregar o schema (GetSchema): ${errorMessage(schema.error)}`} />
          <Button title="Tentar novamente" variant="secondary" compact onPress={() => void schema.refetch()} />
        </>
      ) : null}

      {isSql ? (
        <>
          <TextField label="Coligada da sentença *" value={form.sql.codColigada} keyboardType="number-pad" onChangeText={(t) => { setSentence(null); setValues({}); guidedSet({ sql: { ...form.sql, codColigada: t, parameters: "" } }) }} />
          <TextField label="Código da sentença *" value={form.sql.codSentenca} autoCapitalize="characters" autoCorrect={false} onChangeText={(t) => { setSentence(null); setValues({}); guidedSet({ sql: { ...form.sql, codSentenca: t, parameters: "" } }) }} />
          <Muted>Código do sistema (Sistema TOTVS): {sistema?.code ?? "selecione o Sistema TOTVS acima"}</Muted>
          {method === "REALIZARCONSULTASQLCONTEXTO" ? (
            <TextField label="Contexto (ex.: CODCOLIGADA=1)" value={form.sql.context} autoCorrect={false} onChangeText={(t) => guidedSet({ sql: { ...form.sql, context: t } })} />
          ) : null}
          <Button title="Buscar sentença" icon="search" variant="secondary" compact loading={busy === "sentence"} disabled={!form.sql.codColigada.trim() || !form.sql.codSentenca.trim() || !sistema || !form.tbcId} onPress={() => void searchSentence()} />
          {sentence?.found && sentence.parameters?.length ? (
            sentence.parameters.map((p) => <TextField key={p} label={`${p} *`} value={values[p] ?? ""} autoCorrect={false} onChangeText={(t) => setParameter(p, t)} />)
          ) : sentence?.found ? (
            <Muted>Esta sentença não possui parâmetros.</Muted>
          ) : (
            <TextField label='Parâmetros (ex.: CODUSUARIO=MESTRE; separados por ";")' value={form.sql.parameters} autoCorrect={false} onChangeText={(t) => guidedSet({ sql: { ...form.sql, parameters: t } })} />
          )}
        </>
      ) : null}

      {loadedSchema?.kind === "pk" && isReadView ? <Muted>Tabela(s): {loadedSchema.tableNames.join(", ")}. Filtro pela chave primária (preencha apenas os campos desejados):</Muted> : null}
      {loadedSchema?.kind === "pk"
        ? loadedSchema.pk.map((f) => {
            const key = isReadView ? "readViewPk" : "pkValues"
            return <TextField key={f.name} label={`${f.caption} (${f.name})`} value={form[key][f.name] ?? ""} autoCorrect={false} onChangeText={(t) => guidedSet({ [key]: { ...form[key], [f.name]: t } })} />
          })
        : null}
      {loadedSchema?.kind === "record" ? (
        <RecordFields
          groups={loadedSchema.groups}
          values={form.record}
          onChange={(table, field, value) => guidedSet({ record: { ...form.record, [table]: { ...form.record[table], [field]: value } } })}
        />
      ) : null}
      {loadedSchema?.kind === "process" ? (
        <LeafFields
          groups={loadedSchema.leafGroups}
          values={Object.fromEntries(Object.entries(form.leaf).map(([k, v]) => [k, v.value]))}
          onChange={(path, value) => guidedSet({ leaf: { ...form.leaf, [path.join(".")]: { path, value } } })}
        />
      ) : null}
      {form.manualXml !== null || form.manualJson !== null ? (
        <Banner tone="info" message="A requisição foi editada à mão (ou veio de um favorito/template). Mudar um parâmetro a recompõe." />
      ) : null}

      <Button title="Executar" icon="play" loading={busy === "execute"} disabled={!!busy} onPress={() => void execute()} />
      <Button title="Ver requisição" icon="code-slash-outline" variant="secondary" loading={busy === "preview"} disabled={!form.typeId || !form.methodId} onPress={() => void compose()} />

      {error ? <Banner tone="error" message={error} /> : null}
      {response ? <ResponseView key={responseId} response={response} /> : null}

      {preview ? (
        <RequestSheet
          preview={preview}
          onClose={() => setPreview(null)}
          onApply={(patch) => {
            set(patch)
            setPreview(null)
          }}
        />
      ) : null}
      {template ? (
        <SheetModal
          visible
          title="Salvar template"
          onClose={() => setTemplate(null)}
          applyLabel="Salvar"
          applyDisabled={!template.name.trim()}
          applyLoading={busy === "save"}
          onApply={() =>
            void save(async () => {
              await rpc("soap.saveTemplate", await callInput(template.name, template.description))
              setTemplate(null)
              return "Template salvo"
            })
          }
        >
          <TextField label="Nome" value={template.name} maxLength={120} onChangeText={(t) => setTemplate({ ...template, name: t })} />
          <TextField label="Descrição" value={template.description} maxLength={500} multiline onChangeText={(t) => setTemplate({ ...template, description: t })} />
        </SheetModal>
      ) : null}
      <ActionSheet visible={!!menu} title={menu?.title ?? ""} actions={menu?.actions ?? []} onClose={() => setMenu(null)} />
    </Screen>
  )
}

/** The web's "Requisição SOAP" dialog: XML, JSON and the full envelope. */
function RequestSheet({
  preview,
  onClose,
  onApply,
}: {
  preview: Composed
  onClose: () => void
  onApply: (patch: { manualXml: string | null; manualJson: string | null }) => void
}) {
  const [tab, setTab] = useState("xml")
  const [xml, setXml] = useState(preview.xml)
  const [json, setJson] = useState(preview.json)
  const [edited, setEdited] = useState<"xml" | "json" | null>(null)
  return (
    <SheetModal
      visible
      title="Requisição SOAP"
      onClose={onClose}
      applyLabel="Usar esta requisição"
      applyDisabled={!edited}
      onApply={() => onApply(edited === "json" ? { manualXml: null, manualJson: json } : { manualXml: xml, manualJson: null })}
    >
      {preview.url ? <Muted>{preview.url}</Muted> : null}
      <Row gap={spacing.sm}>
        {([["xml", "XML"], ["json", "JSON"], ["full", "XML completo"]] as const).map(([id, label]) => (
          <Chip key={id} label={label} selected={tab === id} onPress={() => setTab(id)} />
        ))}
      </Row>
      {tab === "xml" ? <CodeField value={xml} language="xml" onChange={(v) => { setXml(v); setEdited("xml") }} /> : null}
      {tab === "json" ? <CodeField value={json} language="json" onChange={(v) => { setJson(v); setEdited("json") }} /> : null}
      {tab === "full" ? <CodeField value={preview.envelope} language="xml" readOnly /> : null}
      <Button title="Compartilhar XML" icon="share-outline" variant="secondary" onPress={() => void shareText(xml, "soap-request.xml")} />
    </SheetModal>
  )
}
