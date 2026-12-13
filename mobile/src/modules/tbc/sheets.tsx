/** Dialogs of the checklist screen: Data Server fields, links, processo search, SQL and names. */
import { useState } from "react"
import { Alert, ScrollView, View } from "react-native"

import { errorMessage } from "@/api/client"
import { rpc, useRpc } from "@/api/rpc"
import { CodeField } from "@/components/code-field"
import { PickerField } from "@/components/picker"
import { SheetModal } from "@/components/sheet-modal"
import { Banner, Button, Chip, Muted, Row, SkeletonList, SwitchRow, TextField } from "@/components/ui"
import { shareText } from "@/lib/files"
import { spacing } from "@/theme/theme"

import { Collapsible } from "./results"
import { contextForm, toContext, type Checklist, type ContextForm, type Link, type PickerTab, type ScreenData } from "./types"

type Options = ScreenData["dataservers"]
const options = (list: Options) => list.map((d) => ({ id: d.code, name: `${d.name} (${d.code})` }))

export function ContextFields({ value, onChange }: { value: ContextForm; onChange: (v: ContextForm) => void }) {
  const field = (key: keyof ContextForm, label: string) => (
    <View style={{ flex: 1 }}>
      <TextField label={label} value={value[key]} keyboardType="number-pad" onChangeText={(t) => onChange({ ...value, [key]: t })} />
    </View>
  )
  return (
    <Row gap={spacing.sm} style={{ alignItems: "flex-start" }}>
      {field("coligate", "Coligada")}
      {field("branch", "Filial")}
      {field("levelEducation", "Tipo de curso")}
    </Row>
  )
}

export function NameSheet({
  title,
  initial,
  onClose,
  onSave,
}: {
  title: string
  initial: string
  onClose: () => void
  onSave: (name: string) => Promise<void>
}) {
  const [name, setName] = useState(initial)
  const [saving, setSaving] = useState(false)
  return (
    <SheetModal
      visible
      title={title}
      onClose={onClose}
      applyLabel="Salvar"
      applyLoading={saving}
      applyDisabled={name.trim().length < 2}
      onApply={() => {
        setSaving(true)
        void onSave(name.trim()).finally(() => setSaving(false))
      }}
    >
      <TextField label="Nome" value={name} onChangeText={setName} maxLength={120} autoFocus />
    </SheetModal>
  )
}

