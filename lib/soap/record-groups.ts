/** Pure grouping of a Data Server's record fields, shared by the web form and the mobile app. */
import { CHECKLIST_LAYOUTS, buildLayoutTabs } from "@/lib/tbc-checklist-layouts"
import type { FieldInputMeta } from "@/utils/soap-field-input"
import type { SchemaField, SchemaTable } from "@/utils/soap-schema"

export type FieldItem = {
  key: string
  name: string
  label: string
  meta: FieldInputMeta
  value: string
  onChange: (value: string) => void
  isPrimaryKey?: boolean
  required?: boolean
  readOnly?: boolean
}

export type FieldBlock = { title?: string; fields: FieldItem[] }
export type FieldGroup = { key: string; title: string; blocks: FieldBlock[] }

const sameName = (a: string, b: string) => a.toLowerCase() === b.toLowerCase()

/**
 * Data Server fields grouped like TOTVS RM's own screen when the checklist has a layout for it
 * (CHECKLIST_LAYOUTS, e.g. Processo Seletivo / Área Ofertada) — one group per screen tab, one block
 * per section. Unlike the checklist, every primary key is kept (child tables' keys are required on
 * SaveRecord) and no field is ever left out or listed twice. Without a layout: one group per table,
 * split into key / required / optional / read-only blocks in schema order.
 */
export function buildRecordGroups(
  dataserverCode: string,
  tables: SchemaTable[],
  toItem: (table: string, field: SchemaField) => FieldItem
): FieldGroup[] {
  const layout = Object.entries(CHECKLIST_LAYOUTS).find(([code]) => sameName(code, dataserverCode))?.[1]
  const mainTable = tables[0]?.name ?? ""

  if (!layout) {
    return tables.map((table) => {
      const items = table.fields.map((f) => ({ field: f, item: toItem(table.name, f) }))
      const blocks: FieldBlock[] = [
        { title: "Chave primária", fields: items.filter(({ field }) => field.isPrimaryKey).map(({ item }) => item) },
        {
          title: "Obrigatórios",
          fields: items.filter(({ field }) => !field.isPrimaryKey && !field.readOnly && field.required).map(({ item }) => item),
        },
        {
          title: "Opcionais",
          fields: items.filter(({ field }) => !field.isPrimaryKey && !field.readOnly && !field.required).map(({ item }) => item),
        },
        {
          title: "Somente leitura",
          fields: items.filter(({ field }) => !field.isPrimaryKey && field.readOnly).map(({ item }) => item),
        },
      ].filter((block) => block.fields.length)
      return { key: table.name, title: table.name, blocks }
    })
  }

  const used = new Set<string>()
  const firstBlockOfTable = new Map<string, FieldBlock>()
  const groups: FieldGroup[] = buildLayoutTabs(layout, tables, mainTable).map((tab, tabIndex) => ({
    key: `tab-${tabIndex}`,
    title: tab.name,
    blocks: tab.sections.flatMap((section) => {
      const table = tables.find((t) => sameName(t.name, section.table))
      if (!table) return []
      const fields = section.fields
        ? section.fields.flatMap((name) => table.fields.filter((f) => sameName(f.name, name)))
        : table.fields
      const items = fields
        .filter((f) => !used.has(`${table.name}.${f.name}`))
        .map((f) => {
          used.add(`${table.name}.${f.name}`)
          return toItem(table.name, f)
        })
      if (!items.length) return []
      const block: FieldBlock = {
        title: section.title ?? (sameName(table.name, mainTable) ? undefined : table.name),
        fields: items,
      }
      if (!firstBlockOfTable.has(table.name)) firstBlockOfTable.set(table.name, block)
      return [block]
    }),
  }))

  // Keys the checklist hides (child tables repeat the parent's) and anything else left out.
  const leftovers: FieldBlock[] = []
  for (const table of tables) {
    const missing = table.fields.filter((f) => !used.has(`${table.name}.${f.name}`))
    if (!missing.length) continue
    const keys = missing.filter((f) => f.isPrimaryKey).map((f) => toItem(table.name, f))
    const others = missing.filter((f) => !f.isPrimaryKey).map((f) => toItem(table.name, f))
    const target = firstBlockOfTable.get(table.name)
    if (target) {
      target.fields = [...keys, ...target.fields]
      if (others.length) leftovers.push({ title: table.name, fields: others })
    } else {
      leftovers.push({ title: table.name, fields: [...keys, ...others] })
    }
  }
  if (leftovers.length) groups.push({ key: "leftovers", title: "Demais campos", blocks: leftovers })

  return groups.filter((group) => group.blocks.length)
}

