/** "Campos": the guided record form of SaveRecord / DeleteRecord and the process parameters. */
import { useState } from "react"
import { Muted, TextField } from "@/components/ui"
import { Collapsible } from "@/modules/tbc/results"

import { TypedInput } from "./inputs"
import type { LeafGroup, RecordGroup } from "./types"

export function RecordFields({
  groups,
  values,
  onChange,
}: {
  groups: RecordGroup[]
  values: Record<string, Record<string, string>>
  onChange: (table: string, field: string, value: string) => void
}) {
  const [search, setSearch] = useState("")
  const term = search.trim().toLowerCase()
  const visible = groups
    .map((g) => ({
      ...g,
      blocks: g.blocks
        .map((b) => ({ ...b, fields: b.fields.filter((f) => !term || `${f.name} ${f.label}`.toLowerCase().includes(term)) }))
        .filter((b) => b.fields.length),
    }))
    .filter((g) => g.blocks.length)
  return (
    <>
      <TextField label="Buscar campo por nome ou descrição" value={search} onChangeText={setSearch} autoCorrect={false} />
      {!visible.length ? <Muted>Nenhum campo encontrado.</Muted> : null}
      {visible.map((group) => {
        const all = group.blocks.flatMap((b) => b.fields)
        const filled = all.filter((f) => values[f.table]?.[f.name]).length
        return (
          <Collapsible key={group.key} title={group.title} subtitle={`${filled}/${all.length} preenchido(s)`}>
            {() =>
              group.blocks.map((block, i) => (
                <Block key={`${block.title ?? ""}-${i}`} title={block.title}>
                  {block.fields.map((f) => (
                    <TypedInput
                      key={`${f.table}.${f.name}`}
                      label={`${f.label}${f.required && !f.readOnly ? " *" : ""}${f.isPrimaryKey ? " (PK)" : ""}${f.readOnly ? " · somente leitura" : ""}${f.label !== f.name ? ` · ${f.name}` : ""}`}
                      kind={f.input}
                      readOnly={f.readOnly}
                      value={values[f.table]?.[f.name] ?? ""}
                      onChange={(v) => onChange(f.table, f.name, v)}
                    />
                  ))}
                </Block>
              ))
            }
          </Collapsible>
        )
      })}
    </>
  )
}

function Block({ title, children }: { title?: string; children: React.ReactNode }) {
  return (
    <>
      {title ? <Muted>{title}</Muted> : null}
      {children}
    </>
  )
}

export function LeafFields({
  groups,
  values,
  onChange,
}: {
  groups: LeafGroup[]
  /** Edits by path ("0.1.2"). */
  values: Record<string, string>
  onChange: (path: number[], value: string) => void
}) {
  if (!groups.length) return <Muted>Não foi possível montar os campos a partir do XML da requisição.</Muted>
  return (
    <>
      {groups.map((group) => (
        <Collapsible key={group.key} title={group.name} subtitle={`${group.fields.length} campo(s)`}>
          {() =>
            group.fields.map((f) => (
              <TypedInput
                key={f.path.join(".")}
                label={f.label}
                kind={f.input}
                value={values[f.path.join(".")] ?? f.value}
                onChange={(v) => onChange(f.path, v)}
              />
            ))
          }
        </Collapsible>
      ))}
    </>
  )
}
