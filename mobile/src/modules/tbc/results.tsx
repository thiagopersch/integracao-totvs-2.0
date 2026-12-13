/** Loaded values of a checklist Data Server: the web's checklist-content.tsx + field cards. */
import { Ionicons } from "@expo/vector-icons"
import { useEffect, useState, type ReactNode } from "react"
import { ActivityIndicator, Pressable, ScrollView, Text, View } from "react-native"

import { Banner, Button, Card, Chip, Muted, Row, tap } from "@/components/ui"
import { shareBase64, shareText } from "@/lib/files"
import { font, radius, spacing, useTheme, withAlpha } from "@/theme/theme"

import type { Loaded, Parent, RelatedState, RenderedField, RenderedResult, Section } from "./types"

const GREEN = "#22c55e"
const RED = "#ef4444"
const YELLOW = "#eab308"

export function Collapsible({ title, subtitle, color, defaultOpen = false, children }: { title: string; subtitle?: string; color?: string; defaultOpen?: boolean; children: () => ReactNode }) {
  const { colors } = useTheme()
  const [open, setOpen] = useState(defaultOpen)
  return (
    <View
      style={{
        borderWidth: 1,
        borderRadius: radius.md,
        borderColor: color ? withAlpha(color, 0.5) : colors.border,
        backgroundColor: color ? withAlpha(color, 0.08) : colors.card,
      }}
    >
      <Pressable
        onPress={() => {
          tap()
          setOpen((v) => !v)
        }}
        accessibilityRole="button"
        accessibilityState={{ expanded: open }}
        style={{ padding: spacing.md }}
      >
        <Row gap={spacing.sm}>
          <View style={{ flex: 1, gap: 2 }}>
            <Text style={[font.body, { color: colors.text, fontWeight: "600" }]}>{title}</Text>
            {subtitle ? <Muted>{subtitle}</Muted> : null}
          </View>
          <Ionicons name={open ? "chevron-up" : "chevron-down"} size={18} color={colors.muted} />
        </Row>
      </Pressable>
      {open ? <View style={{ padding: spacing.md, paddingTop: 0, gap: spacing.sm }}>{children()}</View> : null}
    </View>
  )
}

function FieldCard({ field }: { field: RenderedField }) {
  const { colors } = useTheme()
  const color = field.ok ? GREEN : RED
  const share = () => {
    const file = field.file
    if (!file) return
    void (file.binary
      ? shareBase64(file.content.replace(/\s/g, ""), `${field.name}.bin`)
      : shareText(file.content, `${field.name}.txt`))
  }
  return (
    <Collapsible title={field.caption} subtitle={field.ok ? "✓ Configurado" : "✕ Não configurado"} color={color}>
      {() => (
        <View style={{ gap: spacing.sm }}>
          <Muted style={{ fontSize: 12 }}>Valor no TOTVS</Muted>
          {field.file ? (
            <>
              <Muted>{field.file.binary ? "Arquivo binário" : `Conteúdo extenso (${field.file.content.length} caracteres)`}</Muted>
              <Button title="Baixar conteúdo" icon="download-outline" variant="secondary" compact onPress={share} />
            </>
          ) : (
            <Text style={[font.body, { color: field.value ? colors.text : colors.muted }]} selectable>
              {field.value || "Sem valor configurado"}
            </Text>
          )}
        </View>
      )}
    </Collapsible>
  )
}

function Fields({ fields }: { fields: RenderedField[] }) {
  if (!fields.length) return <Muted>Nenhum campo selecionado para esta tabela.</Muted>
  return (
    <>
      {fields.map((field) => (
        <FieldCard key={field.name} field={field} />
      ))}
    </>
  )
}

const pick = (fields: RenderedField[], names?: string[]) =>
  names
    ? names.flatMap((name) => fields.filter((f) => f.name.toLowerCase() === name.toLowerCase()))
    : fields