/** Which fields of a Data Server the checklist validates (GetSchema needs the Contexto first). */
export function FieldsSheet({
  tbcId,
  dataservers,
  checklist,
  code: fixed,
  onClose,
  onSave,
}: {
  tbcId: string
  dataservers: Options
  checklist: Checklist
  /** Set when editing one that is already in the checklist. */
  code: string | null
  onClose: () => void
  onSave: (code: string, fields: { table: string; name: string }[], context: ContextForm) => Promise<void>
}) {
  const used = new Set(checklist.dataservers.map((d) => d.dataserverCode))
  const [code, setCode] = useState(fixed ?? "")
  const [context, setContext] = useState(() => contextForm(checklist))
  const [tabs, setTabs] = useState<PickerTab[] | null>(null)
  const [tab, setTab] = useState("")
  const [selected, setSelected] = useState<Set<string>>(
    () =>
      new Set(
        (checklist.dataservers.find((d) => d.dataserverCode === fixed)?.fields ?? []).map((f) => `${f.table}.${f.name}`)
      )
  )
  const [search, setSearch] = useState("")
  const [loading, setLoading] = useState(false)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const parsed = toContext(context)

  const load = async () => {
    if (!parsed || !code) return
    setLoading(true)
    setError(null)
    try {
      const result = await rpc<{ tabs: PickerTab[] }>("checklist.schema", { tbcId, dataserverCode: code, context: parsed })
      setTabs(result.tabs)
      setTab(result.tabs[0]?.name ?? "")
    } catch (e) {
      setError(errorMessage(e))
    } finally {
      setLoading(false)
    }
  }
  const toggle = (keys: string[], on: boolean) => {
    const next = new Set(selected)
    for (const key of keys) {
      if (on) next.add(key)
      else next.delete(key)
    }
    setSelected(next)
  }
  const term = search.trim().toLowerCase()
  const current = tabs?.find((t) => t.name === tab)

  return (
    <SheetModal
      visible
      title={fixed ? "Editar campos" : "Adicionar Data Server"}
      onClose={onClose}
      applyLabel={`Salvar (${selected.size})`}
      applyLoading={saving}
      applyDisabled={!tabs || !selected.size}
      onApply={() => {
        setSaving(true)
        const fields = [...selected].map((key) => {
          const dot = key.indexOf(".")
          return { table: key.slice(0, dot), name: key.slice(dot + 1) }
        })
        void onSave(code, fields, context).finally(() => setSaving(false))
      }}
    >
      {fixed ? (
        <Muted>{dataservers.find((d) => d.code === fixed)?.name ?? fixed}</Muted>
      ) : (
        <PickerField
          label="Data Server"
          options={options(dataservers.filter((d) => !used.has(d.code)))}
          value={code ? [code] : []}
          onChange={(ids) => {
            setCode(ids[0] ?? "")
            setTabs(null)
            setSelected(new Set())
          }}
        />
      )}
      <ContextFields value={context} onChange={setContext} />
      <Button title={tabs ? "Buscar campos de novo" : "Buscar campos"} icon="search" variant="secondary" loading={loading} disabled={!code || !parsed} onPress={() => void load()} />
      {error ? <Banner tone="error" message={error} /> : null}
      {loading ? <SkeletonList height={48} /> : null}
      {tabs && !loading ? (
        <>
          <TextField label="Buscar campo" value={search} onChangeText={setSearch} autoCorrect={false} />
          {tabs.length > 1 ? (
            <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: spacing.sm }}>
              {tabs.map((t) => (
                <Chip key={t.name} label={t.name} selected={t.name === tab} onPress={() => setTab(t.name)} />
              ))}
            </ScrollView>
          ) : null}
          {current?.sections.map((section) => {
            const fields = section.fields.filter((f) => !term || `${f.name} ${f.caption}`.toLowerCase().includes(term))
            if (!fields.length) return null
            const keys = fields.filter((f) => !f.isPrimaryKey).map((f) => `${section.table}.${f.name}`)
            const all = keys.length > 0 && keys.every((k) => selected.has(k))
            const count = section.fields.filter((f) => selected.has(`${section.table}.${f.name}`)).length
            return (
              <Collapsible key={section.key} title={section.title} subtitle={`${count} de ${section.fields.length} selecionados`}>
                {() => (
                  <>
                    <Button title={all ? "Desmarcar todos" : "Marcar todos"} variant="secondary" compact onPress={() => toggle(keys, !all)} />
                    {fields.map((f) => (
                      <SwitchRow
                        key={f.name}
                        label={f.caption || f.name}
                        description={f.isPrimaryKey ? `${f.name} · chave` : f.name}
                        value={f.isPrimaryKey || selected.has(`${section.table}.${f.name}`)}
                        onChange={(on) => !f.isPrimaryKey && toggle([`${section.table}.${f.name}`], on)}
                      />
                    ))}
                  </>
                )}
              </Collapsible>
            )
          })}
        </>
      ) : null}
    </SheetModal>
  )
}

type LinkSetup = {
  childFields: { name: string; caption: string }[]
  parents: { code: string; fields: { name: string; caption: string }[]; suggestion: Link["fields"] }[]
}

