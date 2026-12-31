"use client"

import { useEffect, useState } from "react"
import { Loader2, Plus } from "lucide-react"
import { getBackupSqls, listBackupFiltersForDocs, listBackupSentencesForDocs } from "@/actions/integrations/sql-docs"
import { Button } from "@/components/ui/button"
import { Combobox } from "@/components/ui/combobox"
import { Field, FieldLabel } from "@/components/ui/field"
import { MultiSelect, type MultiSelectItem } from "@/components/ui/multi-select"
import { Skeleton } from "@/components/ui/skeleton"
import { MAX_SENTENCES_PER_IMPORT } from "@/lib/sql-docs/types"
import { toast } from "@/lib/toast"

export interface ImportedSentence {
  id: string
  code: string
  name: string
  sql: string
}

type LoadSqls = (ids: string[]) => Promise<{ success: true; items: ImportedSentence[]; skipped: number } | { success: false; error: string }>

interface SentencePickerProps {
  id: string
  label: string
  items: MultiSelectItem[]
  emptyText: string
  disabled: boolean
  load: LoadSqls
  onImport: (sentences: ImportedSentence[]) => void
}

/** Pick one or many sentences, then import their SQL. */
export function SentencePicker({ id, label, items, emptyText, disabled, load, onImport }: SentencePickerProps) {
  const [selected, setSelected] = useState<string[]>([])
  const [loading, setLoading] = useState(false)
  const tooMany = selected.length > MAX_SENTENCES_PER_IMPORT

  async function handleImport() {
    setLoading(true)
    try {
      const res = await load(selected)
      if (!res.success) {
        toast.error(res.error)
        return
      }
      if (res.skipped) toast.warning(`${res.skipped} sentença(s) sem SQL foram ignoradas`)
      if (res.items.length === 0) return
      setSelected([])
      onImport(res.items)
    } catch (error) {
      toast.error((error as Error).message || "Não foi possível carregar o SQL")
    } finally {
      setLoading(false)
    }
  }

  return (
    <Field>
      <FieldLabel htmlFor={id}>{label}</FieldLabel>
      <div className="flex flex-wrap items-start gap-2">
        <div className="min-w-60 flex-1">
          <MultiSelect
            id={id}
            items={items}
            value={selected}
            onValueChange={setSelected}
            tree
            selectAll
            selectAllLabel="Selecionar todas"
            maxVisible={3}
            disabled={disabled || loading}
            emptyText={emptyText}
          />
        </div>
        <Button type="button" variant="outline" disabled={disabled || loading || selected.length === 0 || tooMany} onClick={() => void handleImport()}>
          {loading ? <Loader2 className="h-4 w-4 animate-spin mr-2" /> : <Plus className="h-4 w-4 mr-2" />}
          {selected.length > 1 ? `Usar ${selected.length} sentenças` : "Usar sentença"}
        </Button>
      </div>
      {tooMany && <p className="text-sm text-destructive">Escolha no máximo {MAX_SENTENCES_PER_IMPORT} sentenças por vez.</p>}
    </Field>
  )
}

interface BackupSentencePickerProps {
  id: string
  /** Remount (via `key`) when it changes, so filter and selection start over. */
  clientId: string
  disabled: boolean
  onImport: (sentences: ImportedSentence[]) => void
}

/** Backup filter first, then the sentences saved by it. */
export function BackupSentencePicker({ id, clientId, disabled, onImport }: BackupSentencePickerProps) {
  const [filters, setFilters] = useState<{ id: string; label: string }[] | null>(null)
  const [filterId, setFilterId] = useState<string | null>(null)
  const [loaded, setLoaded] = useState<{ filterId: string; items: MultiSelectItem[] } | null>(null)
  const sentences = loaded && loaded.filterId === filterId ? loaded.items : null

  useEffect(() => {
    let alive = true
    void listBackupFiltersForDocs(clientId).then((res) => {
      if (!alive) return
      if (!res.success) toast.error(res.error)
      setFilters(res.success ? res.filters : [])
    })
    return () => {
      alive = false
    }
  }, [clientId])

  useEffect(() => {
    if (!filterId) return
    let alive = true
    void listBackupSentencesForDocs(filterId).then((res) => {
      if (!alive) return
      if (!res.success) toast.error(res.error)
      setLoaded({ filterId, items: res.success ? res.sentences.map((s) => ({ value: s.id, code: s.code, label: s.label })) : [] })
    })
    return () => {
      alive = false
    }
  }, [filterId])

  if (!filters) return <Skeleton className="h-10 w-full rounded-md" />
  if (filters.length === 0) return <p className="text-sm text-muted-foreground">Este cliente não tem filtros ativos com backup de sentenças.</p>

  return (
    <div className="space-y-4">
      <Field>
        <FieldLabel htmlFor={`${id}-filter`}>Filtro de backup</FieldLabel>
        <Combobox
          id={`${id}-filter`}
          items={filters.map((f) => ({ value: f.id, label: f.label }))}
          value={filterId}
          onValueChange={setFilterId}
          disabled={disabled}
          emptyText="Nenhum filtro encontrado."
        />
      </Field>
      {filterId &&
        (sentences ? (
          <SentencePicker key={filterId} id={id} label="Sentenças do backup" items={sentences} emptyText="Nenhuma sentença neste backup." disabled={disabled} load={getBackupSqls} onImport={onImport} />
        ) : (
          <Skeleton className="h-10 w-full rounded-md" />
        ))}
    </div>
  )
}