function Records({ result, emptyText }: { result: RenderedResult; emptyText?: string }) {
  if (result.empty && emptyText) return <Muted>{emptyText}</Muted>
  const notice = result.empty ? <Muted>Nenhum registro encontrado no TOTVS para esta tabela.</Muted> : null
  if (result.records.length === 1 && (!result.labelled || result.empty)) {
    return (
      <>
        {notice}
        <Fields fields={result.records[0].fields} />
      </>
    )
  }
  return (
    <>
      {result.records.map((record) => (
        <Collapsible key={record.key} title={record.label}>
          {() => <Fields fields={record.fields} />}
        </Collapsible>
      ))}
    </>
  )
}

/** "Visibilidade/obrigatoriedade de campos": one card per portal field, grouped by group. */
function Matrix({ result }: { result: RenderedResult }) {
  if (result.empty) return <Muted>Nenhum registro no TOTVS.</Muted>
  const groups = new Map<string, { key: string; name: string; flags: RenderedField[] }[]>()
  for (const record of result.records) {
    const raw = (name: string) => record.fields.find((f) => f.name.toUpperCase() === name)?.value ?? ""
    const group = raw("DSCGRUPOCAMPO") || raw("GRUPOCAMPO") || "Sem grupo"
    const item = {
      key: record.key,
      name: raw("DSCNOMECAMPO") || raw("NOMECAMPO") || record.label,
      flags: record.fields.filter((f) => /^(VISIVEL|OBRIGATORIO)(CANDIDATO|RESPONSAVEL)(MATRIC)?$/i.test(f.name)),
    }
    groups.set(group, [...(groups.get(group) ?? []), item])
  }
  return (
    <>
      {[...groups.entries()]
        .sort(([a], [b]) => a.localeCompare(b, "pt-BR"))
        .map(([group, items]) => (
          <View key={group} style={{ gap: spacing.sm }}>
            <Muted>{group}</Muted>
            {items
              .sort((a, b) => a.name.localeCompare(b.name, "pt-BR"))
              .map((item) => {
                const on = item.flags.filter((f) => f.on).length
                return (
                  <Collapsible
                    key={item.key}
                    title={item.name}
                    subtitle={`${on} de ${item.flags.length} configurados`}
                    color={on === 0 ? RED : on === item.flags.length ? GREEN : YELLOW}
                  >
                    {() =>
                      item.flags.map((flag) => (
                        <Muted key={flag.name}>
                          {flag.on ? "✓" : "✕"} {flag.caption}
                        </Muted>
                      ))
                    }
                  </Collapsible>
                )
              })}
          </View>
        ))}
    </>
  )
}

export type LoadTables = (tables: string[], parentKeys: string[]) => void

function State({ state, onRetry, children }: { state?: RelatedState; onRetry: () => void; children: (result: RenderedResult) => ReactNode }) {
  const { colors } = useTheme()
  if (!state || state.status === "loading") {
    return (
      <Row>
        <ActivityIndicator color={colors.primary} />
        <Muted>Carregando campos...</Muted>
      </Row>
    )
  }
  if (state.status === "error") {
    return (
      <View style={{ gap: spacing.sm }}>
        <Banner tone="error" message={state.error} />
        <Button title="Tentar novamente" variant="secondary" compact onPress={onRetry} />
      </View>
    )
  }
  return <>{children(state.result)}</>
}