/** Links of a Data Server to others of the same checklist (pairs of main-table columns). */
export function LinksSheet({
  tbcId,
  checklist,
  code,
  nameOf,
  onClose,
  onSave,
}: {
  tbcId: string
  checklist: Checklist
  code: string
  nameOf: (code: string) => string
  onClose: () => void
  onSave: (links: Link[]) => Promise<void>
}) {
  const [context, setContext] = useState(() => contextForm(checklist))
  const [setup, setSetup] = useState<LinkSetup | null>(null)
  const [links, setLinks] = useState<Link[]>(() => checklist.dataservers.find((d) => d.dataserverCode === code)?.links ?? [])
  const [loading, setLoading] = useState(false)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const parsed = toContext(context)

  const load = async () => {
    if (!parsed) return
    setLoading(true)
    setError(null)
    try {
      setSetup(await rpc<LinkSetup>("checklist.linkSetup", tbcId, checklist.id, code, parsed))
    } catch (e) {
      setError(errorMessage(e))
    } finally {
      setLoading(false)
    }
  }
  const columns = (list: { name: string; caption: string }[]) => list.map((f) => ({ id: f.name, name: `${f.caption} (${f.name})` }))
  const update = (index: number, next: Link) => setLinks(links.map((l, i) => (i === index ? next : l)))
  const complete = links.every((l) => l.fields.length && l.fields.every((f) => f.parent && f.child))

  return (
    <SheetModal
      visible
      title={`Vínculos — ${nameOf(code)}`}
      onClose={onClose}
      applyLabel="Salvar vínculos"
      applyLoading={saving}
      applyDisabled={!complete}
      onApply={() => {
        setSaving(true)
        void onSave(links).finally(() => setSaving(false))
      }}
    >
      <ContextFields value={context} onChange={setContext} />
      <Button title="Buscar campos" icon="search" variant="secondary" loading={loading} disabled={!parsed} onPress={() => void load()} />
      {error ? <Banner tone="error" message={error} /> : null}
      {links.map((link, index) => {
        const parent = setup?.parents.find((p) => p.code === link.parentCode)
        return (
          <Collapsible
            key={link.parentCode}
            title={nameOf(link.parentCode)}
            subtitle={link.fields.map((f) => `${f.parent || "?"} → ${f.child || "?"}`).join(", ")}
          >
            {() => (
              <>
                {setup && parent ? (
                  link.fields.map((pair, p) => (
                    <View key={p} style={{ gap: spacing.sm }}>
                      <PickerField
                        label={`Campo de ${nameOf(link.parentCode)}`}
                        options={columns(parent.fields)}
                        value={pair.parent ? [pair.parent] : []}
                        onChange={(ids) => update(index, { ...link, fields: link.fields.map((f, i) => (i === p ? { ...f, parent: ids[0] ?? "" } : f)) })}
                      />
                      <PickerField
                        label={`Campo de ${nameOf(code)}`}
                        options={columns(setup.childFields)}
                        value={pair.child ? [pair.child] : []}
                        onChange={(ids) => update(index, { ...link, fields: link.fields.map((f, i) => (i === p ? { ...f, child: ids[0] ?? "" } : f)) })}
                      />
                      <Button title="Remover par" variant="secondary" compact onPress={() => update(index, { ...link, fields: link.fields.filter((_, i) => i !== p) })} />
                    </View>
                  ))
                ) : (
                  <Muted>Busque os campos para editar os pares.</Muted>
                )}
                {setup ? (
                  <Button title="Adicionar par" icon="add" variant="secondary" compact onPress={() => update(index, { ...link, fields: [...link.fields, { parent: "", child: "" }] })} />
                ) : null}
                <Button title="Remover vínculo" icon="trash-outline" variant="secondary" compact onPress={() => setLinks(links.filter((_, i) => i !== index))} />
              </>
            )}
          </Collapsible>
        )
      })}
      {setup ? (
        <PickerField
          label="Vincular a outro Data Server"
          options={setup.parents.filter((p) => !links.some((l) => l.parentCode === p.code)).map((p) => ({ id: p.code, name: nameOf(p.code) }))}
          value={[]}
          onChange={(ids) => {
            const parent = setup.parents.find((p) => p.code === ids[0])
            if (parent) {
              setLinks([...links, { parentCode: parent.code, fields: parent.suggestion.length ? parent.suggestion : [{ parent: "", child: "" }] }])
            }
          }}
        />
      ) : null}
    </SheetModal>
  )
}

type Option = { codColigada: number; codFilial: number; levelEducation: number; idps: number; name: string }
export type SearchSetup = { dataserverCode: string; context: ContextForm }

