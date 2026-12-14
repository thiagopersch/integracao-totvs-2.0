/**
 * "Importar" of the web demands page: pick a spreadsheet (.xlsx/.xls/.csv), the server reads and
 * matches it (parseDemandImport), then the review — every row editable, "aplicar às linhas abaixo"
 * per column, search — and commitDemandImport. Rows equal to an existing demand are overwritten.
 */
import { Ionicons } from "@expo/vector-icons"
import { useQueryClient } from "@tanstack/react-query"
import { router, Stack } from "expo-router"
import { useCallback, useDeferredValue, useMemo, useState } from "react"
import { Alert, FlatList, Platform, Pressable, Text, TextInput, View } from "react-native"
import { useSafeAreaInsets } from "react-native-safe-area-context"

import { ApiError, errorMessage } from "@/api/client"
import { currentPeriod, useDemandOptions } from "@/api/hooks"
import { rpc } from "@/api/rpc"
import type { DemandOptions } from "@/api/types"
import { DateField } from "@/components/datetime"
import { PickerField, type PickerOption } from "@/components/picker"
import { SheetModal } from "@/components/sheet-modal"
import { useToast } from "@/components/toast"
import { Body, Button, Card, Chip, FieldLabel, LoadingView, Muted, Row, TextField } from "@/components/ui"
import { branchesOfClient } from "@/lib/cascade"
import { pickFile, type PickedFile } from "@/lib/files"
import { formatDate } from "@/lib/format"
import { DEMAND_STATUSES, PRIORITIES, priorityColor, priorityLabel, statusColor, statusLabel } from "@/lib/labels"
import { font, radius, spacing, useTheme } from "@/theme/theme"

type FieldMatch = { rawValue: string; matchedId: string | null; status: "matched" | "ambiguous" | "unmatched" }
type ParsedRow = {
  rowNumber: number
  sourceLabel: string
  date: { raw: string; parsed: string | null }
  client: FieldMatch
  branch: FieldMatch
  analyst: FieldMatch
  requester: FieldMatch
  department: FieldMatch
  demandType: FieldMatch
  name: string
  description: string
  hours: { raw: string; parsed: number | null }
  priority: string
  status: string
}
type EditableRow = {
  rowNumber: number
  sourceLabel: string
  date: string
  clientId: string
  branchId: string
  analystId: string
  requesterId: string
  departmentId: string
  demandTypeId: string
  name: string
  description: string
  hours: string
  priority: string
  status: string
  clientHint: string
  branchHint: string
  analystHint: string
}
type FillDownField = "clientId" | "branchId" | "analystId" | "requesterId" | "departmentId" | "demandTypeId" | "priority" | "status"
type PickerKey = "clientId" | "branchId" | "analystId" | "requesterId" | "departmentId" | "demandTypeId"
type ErrorField = "date" | "hours" | "name" | "description" | "clientId" | "branchId" | "analystId" | "demandTypeId"
type Catalogs = Record<"clients" | "branches" | "analysts" | "requesters" | "departments" | "demandTypes", PickerOption[]>
type Form = NonNullable<DemandOptions["form"]>

const FILL_DOWN_LABELS: Record<FillDownField, string> = {
  clientId: "Cliente",
  branchId: "Filial",
  analystId: "Analista",
  requesterId: "Solicitante",
  departmentId: "Setor",
  demandTypeId: "Tipo de Demanda",
  priority: "Prioridade",
  status: "Status",
}

const ACCEPT = [
  "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  "application/vnd.ms-excel",
  "text/csv",
  "text/comma-separated-values",
]
const MAX_BYTES = 5 * 1024 * 1024

const matched = (m: FieldMatch) => (m.status === "matched" ? (m.matchedId ?? "") : "")
const parseHours = (text: string) => parseFloat(text.replace(",", "."))
const normalize = (value: string) => value.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase()