function Tabs({
  data,
  related,
  parent,
  onLoad,
}: {
  data: Loaded
  related: Record<string, Record<string, RelatedState>>
  /** null = every parent row (Data Servers without a screen layout). */
  parent: Parent | null
  onLoad: LoadTables
}) {
  const [chosen, setChosen] = useState(data.view.tabs[0]?.name ?? "")
  const tab = data.view.tabs.find((t) => t.name === chosen) ?? data.view.tabs[0]
  const parents = parent ? [parent] : data.parents
  const tablesOf = (name: string) =>
    [...new Set((data.view.tabs.find((t) => t.name === name)?.sections ?? []).map((s) => s.table))].filter(
      (t) => t !== data.mainTable
    )
  const open = (name: string) => {
    setChosen(name)
    const tables = tablesOf(name)
    if (tables.length) onLoad(tables, parents.map((p) => p.key))
  }
  // The first tab may already hold child tables (already-loaded ones are skipped by the loader).
  const first = data.view.tabs[0]?.name
  useEffect(() => {
    const tables = first ? tablesOf(first) : []
    if (tables.length) onLoad(tables, parents.map((p) => p.key))
    // eslint-disable-next-line react-hooks/exhaustive-deps -- once per opening
  }, [])
  if (!tab) return <Muted>Nenhum campo selecionado para este Data Server. Use “Editar campos” para escolher.</Muted>

  const section = (s: Section) => {
    if (s.table === data.mainTable) {
      if (!parent) return <Records result={data.main} />
      const record = data.main.records.find((r) => r.key === parent.key)
      return record ? <Fields fields={pick(record.fields, s.fields)} /> : null
    }
    const render = (result: RenderedResult) =>
      s.view === "fieldMatrix" ? (
        <Matrix result={result} />
      ) : s.fields ? (
        <Fields fields={pick(result.records[0]?.fields ?? [], s.fields)} />
      ) : (
        <Records result={result} emptyText={data.view.layout ? "Nenhum registro no TOTVS." : undefined} />
      )
    if (parents.length === 1) {
      return (
        <State state={related[s.table]?.[parents[0].key]} onRetry={() => onLoad([s.table], [parents[0].key])}>
          {render}
        </State>
      )
    }
    return parents.map((p) => (
      <Collapsible key={p.key} title={p.label}>
        {() => (
          <State state={related[s.table]?.[p.key]} onRetry={() => onLoad([s.table], [p.key])}>
            {render}
          </State>
        )}
      </Collapsible>
    ))
  }

  return (
    <View style={{ gap: spacing.md }}>
      {parent?.error ? (
        <Banner tone="error" message={`Registro completo indisponível (${parent.error}) — exibindo só os campos da visão.`} />
      ) : null}
      {data.view.tabs.length > 1 ? (
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: spacing.sm }}>
          {data.view.tabs.map((t) => (
            <Chip key={t.name} label={t.name} selected={t.name === tab.name} onPress={() => open(t.name)} />
          ))}
        </ScrollView>
      ) : null}
      {tab.sections.map((s, index) => (
        <View key={`${s.table}-${index}`} style={{ gap: spacing.sm }}>
          {s.title ? <Muted>{s.title}</Muted> : null}
          {section(s)}
        </View>
      ))}
    </View>
  )
}

export function DataserverResult({
  data,
  related,
  onLoad,
}: {
  data: Loaded
  related: Record<string, Record<string, RelatedState>>
  onLoad: LoadTables
}) {
  if (data.view.layout && data.parents.length === 0) return <Muted>Nenhum registro encontrado no TOTVS.</Muted>
  return (
    <View style={{ gap: spacing.sm }}>
      {data.linkedBy.map((link) => (
        <Muted key={link.parentName}>
          Vinculado a {link.parentName}: {link.fields.map((f) => `${f.parent} → ${f.child}`).join(", ")}
          {link.parentTruncated ? " (só as linhas carregadas)" : ""}
        </Muted>
      ))}
      {data.truncated ? <Banner tone="info" message="Há mais registros no TOTVS do que os carregados." /> : null}
      {data.view.layout && data.parents.length > 1 ? (
        data.parents.map((parent) => (
          <Card key={parent.key} style={{ gap: spacing.sm }}>
            <Collapsible title={parent.label}>
              {() => <Tabs data={data} related={related} parent={parent} onLoad={onLoad} />}
            </Collapsible>
          </Card>
        ))
      ) : (
        <Tabs data={data} related={related} parent={data.view.layout ? data.parents[0] : null} onLoad={onLoad} />
      )}
    </View>
  )
}
