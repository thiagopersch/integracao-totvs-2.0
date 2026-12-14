/**
 * "Exportar" of the web demands page (DemandExportForm): Cliente(s) — "Todos os clientes existentes"
 * or a selection — and Período (ExportPeriodSelect presets), then XLSX or PDF. Both files come from
 * the server (the PDF is the same "Relatório de Demandas") and open in the share sheet.
 */
import { useState } from "react"
import { View } from "react-native"

import { errorMessage } from "@/api/client"
import { currentPeriod, type PeriodValue } from "@/api/hooks"
import { rpc } from "@/api/rpc"
import type { Named, NamedActive } from "@/api/types"
import { DateField } from "@/components/datetime"
import { PeriodBar, periodLabel } from "@/components/period"
import { PickerField, PickerSheet } from "@/components/picker"
import { SheetModal } from "@/components/sheet-modal"
import { useToast } from "@/components/toast"
import { Button, Muted, Row, SelectField } from "@/components/ui"
import { shareBase64 } from "@/lib/files"
import { spacing } from "@/theme/theme"

const ALL = "all"
const ALL_LABEL = "Todos os clientes existentes"

type Preset = "none" | "yearMonth" | "last7days" | "last15days" | "lastMonth" | "last6months" | "lastYear" | "custom"

const PRESETS: { id: Preset; name: string }[] = [
  { id: "none", name: "Todos os períodos" },
  { id: "yearMonth", name: "Ano e Mês" },
  { id: "last7days", name: "Últimos 7 dias" },
  { id: "last15days", name: "Últimos 15 dias" },
  { id: "lastMonth", name: "Mês passado" },
  { id: "last6months", name: "Últimos 6 meses" },
  { id: "lastYear", name: "Último ano" },
  { id: "custom", name: "Período específico" },
]

export function ExportDemandsSheet({
  visible,
  onClose,
  clients,
  branches,
}: {
  visible: boolean
  onClose: () => void
  clients: NamedActive[]
  branches: (Named & { clientId: string })[]
}) {
  const toast = useToast()
  const [clientIds, setClientIds] = useState<string[]>([ALL])
  const [branchIds, setBranchIds] = useState<string[]>([])
  const [preset, setPreset] = useState<Preset>("none")
  const [presetOpen, setPresetOpen] = useState(false)
  const [period, setPeriod] = useState<PeriodValue>(() => currentPeriod())
  const [from, setFrom] = useState("")
  const [to, setTo] = useState("")
  const [loading, setLoading] = useState<"xlsx" | "pdf" | null>(null)

  // "Todos os clientes existentes" works like a radio inside the multi-select, as on the web.
  const changeClients = (next: string[]) => {
    const hadAll = clientIds.includes(ALL)
    const hasAll = next.includes(ALL)
    if (hasAll && !hadAll) return setClientIds([ALL])
    const ids = next.filter((id) => id !== ALL)
    setClientIds(ids.length ? ids : [ALL])
    if (ids.length) setBranchIds((current) => current.filter((id) => branches.some((b) => b.id === id && ids.includes(b.clientId))))
  }

  const listed = branches.filter((b) => clientIds.includes(ALL) || clientIds.includes(b.clientId))
  const manyClients = new Set(listed.map((b) => b.clientId)).size > 1
  const branchOptions = listed.map((b) => ({
    id: b.id,
    color: b.color,
    name: manyClients ? `${clients.find((c) => c.id === b.clientId)?.name ?? "…"} — ${b.name}` : b.name,
  }))

  const exportPeriod =
    preset === "none"
      ? null
      : preset === "yearMonth"
        ? period
          ? { kind: "yearMonth", period }
          : null
        : preset === "custom"
          ? from && to
            ? { kind: "custom", from: from <= to ? from : to, to: from <= to ? to : from }
            : null
          : { kind: preset }
  const pending = (preset === "yearMonth" && !period) || (preset === "custom" && (!from || !to))
  const clientLabel = clientIds.includes(ALL)
    ? ALL_LABEL
    : clients
        .filter((c) => clientIds.includes(c.id))
        .map((c) => c.name)
        .join(", ")

  const run = async (kind: "xlsx" | "pdf") => {
    setLoading(kind)
    try {
      const result =
        kind === "xlsx"
          ? await rpc<{ base64: string; fileName: string }>("demands.exportXlsx", clientIds, exportPeriod, branchIds)
          : await rpc<{ base64: string; fileName: string }>(
              "demands.exportPdf",
              clientIds,
              exportPeriod,
              clientLabel,
              new Date().toLocaleString("pt-BR"),
              branchIds
            )
      await shareBase64(result.base64, result.fileName)
    } catch (error) {
      toast(errorMessage(error) || (kind === "xlsx" ? "Erro ao exportar XLSX" : "Erro ao exportar PDF"), "error")
    } finally {
      setLoading(null)
    }
  }

  return (
    <SheetModal visible={visible} title="Exportar demandas" onClose={onClose}>
      <PickerField
        label="Cliente(s)"
        multiple
        options={[{ id: ALL, name: ALL_LABEL }, ...clients.map((c) => ({ id: c.id, name: c.name, color: c.color }))]}
        value={clientIds}
        onChange={changeClients}
        placeholder="Selecione o(s) cliente(s)"
        emptyText="Nenhum cliente encontrado."
      />
      {branchOptions.length > 0 ? (
        <PickerField
          label="Filial(is)"
          multiple
          options={branchOptions}
          value={branchIds}
          onChange={setBranchIds}
          placeholder="Todas as filiais"
        />
      ) : null}
      <SelectField
        label="Período"
        icon="calendar-outline"
        value={PRESETS.find((p) => p.id === preset)?.name}
        onPress={() => setPresetOpen(true)}
      />
      {preset === "yearMonth" ? (
        <View style={{ gap: spacing.xs }}>
          <PeriodBar value={period} onChange={setPeriod} />
          {!period ? <Muted>Escolha o ano e o mês.</Muted> : <Muted>{periodLabel(period)}</Muted>}
        </View>
      ) : null}
      {preset === "custom" ? (
        <Row gap={spacing.md} style={{ alignItems: "flex-start" }}>
          <View style={{ flex: 1 }}>
            <DateField label="De" value={from} onChange={setFrom} />
          </View>
          <View style={{ flex: 1 }}>
            <DateField label="Até" value={to} onChange={setTo} />
          </View>
        </Row>
      ) : null}
      <Row gap={spacing.md}>
        <Button
          title="Exportar XLSX"
          icon="grid-outline"
          variant="secondary"
          style={{ flex: 1 }}
          loading={loading === "xlsx"}
          disabled={!!loading || pending}
          onPress={() => void run("xlsx")}
        />
        <Button
          title="Exportar PDF"
          icon="document-text-outline"
          style={{ flex: 1 }}
          loading={loading === "pdf"}
          disabled={!!loading || pending}
          onPress={() => void run("pdf")}
        />
      </Row>
      <PickerSheet
        visible={presetOpen}
        title="Período"
        options={PRESETS}
        selected={[preset]}
        onClose={() => setPresetOpen(false)}
        onChange={(ids) => ids[0] && setPreset(ids[0] as Preset)}
      />
    </SheetModal>
  )
}
