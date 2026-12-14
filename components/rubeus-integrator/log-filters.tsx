"use client"

import { FilterX, Search } from "lucide-react"
import { Button } from "@/components/ui/button"
import { DateRangePicker, type DateRange } from "@/components/ui/date-range-picker"
import { Field, FieldLabel } from "@/components/ui/field"
import { MultiSelect } from "@/components/ui/multi-select"
import { sentenceModule } from "@/lib/rubeus-integrator/format"
import type { IntegratorFilter, IntegratorOptions } from "@/lib/rubeus-integrator/types"

export interface FilterDraft {
  sentences: string[]
  methods: string[]
  success: string[]
  range: DateRange | undefined
}

export const EMPTY_DRAFT: FilterDraft = { sentences: [], methods: [], success: [], range: undefined }

const RESPONSES = [
  { value: "true", label: "true" },
  { value: "false", label: "false" },
]

const isoDay = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`

export function toFilter({ sentences, methods, success, range }: FilterDraft): IntegratorFilter {
  const from = range?.from
  return {
    sentenceIds: sentences.flatMap((value) => value.split(",").map(Number)),
    methods,
    // A single picked day is a one-day period.
    ...(from ? { from: isoDay(from), to: isoDay(range.to ?? from) } : {}),
    success: success.map((s) => s === "true"),
  }
}

export function IntegratorLogFilters({
  value,
  onChange,
  options,
  onApply,
  onClear,
  disabled,
}: {
  value: FilterDraft
  onChange: (value: FilterDraft) => void
  options: IntegratorOptions
  onApply: () => void
  onClear: () => void
  disabled?: boolean
}) {
  return (
    <div className="space-y-4">
      <div className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-4">
        <Field>
          <FieldLabel>SQL</FieldLabel>
          <MultiSelect items={options.sentences.map((s) => ({ ...s, group: sentenceModule(s.label) }))} value={value.sentences} onValueChange={(sentences) => onChange({ ...value, sentences })} placeholder="Todas" maxVisible={2} selectAll />
        </Field>
        <Field>
          <FieldLabel>Método</FieldLabel>
          <MultiSelect items={options.methods} value={value.methods} onValueChange={(methods) => onChange({ ...value, methods })} placeholder="Todos" maxVisible={2} />
        </Field>
        <Field>
          <FieldLabel>Resposta</FieldLabel>
          <MultiSelect items={RESPONSES} value={value.success} onValueChange={(success) => onChange({ ...value, success })} placeholder="Todas" />
        </Field>
        <Field>
          <FieldLabel>Intervalo</FieldLabel>
          <DateRangePicker value={value.range} onValueChange={(range) => onChange({ ...value, range })} placeholder="Escolha um intervalo" className="w-full" />
        </Field>
      </div>
      <div className="flex flex-wrap justify-end gap-2">
        <Button type="button" variant="outline" onClick={onClear} disabled={disabled}>
          <FilterX className="size-4" /> Limpar filtro
        </Button>
        <Button type="button" onClick={onApply} disabled={disabled}>
          <Search className="size-4" /> Filtrar
        </Button>
      </div>
    </div>
  )
}
