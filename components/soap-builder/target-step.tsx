"use client"

import { ClientSelect } from "@/components/shared/client-select"
import { Combobox } from "@/components/ui/combobox"
import { Field, FieldLabel } from "@/components/ui/field"
import { Input } from "@/components/ui/input"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import type { ClientOption, DataserverOption, EndpointMethod, EndpointType, ProcessOption, SistemaOption, TbcOption } from "./types"

type TargetStepProps = {
  endpointTypes: EndpointType[]
  selectedType: EndpointType | undefined
  selectedTypeId: string
  handleSelectType: (type: EndpointType) => void
  dataservers: DataserverOption[]
  selectedDataserverId: string
  handleSelectDataserver: (id: string) => void
  processes: ProcessOption[]
  selectedProcessId: string
  handleSelectProcess: (id: string) => void
  methods: EndpointMethod[]
  selectedMethodId: string
  handleSelectMethod: (id: string) => void
  sistemas: SistemaOption[]
  selectedSistemaId: string
  handleSelectSistema: (id: string) => void
  clients: ClientOption[]
  selectedClientId: string
  handleSelectClient: (id: string) => void
  tbcsForClient: TbcOption[]
  selectedTbcId: string
  handleSelectTbc: (id: string) => void
  fullUrl: string
  timeout: number
  setTimeout_: (timeout: number) => void
}

export function TargetStep({ endpointTypes, selectedType, selectedTypeId, handleSelectType, dataservers, selectedDataserverId, handleSelectDataserver, processes, selectedProcessId, handleSelectProcess, methods, selectedMethodId, handleSelectMethod, sistemas, selectedSistemaId, handleSelectSistema, clients, selectedClientId, handleSelectClient, tbcsForClient, selectedTbcId, handleSelectTbc, fullUrl, timeout, setTimeout_ }: TargetStepProps) {
  return (
    <fieldset className="space-y-3 rounded-xl border p-3">
      <legend className="px-1 text-sm font-medium text-muted-foreground">1. Destino da chamada</legend>
      <div className="grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-4">
        <Field>
          <FieldLabel>Tipo</FieldLabel>
          <Select
            items={endpointTypes.map((t) => ({ value: t.id, label: `${t.label} (${t.type})` }))}
            value={selectedTypeId || null}
            onValueChange={(v) => {
              const type = endpointTypes.find((t) => t.id === v)
              if (type) handleSelectType(type)
            }}
          >
            <SelectTrigger className="w-full">
              <SelectValue placeholder="Selecionar tipo..." />
            </SelectTrigger>
            <SelectContent>
              {endpointTypes.map((t) => (
                <SelectItem key={t.id} value={t.id}>
                  {t.label} ({t.type})
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </Field>
        {selectedType?.type === "dataserver" && (
          <Field>
            <FieldLabel>Dataserver</FieldLabel>
            <Combobox
              items={dataservers.map((d) => ({ value: d.id, label: `${d.name} (${d.code})` }))}
              value={selectedDataserverId}
              onValueChange={handleSelectDataserver}
              placeholder="Selecionar dataserver..."
              searchPlaceholder="Buscar dataserver..."
              emptyText="Nenhum dataserver encontrado."
            />
          </Field>
        )}
        {selectedType?.type === "process" && (
          <Field>
            <FieldLabel>Processo</FieldLabel>
            <Combobox
              items={processes.map((p) => ({ value: p.id, label: `${p.name} (${p.code})` }))}
              value={selectedProcessId}
              onValueChange={handleSelectProcess}
              placeholder="Selecionar processo..."
              searchPlaceholder="Buscar processo..."
              emptyText="Nenhum processo encontrado."
            />
          </Field>
        )}
        <Field>
          <FieldLabel>Método</FieldLabel>
          <Select
            items={methods.map((m) => ({ value: m.id, label: `${m.label} (${m.method})` }))}
            value={selectedMethodId || null}
            onValueChange={(v) => handleSelectMethod(v || "")}
          >
            <SelectTrigger className="w-full">
              <SelectValue placeholder="Selecionar método..." />
            </SelectTrigger>
            <SelectContent>
              {methods.map((m) => (
                <SelectItem key={m.id} value={m.id}>
                  {m.label} ({m.method})
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </Field>
        <Field>
          <FieldLabel>Sistema TOTVS</FieldLabel>
          <Select
            items={sistemas.map((s) => ({ value: s.id, label: `${s.code} - ${s.internalName}` }))}
            value={selectedSistemaId || null}
            onValueChange={(v) => handleSelectSistema(v || "")}
          >
            <SelectTrigger className="w-full">
              <SelectValue placeholder="Selecionar sistema..." />
            </SelectTrigger>
            <SelectContent>
              {sistemas.map((s) => (
                <SelectItem key={s.id} value={s.id}>
                  {s.code} - {s.internalName}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </Field>
      </div>
      <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
        <Field>
          <FieldLabel>Cliente</FieldLabel>
          <ClientSelect
            searchable
            clients={clients}
            value={selectedClientId}
            onValueChange={handleSelectClient}
            placeholder="Selecionar cliente..."
          />
        </Field>
        <Field>
          <FieldLabel>TBC</FieldLabel>
          <Combobox
            items={tbcsForClient.map((t) => ({
              value: t.id,
              label: `${t.name}${t.client ? ` (${t.client.name})` : ""}`,
            }))}
            value={selectedTbcId}
            onValueChange={handleSelectTbc}
            placeholder="Selecionar TBC..."
            searchPlaceholder="Buscar TBC..."
            emptyText="Nenhum TBC encontrado."
          />
        </Field>
      </div>
      <div className="grid grid-cols-1 gap-4 md:grid-cols-[1fr_auto]">
        <Field>
          <FieldLabel htmlFor="soap-url">URL da requisição</FieldLabel>
          <Input
            id="soap-url"
            value={fullUrl}
            readOnly
            className="w-full font-mono text-xs"
            placeholder="Selecione o sistema e o TBC..."
          />
        </Field>
        <Field>
          <FieldLabel htmlFor="soap-timeout">Tempo limite (ms)</FieldLabel>
          <Input id="soap-timeout"
            type="number"
            value={timeout}
            onChange={(e) => setTimeout_(Number(e.target.value))}
            className="w-full md:w-40"
          />
        </Field>
      </div>
    </fieldset>
  )
}
