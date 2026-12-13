/** Task filters shared by the workspace views — the values are the web's URL parameters. */
import { useState } from "react"

import { PickerField, type PickerOption } from "@/components/picker"
import { SheetModal } from "@/components/sheet-modal"
import { IconButton, Row, SwitchRow, TextField } from "@/components/ui"
import { View } from "react-native"

import { FILTERABLE_TYPES, filterOptions } from "./fields"
import { priorityOptions } from "./shared"
import type { Workspace } from "./types"

export type TaskFilters = Record<string, string>

export function FilterBar({
  workspace,
  kanban,
  filters,
  onChange,
}: {
  workspace: Workspace
  kanban: boolean
  filters: TaskFilters
  onChange: (next: TaskFilters) => void
}) {
  const [draft, setDraft] = useState<TaskFilters | null>(null)
  const { project, taskDefs, users, taskOptions } = workspace
  const count = Object.keys(filters).filter((k) => k !== "q" && k !== "swimlane").length

  const set = (key: string, value: string) => draft && setDraft({ ...draft, [key]: value })
  const select = (key: string, label: string, options: PickerOption[], placeholder: string) => (
    <PickerField
      key={key}
      label={label}
      options={options}
      value={draft?.[key] ? [draft[key]] : []}
      onChange={(ids) => set(key, ids[0] ?? "")}
      placeholder={placeholder}
      clearable
    />
  )
  /** stage and priority are comma lists on the web. */
  const multi = (key: string, label: string, options: PickerOption[], placeholder: string) => (
    <PickerField
      label={label}
      multiple
      options={options}
      value={draft?.[key] ? draft[key].split(",") : []}
      onChange={(ids) => set(key, ids.join(","))}
      placeholder={placeholder}
      clearable
    />
  )
  const apply = (next: TaskFilters) => {
    onChange(Object.fromEntries(Object.entries(next).filter(([, v]) => v)))
    setDraft(null)
  }
  const defs = taskDefs.filter((d) => FILTERABLE_TYPES.includes(d.type))

  return (
    <Row>
      <View style={{ flex: 1 }}>
        <TextField
          placeholder="Buscar tarefa ou nº"
          value={filters.q ?? ""}
          onChangeText={(q) => onChange(q ? { ...filters, q } : (({ q: _q, ...rest }) => rest)(filters))}
          autoCorrect={false}
        />
      </View>
      <IconButton icon="options-outline" label="Filtros" badge={count > 0} onPress={() => setDraft(filters)} />
      {draft ? (
        <SheetModal visible title="Filtros" onClose={() => setDraft(null)} onApply={() => apply(draft)} onClear={() => apply(filters.q ? { q: filters.q } : {})}>
          {select(
            "assignee",
            "Responsável",
            [
              { id: "me", name: "Minhas tarefas" },
              { id: "none", name: "Sem responsável" },
              ...project.members.map((m) => ({ id: m.userId, name: m.name })),
            ],
            "Todos os responsáveis"
          )}
          {multi("stage", "Etapas", project.stages.map((s) => ({ id: s.id, name: s.name, color: s.color })), "Todas")}
          {project.phases.length
            ? select(
                "phase",
                "Fase",
                [...project.phases.map((p) => ({ id: p.id, name: p.name, color: p.color })), { id: "none", name: "Sem fase" }],
                "Todas as fases"
              )
            : null}
          {select(
            "due",
            "Prazo",
            [
              { id: "overdue", name: "Atrasadas" },
              { id: "week", name: "Próximos 7 dias" },
              { id: "none", name: "Sem prazo" },
            ],
            "Qualquer prazo"
          )}
          {multi("priority", "Prioridade", priorityOptions, "Todas")}
          {select("tag", "Tag", taskOptions.tags, "Todas")}
          {kanban
            ? select(
                "swimlane",
                "Raias",
                [
                  { id: "assignee", name: "Raias por responsável" },
                  { id: "priority", name: "Raias por prioridade" },
                ],
                "Sem raias"
              )
            : null}
          {defs.filter((d) => d.type !== "TEXT").map((d) => select(`cf_${d.id}`, d.label, filterOptions(d, users), "Todos"))}
          {defs
            .filter((d) => d.type === "TEXT")
            .map((d) => (
              <TextField key={d.id} label={d.label} placeholder="Contém..." value={draft[`cf_${d.id}`] ?? ""} onChangeText={(t) => set(`cf_${d.id}`, t)} />
            ))}
          <SwitchRow label="Mostrar canceladas" value={draft.cancelled === "1"} onChange={(v) => set("cancelled", v ? "1" : "")} />
        </SheetModal>
      ) : null}
    </Row>
  )
}