/** Searches processos seletivos in TOTVS and adds the chosen ones to the checklist. */
export function SearchSheet({
  tbcId,
  dataservers,
  checklist,
  onClose,
  onSearched,
  onAdd,
}: {
  tbcId: string
  dataservers: Options
  checklist: Checklist
  onClose: () => void
  onSearched: (setup: SearchSetup) => void
  onAdd: (processos: Option[]) => Promise<void>
}) {
  const [code, setCode] = useState(
    checklist.listingDataserverCode ?? (dataservers.some((d) => d.code === "EduPSProcessoSeletivoData") ? "EduPSProcessoSeletivoData" : "")
  )
  const [context, setContext] = useState(() => contextForm(checklist))
  const [idps, setIdps] = useState("")
  const [found, setFound] = useState<Option[] | null>(null)
  const [chosen, setChosen] = useState<number[]>([])
  const [loading, setLoading] = useState(false)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const parsed = toContext(context)
  const saved = new Set(checklist.processos.map((p) => `${p.codColigada}-${p.idps}`))

  const run = async () => {
    if (!parsed || !code) return
    setLoading(true)
    setError(null)
    try {
      const result = await rpc<{ processos: Option[] }>("checklist.search", { tbcId, dataserverCode: code, context: parsed, idps })
      setFound(result.processos)
      setChosen([])
      onSearched({ dataserverCode: code, context })
    } catch (e) {
      setError(errorMessage(e))
    } finally {
      setLoading(false)
    }
  }

  return (
    <SheetModal
      visible
      title="Adicionar processos seletivos"
      onClose={onClose}
      applyLabel={`Adicionar (${chosen.length})`}
      applyLoading={saving}
      applyDisabled={!chosen.length}
      onApply={() => {
        setSaving(true)
        void onAdd((found ?? []).filter((p) => chosen.includes(p.idps))).finally(() => setSaving(false))
      }}
    >
      <PickerField label="Data Server de processos" options={options(dataservers)} value={code ? [code] : []} onChange={(ids) => setCode(ids[0] ?? "")} />
      <ContextFields value={context} onChange={setContext} />
      <TextField label="IDPS (vazio = todos)" value={idps} onChangeText={setIdps} keyboardType="number-pad" />
      <Button title="Buscar no TOTVS" icon="search" variant="secondary" loading={loading} disabled={!code || !parsed} onPress={() => void run()} />
      {error ? <Banner tone="error" message={error} /> : null}
      {found && !found.length ? <Muted>Nenhum processo seletivo encontrado.</Muted> : null}
      {found?.map((p) => {
        const already = saved.has(`${p.codColigada}-${p.idps}`)
        return (
          <SwitchRow
            key={`${p.codColigada}-${p.idps}`}
            label={`${p.idps} - ${p.name}`}
            description={already ? "Já está no checklist" : `Coligada ${p.codColigada}`}
            value={already || chosen.includes(p.idps)}
            onChange={(on) => !already && setChosen(on ? [...chosen, p.idps] : chosen.filter((id) => id !== p.idps))}
          />
        )
      })}
    </SheetModal>
  )
}

type SqlResult = { files: Record<string, { code: string; title: string; fileName: string; sql: string }[]>; warnings: string[] }
const DIALECTS: [string, string][] = [["oracle", "Oracle"], ["sqlserver", "SQL Server"]]

/** RB.PS.VALIDA.1–4 queries of the checklist, to register in the client's RM. */
export function SqlSheet({ tbcId, checklist, context, onClose }: { tbcId: string; checklist: Checklist; context: ContextForm; onClose: () => void }) {
  const [dialect, setDialect] = useState("oracle")
  const [file, setFile] = useState("")
  // Read fresh on every opening (the SQL depends on the checklist's current structure).
  const query = useRpc<SqlResult>(
    "checklist.sql",
    [{ tbcId, checklistId: checklist.id, context: toContext(context) ?? undefined }],
    { staleTime: 0, gcTime: 0, retry: false }
  )
  const result = query.data ?? null
  const error = query.error ? errorMessage(query.error) : null
  const files = result?.files[dialect] ?? Object.values(result?.files ?? {})[0] ?? []
  const current = files.find((f) => f.code === file) ?? files[0]
  return (
    <SheetModal visible title={`SQL — ${checklist.name}`} onClose={onClose}>
      <Muted>A nº 1 não tem parâmetro; a 2 e a 3 usam :CODCOLIGADA e :IDPS; a 4 também :IDAREAINTERESSE.</Muted>
      {error ? <Banner tone="error" message={error} /> : !result ? <SkeletonList height={48} /> : null}
      {result?.warnings.map((w) => <Banner key={w} tone="info" message={w} />)}
      {result ? (
        <>
          <Row gap={spacing.sm}>
            {DIALECTS.filter(([id]) => result.files[id]).map(([id, label]) => (
              <Chip key={id} label={label} selected={dialect === id} onPress={() => setDialect(id)} />
            ))}
          </Row>
          <Row wrap gap={spacing.sm}>
            {files.map((f) => (
              <Chip key={f.code} label={f.code} selected={current?.code === f.code} onPress={() => setFile(f.code)} />
            ))}
          </Row>
        </>
      ) : null}
      {current ? (
        <>
          <Muted>{current.title}</Muted>
          <CodeField value={current.sql} readOnly language="sql" />
          <Button
            title="Compartilhar arquivo .sql"
            icon="share-outline"
            variant="secondary"
            onPress={() => void shareText(current.sql, current.fileName).catch((e) => Alert.alert("Erro", errorMessage(e)))}
          />
        </>
      ) : null}
    </SheetModal>
  )
}