/** Filial of a row once its client is known: the one the spreadsheet names, or the only one. */
function branchFor(branches: Form["branches"], clientId: string, hint: string): string {
  const options = branchesOfClient(branches, clientId)
  const named = options.find((b) => normalize(b.name) === normalize(hint.trim()))
  return named?.id ?? (!hint.trim() && options.length === 1 ? options[0].id : "")
}

function initialRow(row: ParsedRow, branches: Form["branches"]): EditableRow {
  return {
    rowNumber: row.rowNumber,
    sourceLabel: row.sourceLabel,
    date: row.date.parsed ? row.date.parsed.slice(0, 10) : "",
    clientId: matched(row.client),
    branchId: matched(row.branch) || branchFor(branches, matched(row.client), row.branch.rawValue),
    analystId: matched(row.analyst),
    requesterId: matched(row.requester),
    departmentId: matched(row.department),
    demandTypeId: matched(row.demandType),
    name: row.name,
    description: row.description,
    hours: row.hours.parsed !== null ? String(row.hours.parsed) : row.hours.raw,
    priority: row.priority,
    status: row.status,
    clientHint: row.client.rawValue,
    branchHint: row.branch.rawValue,
    analystHint: row.analyst.rawValue,
  }
}

function rowFieldErrors(row: EditableRow, branches: Form["branches"]): Partial<Record<ErrorField, string>> {
  const errors: Partial<Record<ErrorField, string>> = {}
  if (!row.branchId && branchesOfClient(branches, row.clientId).length) errors.branchId = "Filial é obrigatória"
  if (!row.date) errors.date = "Data inválida"
  const hours = parseHours(row.hours)
  if (!row.hours || Number.isNaN(hours) || hours <= 0) errors.hours = "Horas inválidas"
  if (!row.name.trim()) errors.name = "Nome é obrigatório"
  if (!row.description.trim()) errors.description = "Descrição é obrigatória"
  if (!row.clientId) errors.clientId = "Cliente não identificado"
  if (!row.analystId) errors.analystId = "Analista não identificado"
  if (!row.demandTypeId) errors.demandTypeId = "Tipo de demanda não identificado"
  return errors
}

export default function DemandImportScreen() {
  const [period] = useState(() => currentPeriod())
  const options = useDemandOptions(period)
  const form = options.data?.form
  const [parsed, setParsed] = useState<{ fileName: string; rows: ParsedRow[] } | null>(null)

  if (!form) return <LoadingView />
  return parsed ? (
    <Review fileName={parsed.fileName} parsedRows={parsed.rows} form={form} onBack={() => setParsed(null)} />
  ) : (
    <PickStep onParsed={setParsed} />
  )
}

function PickStep({ onParsed }: { onParsed: (result: { fileName: string; rows: ParsedRow[] }) => void }) {
  const toast = useToast()
  const { colors } = useTheme()
  const [file, setFile] = useState<PickedFile | null>(null)
  const [loading, setLoading] = useState(false)

  const choose = async () => {
    try {
      const picked = await pickFile(ACCEPT, MAX_BYTES)
      if (picked) setFile(picked)
    } catch (error) {
      toast(errorMessage(error), "error")
    }
  }

  const analyze = async () => {
    if (!file) return toast("Selecione um arquivo para importar", "error")
    setLoading(true)
    try {
      const result = await rpc<{ fileName: string; rows: ParsedRow[] }>("demands.parseImport", {
        file: { __file: { name: file.name, type: file.mimeType, base64: file.base64 } },
      })
      onParsed(result)
    } catch (error) {
      toast(errorMessage(error) || "Erro ao analisar arquivo", "error")
    } finally {
      setLoading(false)
    }
  }

  return (
    <View style={{ flex: 1, backgroundColor: colors.background, padding: spacing.lg, gap: spacing.lg }}>
      <Stack.Screen options={{ title: "Importar demandas" }} />
      <FieldLabel label="Planilha de demandas" />
      <Pressable
        onPress={choose}
        accessibilityRole="button"
        accessibilityLabel="Escolher planilha"
        style={{
          borderWidth: 1,
          borderStyle: "dashed",
          borderColor: colors.border,
          borderRadius: radius.md,
          padding: spacing.xl,
          alignItems: "center",
          gap: spacing.sm,
          backgroundColor: colors.card,
        }}
      >
        <Ionicons name={file ? "document-attach-outline" : "cloud-upload-outline"} size={32} color={colors.primary} />
        <Body style={{ fontWeight: "600", textAlign: "center" }}>{file ? file.name : "Escolher arquivo"}</Body>
        <Muted>.xlsx, .xls ou .csv · até 5 MB</Muted>
      </Pressable>
      <Muted>
        Aceita o formato da exportação de demandas ou planilhas de apontamento de horas (ex: modelo de parceiros), com
        colunas Data, Cliente, Analista, Solicitante, Setor, Demanda, Descrição e Horas. Planilhas com várias abas (uma
        por mês) são combinadas automaticamente.
      </Muted>
      <Button title="Analisar arquivo" icon="search" onPress={analyze} loading={loading} disabled={loading || !file} />
    </View>
  )
}

