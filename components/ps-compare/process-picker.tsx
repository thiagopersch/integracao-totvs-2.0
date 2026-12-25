"use client"

import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import { PortalSelect, type Portal } from "@/components/ps-docs/portal-select"
import { processLabel } from "@/components/ps-docs/process-select"
import { Combobox } from "@/components/ui/combobox"
import { Field, FieldLabel } from "@/components/ui/field"
import { MultiSelect } from "@/components/ui/multi-select"
import { Progress, ProgressLabel, ProgressValue } from "@/components/ui/progress"
import { Skeleton } from "@/components/ui/skeleton"
import type { PortalProcessRef } from "@/lib/ps-docs/types"

export type { Portal }

export interface ProcessPickerProps {
  title: string
  description: string
  portals: Portal[] | null
  loadingPortals: boolean
  portalId: string
  onPortalChange: (id: string) => void
  processes: PortalProcessRef[] | null
  loadingProcesses: boolean
  psId: string
  onPsChange: (id: string) => void
  progress: { done: number; total: number } | null
  disabled?: boolean
  /** When set, this side takes several processes instead of one. */
  multiple?: { values: string[]; onChange: (ids: string[]) => void }
}

/** One side of the comparison: portal first, then one of that portal's active processes. */
export function ProcessPicker(props: ProcessPickerProps) {
  const { portals, processes, progress } = props
  return (
    <Card>
      <CardHeader>
        <CardTitle>{props.title}</CardTitle>
        <p className="text-sm text-muted-foreground">{props.description}</p>
      </CardHeader>
      <CardContent className="space-y-4">
        <Field>
          <FieldLabel>Portal *</FieldLabel>
          <PortalSelect
            portals={portals}
            loading={props.loadingPortals}
            value={props.portalId}
            onChange={props.onPortalChange}
            unloadedPlaceholder="Carregue os portais"
            disabled={props.disabled}
          />
        </Field>
        <Field>
          <FieldLabel>Processo seletivo *</FieldLabel>
          {props.loadingProcesses ? (
            <Skeleton className="h-10 w-full" />
          ) : props.multiple ? (
            <MultiSelect
              items={(processes ?? []).map((p) => ({ value: p.id, label: processLabel(p) }))}
              value={props.multiple.values}
              onValueChange={props.multiple.onChange}
              placeholder={!props.portalId ? "Selecione o portal primeiro" : processes?.length === 0 ? "Nenhum processo ativo" : "Selecione os processos seletivos"}
              searchPlaceholder="Buscar processo..."
              disabled={props.disabled || !processes || processes.length === 0}
            />
          ) : (
            <Combobox
              items={(processes ?? []).map((p) => ({ value: p.id, label: processLabel(p) }))}
              value={props.psId}
              onValueChange={props.onPsChange}
              placeholder={!props.portalId ? "Selecione o portal primeiro" : processes?.length === 0 ? "Nenhum processo ativo" : "Selecione o processo seletivo"}
              disabled={props.disabled || !processes || processes.length === 0}
            />
          )}
        </Field>
        {progress && (
          <Progress value={progress.total ? (progress.done / progress.total) * 100 : null}>
            <ProgressLabel>{progress.done === progress.total ? "Estrutura carregada" : "Lendo etapas..."}</ProgressLabel>
            <ProgressValue>
              {progress.done}/{progress.total}
            </ProgressValue>
          </Progress>
        )}
      </CardContent>
    </Card>
  )
}
