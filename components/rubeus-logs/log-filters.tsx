"use client"

import { Field, FieldLabel } from "@/components/ui/field"
import { Input } from "@/components/ui/input"
import { MultiSelect } from "@/components/ui/multi-select"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { Slider } from "@/components/ui/slider"
import { isErrorLog } from "@/lib/rubeus-logs/format"
import type { StoredLogFilter } from "@/lib/rubeus-logs/stored"
import type { RubeusLogRow } from "@/lib/rubeus-logs/types"

export const MAX_DURATION_S = 60

/** Categoria / Tipo / Erro / Duração — same criteria for viewing and for cleaning up. */
export type Filters = { categories: string[]; type: "" | "error" | "info"; text: string; duration: [number, number] }
export const EMPTY: Filters = { categories: [], type: "", text: "", duration: [0, MAX_DURATION_S] }

export function toStoreFilter(f: Filters): StoredLogFilter {
  return {
    categoriesIds: f.categories.length ? f.categories : undefined,
    type: f.type || undefined,
    text: f.text.trim() || undefined,
    minDurationMs: f.duration[0] > 0 ? f.duration[0] * 1000 : undefined,
    maxDurationMs: f.duration[1] < MAX_DURATION_S ? f.duration[1] * 1000 : undefined,
  }
}

export function matches(f: Filters, r: RubeusLogRow) {
  const text = f.text.trim().toLowerCase()
  const sec = (r.duration ?? 0) / 1000
  return (
    (!f.categories.length || (!!r.categories_id && f.categories.includes(r.categories_id))) &&
    (!f.type || (f.type === "error" ? isErrorLog(r.log_type_id) : !isErrorLog(r.log_type_id))) &&
    (!text || [r.description, r.categories_title, r.person_name].some((v) => v?.toLowerCase().includes(text))) &&
    sec >= f.duration[0] &&
    (f.duration[1] >= MAX_DURATION_S || sec <= f.duration[1])
  )
}

export function FilterFields({ value, onChange, categories }: { value: Filters; onChange: (f: Filters) => void; categories: { value: string; label: string }[] }) {
  return (
    <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
      <Field>
        <FieldLabel>Categorias</FieldLabel>
        <MultiSelect items={categories} value={value.categories} onValueChange={(categoriesIds) => onChange({ ...value, categories: categoriesIds })} placeholder="Todas" />
      </Field>
      <Field>
        <FieldLabel>Tipo</FieldLabel>
        <Select
          items={[
            { value: "all", label: "Todos" },
            { value: "error", label: "Erro" },
            { value: "info", label: "Info" },
          ]}
          value={value.type || "all"}
          onValueChange={(v) => onChange({ ...value, type: v === "error" || v === "info" ? v : "" })}
        >
          <SelectTrigger className="w-full">
            <SelectValue placeholder="Todos" />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="all">Todos</SelectItem>
            <SelectItem value="error">Erro</SelectItem>
            <SelectItem value="info">Info</SelectItem>
          </SelectContent>
        </Select>
      </Field>
      <Field>
        <FieldLabel>Erro (texto na descrição, categoria ou pessoa)</FieldLabel>
        <Input value={value.text} onChange={(e) => onChange({ ...value, text: e.target.value })} placeholder="Ex: timeout, CPF inválido..." />
      </Field>
      <Field>
        <FieldLabel>
          Duração: {value.duration[0]}s – {value.duration[1] >= MAX_DURATION_S ? `${MAX_DURATION_S}s+` : `${value.duration[1]}s`}
        </FieldLabel>
        <div className="px-2">
          <Slider
            min={0}
            max={MAX_DURATION_S}
            value={value.duration}
            onValueChange={(v: number[]) => onChange({ ...value, duration: [v[0], v[1]] })}
            valueLabelFormat={(v) => `${v}s`}
            aria-label="Duração em segundos"
          />
        </div>
      </Field>
    </div>
  )
}