function Review({
  fileName,
  parsedRows,
  form,
  onBack,
}: {
  fileName: string
  parsedRows: ParsedRow[]
  form: Form
  onBack: () => void
}) {
  const { colors } = useTheme()
  const toast = useToast()
  const insets = useSafeAreaInsets()
  const queryClient = useQueryClient()
  const [rows, setRows] = useState<EditableRow[]>(() => parsedRows.map((r) => initialRow(r, form.branches)))
  const [serverErrors, setServerErrors] = useState<Record<number, string>>({})
  const [search, setSearch] = useState("")
  const deferredSearch = useDeferredValue(search)
  const [editing, setEditing] = useState<number | null>(null)
  const [submitting, setSubmitting] = useState(false)

  const catalogs: Catalogs = useMemo(() => {
    const toOptions = (items: { id: string; name: string; color: string }[]): PickerOption[] =>
      items.map((i) => ({ id: i.id, name: i.name, color: i.color }))
    return {
      clients: toOptions(form.clients),
      branches: toOptions(form.branches),
      analysts: toOptions(form.analysts),
      requesters: toOptions(form.requesters),
      departments: toOptions(form.departments),
      demandTypes: toOptions(form.demandTypes),
    }
  }, [form])
  const labelOf = useMemo(() => {
    const map = new Map<string, string>()
    for (const list of Object.values(catalogs)) for (const o of list) map.set(o.id, o.name)
    return (id: string) => (id ? map.get(id) : undefined)
  }, [catalogs])

  const errorsByRow = useMemo(() => {
    const map = new Map<number, { fields: Partial<Record<ErrorField, string>>; messages: string[] }>()
    for (const row of rows) {
      const fields = rowFieldErrors(row, form.branches)
      const messages = Object.values(fields) as string[]
      if (serverErrors[row.rowNumber]) messages.push(serverErrors[row.rowNumber])
      map.set(row.rowNumber, { fields, messages })
    }
    return map
  }, [rows, serverErrors, form.branches])
  const readyCount = rows.filter((r) => !errorsByRow.get(r.rowNumber)?.messages.length).length

  const filtered = useMemo(() => {
    const term = normalize(deferredSearch.trim())
    if (!term) return rows
    return rows.filter((row) =>
      normalize(
        [
          row.sourceLabel,
          row.date,
          labelOf(row.clientId) ?? row.clientHint,
          labelOf(row.branchId) ?? row.branchHint,
          labelOf(row.analystId) ?? row.analystHint,
          labelOf(row.requesterId),
          labelOf(row.departmentId),
          labelOf(row.demandTypeId),
          row.name,
          row.description,
          row.hours,
          priorityLabel(row.priority),
          statusLabel(row.status),
        ]
          .filter(Boolean)
          .join(" ")
      ).includes(term)
    )
  }, [rows, deferredSearch, labelOf])

  /** A new client on a row drops the previous one's filial and picks its own when it can. */
  const withBranch = (row: EditableRow, patch: Partial<EditableRow>): EditableRow => {
    const next = { ...row, ...patch }
    if (patch.clientId !== undefined && patch.clientId !== row.clientId) {
      next.branchId = branchFor(form.branches, next.clientId, next.branchHint)
    }
    return next
  }
  const updateRow = (rowNumber: number, patch: Partial<EditableRow>) =>
    setRows((prev) => prev.map((r) => (r.rowNumber === rowNumber ? withBranch(r, patch) : r)))

  const fillDown = (field: FillDownField, row: EditableRow) => {
    const value = row[field]
    if (!value) return
    const label =
      field === "priority" ? priorityLabel(value) : field === "status" ? statusLabel(value) : (labelOf(value) ?? value)
    Alert.alert(
      "Aplicar valor às linhas abaixo",
      `Deseja aplicar o valor "${label}" à coluna ${FILL_DOWN_LABELS[field]} em todas as linhas abaixo desta? Somente esta coluna será alterada.${
        search.trim() ? " Linhas ocultas pelo filtro de busca não serão alteradas." : ""
      }`,
      [
        { text: "Cancelar", style: "cancel" },
        {
          text: "Aplicar",
          onPress: () => {
            const visible = new Set(filtered.map((r) => r.rowNumber))
            setRows((prev) => {
              const origin = prev.findIndex((r) => r.rowNumber === row.rowNumber)
              return prev.map((r, index) => {
                if (index <= origin || !visible.has(r.rowNumber)) return r
                // A filial only fits rows of its client.
                if (field === "branchId" && !form.branches.some((b) => b.id === value && b.clientId === r.clientId)) return r
                return withBranch(r, { [field]: value })
              })
            })
          },
        },
      ]
    )
  }

  const confirm = async () => {
    setSubmitting(true)
    setServerErrors({})
    try {
      const result = await rpc<{ createdCount: number; updatedCount: number }>("demands.commitImport", {
        rows: rows.map((r) => ({
          rowNumber: r.rowNumber,
          date: new Date(`${r.date}T00:00:00.000Z`).toISOString(),
          clientId: r.clientId,
          branchId: r.branchId || undefined,
          analystId: r.analystId,
          requesterId: r.requesterId || undefined,
          departmentId: r.departmentId || undefined,
          demandTypeId: r.demandTypeId,
          name: r.name.trim(),
          description: r.description.trim(),
          hours: parseHours(r.hours),
          priority: r.priority,
          status: r.status,
        })),
      })
      const parts: string[] = []
      if (result.createdCount) parts.push(`${result.createdCount} criada(s)`)
      if (result.updatedCount) parts.push(`${result.updatedCount} atualizada(s)`)
      toast(`Importação concluída: ${parts.join(", ") || "nenhuma alteração"}`)
      for (const key of ["demands", "dashboard", "contracts"]) {
        void queryClient.invalidateQueries({ queryKey: [key] })
        void queryClient.invalidateQueries({ queryKey: ["rpc", key] })
      }
      router.back()
    } catch (error) {
      const rowErrors = error instanceof ApiError ? error.extra.rowErrors : undefined
      if (Array.isArray(rowErrors) && rowErrors.length) {
        setServerErrors(
          Object.fromEntries(
            (rowErrors as { rowNumber: number; message: string }[]).map((e) => [e.rowNumber, e.message])
          )
        )
      }
      toast(errorMessage(error) || "Erro ao importar demandas", "error")
    } finally {
      setSubmitting(false)
    }
  }

  const renderItem = useCallback(
    ({ item }: { item: EditableRow }) => {
      const messages = errorsByRow.get(item.rowNumber)?.messages ?? []
      const ok = messages.length === 0
      return (
        <Card onPress={() => setEditing(item.rowNumber)} accent={ok ? colors.success : colors.error}>
          <Row style={{ justifyContent: "space-between" }}>
            <Muted numberOfLines={1} style={{ flex: 1 }}>
              {item.sourceLabel}
            </Muted>
            <Ionicons
              name={ok ? "checkmark-circle" : "alert-circle"}
              size={18}
              color={ok ? colors.success : colors.error}
              accessibilityLabel={ok ? "Pronta para importar" : "Linha com erros"}
            />
          </Row>
          <Text style={[font.body, { color: colors.text, fontWeight: "600" }]} numberOfLines={2}>
            {item.name || "(sem nome)"}
          </Text>
          <Muted numberOfLines={2}>
            {[
              item.date ? formatDate(item.date) : "sem data",
              labelOf(item.clientId) ?? (item.clientHint ? `${item.clientHint}?` : "sem cliente"),
              ...(item.branchId ? [labelOf(item.branchId) ?? ""] : []),
              labelOf(item.analystId) ?? (item.analystHint ? `${item.analystHint}?` : "sem analista"),
              `${item.hours || "?"}h`,
            ].join(" · ")}
          </Muted>
          {!ok ? (
            <Text style={[font.small, { color: colors.error }]} numberOfLines={3}>
              {messages.join(" · ")}
            </Text>
          ) : null}
        </Card>
      )
    },
    [errorsByRow, colors, labelOf]
  )

  const editingRow = editing !== null ? rows.find((r) => r.rowNumber === editing) : undefined

  return (
    <View style={{ flex: 1, backgroundColor: colors.background }}>
      <Stack.Screen options={{ title: "Revisar importação" }} />
      <FlatList
        data={filtered}
        keyExtractor={(item) => String(item.rowNumber)}
        renderItem={renderItem}
        contentContainerStyle={{ padding: spacing.lg, gap: spacing.md, paddingBottom: 160 }}
        keyboardShouldPersistTaps="handled"
        keyboardDismissMode="on-drag"
        ListHeaderComponent={
          <View style={{ gap: spacing.md }}>
            <Body style={{ fontWeight: "600" }} numberOfLines={2}>
              {fileName}
            </Body>
            <Muted>
              Linhas com data, cliente, filial, analista, nome, horas, solicitante e setor iguais aos de uma demanda já
              existente serão atualizadas (sobrescritas) automaticamente ao final da importação.
            </Muted>
            <View
              style={{
                flexDirection: "row",
                alignItems: "center",
                gap: spacing.sm,
                paddingHorizontal: spacing.md,
                borderRadius: radius.md,
                borderWidth: 1,
                borderColor: colors.border,
                backgroundColor: colors.input,
              }}
            >
              <Ionicons name="search" size={18} color={colors.muted} />
              <TextInput
                value={search}
                onChangeText={setSearch}
                placeholder="Buscar em qualquer campo da tabela..."
                placeholderTextColor={colors.subtle}
                style={[font.body, { flex: 1, color: colors.text, paddingVertical: Platform.OS === "ios" ? 11 : 7 }]}
                autoCorrect={false}
                accessibilityLabel="Buscar linhas"
              />
            </View>
          </View>
        }
      />
      <View
        style={{
          position: "absolute",
          left: 0,
          right: 0,
          bottom: 0,
          padding: spacing.lg,
          paddingBottom: insets.bottom + spacing.md,
          gap: spacing.sm,
          backgroundColor: colors.card,
          borderTopWidth: 1,
          borderTopColor: colors.border,
        }}
      >
        <Muted style={{ textAlign: "center" }}>
          {readyCount} de {rows.length} linha(s) prontas para importar
        </Muted>
        <Row gap={spacing.md}>
          <Button
            title="Outro arquivo"
            variant="secondary"
            style={{ flex: 1 }}
            onPress={onBack}
            disabled={submitting}
          />
          <Button
            title="Confirmar Importação"
            style={{ flex: 1.4 }}
            onPress={confirm}
            loading={submitting}
            disabled={submitting || readyCount < rows.length}
          />
        </Row>
      </View>
      <RowSheet
        row={editingRow}
        errors={editingRow ? (errorsByRow.get(editingRow.rowNumber)?.fields ?? {}) : {}}
        catalogs={catalogs}
        branches={editingRow ? branchesOfClient(form.branches, editingRow.clientId) : []}
        onClose={() => setEditing(null)}
        onChange={(patch) => editingRow && updateRow(editingRow.rowNumber, patch)}
        onFillDown={(field) => editingRow && fillDown(field, editingRow)}
      />
    </View>
  )
}

function RowSheet({
  row,
  errors,
  catalogs,
  branches,
  onClose,
  onChange,
  onFillDown,
}: {
  row: EditableRow | undefined
  errors: Partial<Record<ErrorField, string>>
  catalogs: Catalogs
  /** Filiais of the row's client. */
  branches: Form["branches"]
  onClose: () => void
  onChange: (patch: Partial<EditableRow>) => void
  onFillDown: (field: FillDownField) => void
}) {
  const fill = (field: FillDownField) =>
    row && row[field] ? (
      <Button
        compact
        variant="ghost"
        icon="arrow-down"
        title={`Aplicar às linhas abaixo (${FILL_DOWN_LABELS[field]})`}
        onPress={() => onFillDown(field)}
      />
    ) : null
  const picker = (field: PickerKey, label: string, options: PickerOption[], placeholder: string, required: boolean) =>
    row ? (
      <View style={{ gap: 2 }}>
        <PickerField
          label={label}
          required={required}
          options={options}
          value={row[field] ? [row[field]] : []}
          onChange={(ids) => onChange({ [field]: ids[0] ?? "" })}
          placeholder={placeholder}
          error={required ? errors[field as ErrorField] : undefined}
          clearable={!required}
        />
        {fill(field)}
      </View>
    ) : null

  return (
    <SheetModal
      visible={!!row}
      title={row?.sourceLabel ?? ""}
      onClose={onClose}
      onApply={onClose}
      applyLabel="Concluir"
    >
      {row ? (
        <>
          <DateField
            label="Data"
            required
            value={row.date}
            onChange={(date) => onChange({ date })}
            error={errors.date}
          />
          {picker("clientId", "Cliente", catalogs.clients, row.clientHint || "Selecione...", true)}
          {branches.length > 0 ? picker("branchId", "Filial", branches, row.branchHint || "Selecione...", true) : null}
          {picker("analystId", "Analista", catalogs.analysts, row.analystHint || "Selecione...", true)}
          {picker("requesterId", "Solicitante", catalogs.requesters, "Nenhum", false)}
          {picker("departmentId", "Setor", catalogs.departments, "Nenhum", false)}
          <TextField
            label="Nome"
            required
            value={row.name}
            onChangeText={(name) => onChange({ name })}
            error={errors.name}
          />
          <TextField
            label="Descrição"
            required
            value={row.description}
            onChangeText={(description) => onChange({ description })}
            error={errors.description}
            multiline
          />
          <TextField
            label="Horas"
            required
            value={row.hours}
            onChangeText={(hours) => onChange({ hours })}
            error={errors.hours}
            keyboardType="decimal-pad"
          />
          {picker("demandTypeId", "Tipo de Demanda", catalogs.demandTypes, "Selecione...", true)}
          <View style={{ gap: spacing.sm }}>
            <FieldLabel label="Prioridade" />
            <Row wrap gap={spacing.sm}>
              {PRIORITIES.map((p) => (
                <Chip
                  key={p}
                  label={priorityLabel(p)}
                  color={priorityColor(p)}
                  selected={row.priority === p}
                  onPress={() => onChange({ priority: p })}
                />
              ))}
            </Row>
            {fill("priority")}
          </View>
          <View style={{ gap: spacing.sm }}>
            <FieldLabel label="Status" />
            <Row wrap gap={spacing.sm}>
              {DEMAND_STATUSES.map((s) => (
                <Chip
                  key={s}
                  label={statusLabel(s)}
                  color={statusColor(s)}
                  selected={row.status === s}
                  onPress={() => onChange({ status: s })}
                />
              ))}
            </Row>
            {fill("status")}
          </View>
        </>
      ) : null}
    </SheetModal>
  )
}
