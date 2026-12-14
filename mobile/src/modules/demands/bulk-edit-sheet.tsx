/**
 * "Editar selecionados" of the web demands table (DemandBulkEditDialog): each field is switched on
 * with "Alterar …", lists are added to / replaced / removed from, and a new client replaces the
 * demands' setores and solicitantes. bulkUpdateDemands applies it demand by demand and reports the
 * ones it could not change.
 */
import { useState, type ReactNode } from "react"
import { View } from "react-native"

import { errorMessage } from "@/api/client"
import { useProjectTasks } from "@/api/hooks"
import { useRpcMutation } from "@/api/rpc"
import type { Demand, DemandOptions } from "@/api/types"
import { DateField, TimeField } from "@/components/datetime"
import { PickerField, type PickerOption } from "@/components/picker"
import { SheetModal } from "@/components/sheet-modal"
import { useToast } from "@/components/toast"
import { Button, Card, Chip, Muted, Row, SegmentedControl, SwitchRow, TextField } from "@/components/ui"
import { branchesOfClient, departmentsForClient, requestersForDepartments } from "@/lib/cascade"
import { DEMAND_STATUSES, PRIORITIES, priorityColor, priorityLabel, statusColor, statusLabel } from "@/lib/labels"
import { spacing } from "@/theme/theme"

type Mode = "add" | "replace" | "remove"
type ListKey = "analystIds" | "requesterIds" | "departmentIds" | "demandTypeIds" | "tagIds"
type FieldKey =
  | "name"
  | "description"
  | "notes"
  | "date"
  | "startTime"
  | "endTime"
  | "priority"
  | "status"
  | "clientId"
  | "branchId"
  | "project"
  | ListKey

const MODE_LABELS: Record<Mode, string> = { add: "Adicionar", replace: "Substituir", remove: "Remover" }

type Result = { success: true; updatedCount: number; failed?: { id: string; name: string; reason: string }[] }

export function BulkEditDemandsSheet({
  visible,
  rows,
  form,
  onClose,
  onSaved,
}: {
  visible: boolean
  rows: Demand[]
  form: NonNullable<DemandOptions["form"]>
  onClose: () => void
  /** `allUpdated` false keeps the failed demands selected. */
  onSaved: (allUpdated: boolean, failedIds: string[]) => void
}) {
  return (
    <SheetModal visible={visible} title={`Editar ${rows.length} demanda(s)`} onClose={onClose}>
      {visible ? <Body rows={rows} form={form} onClose={onClose} onSaved={onSaved} /> : null}
    </SheetModal>
  )
}

function Body({
  rows,
  form,
  onClose,
  onSaved,
}: {
  rows: Demand[]
  form: NonNullable<DemandOptions["form"]>
  onClose: () => void
  onSaved: (allUpdated: boolean, failedIds: string[]) => void
}) {
  const toast = useToast()
  const [enabled, setEnabled] = useState<Partial<Record<FieldKey, boolean>>>({})
  const [values, setValues] = useState({
    name: "",
    description: "",
    notes: "",
    date: "",
    startTime: "",
    endTime: "",
    priority: "MEDIUM",
    status: "PENDING",
    clientId: "",
    branchId: "",
    projectId: "",
    projectTaskId: "",
  })
  const [lists, setLists] = useState<Record<ListKey, { mode: Mode; ids: string[] }>>({
    analystIds: { mode: "add", ids: [] },
    requesterIds: { mode: "replace", ids: [] },
    departmentIds: { mode: "replace", ids: [] },
    demandTypeIds: { mode: "add", ids: [] },
    tagIds: { mode: "add", ids: [] },
  })
  const save = useRpcMutation<Result, [string[], Record<string, unknown>]>("demands.bulkUpdate", {
    invalidate: ["demands", "demand", "dashboard", "projects", "contracts"],
  })

  // Requesters/departments/projects belong to a client: the new one, or the one every demand shares.
  const rowClientIds = [...new Set(rows.map((r) => r.client.id))]
  const commonClientId = rowClientIds.length === 1 ? rowClientIds[0] : ""
  const targetClientId = enabled.clientId ? values.clientId : commonClientId
  const peopleLocked = !!enabled.clientId
  const noClientReason = targetClientId
    ? undefined
    : "As demandas selecionadas são de clientes diferentes. Altere o cliente para editar este campo."

  const branchOptions = branchesOfClient(form.branches, targetClientId)
  // The filial the demands will have: the new one, or the one every selected demand shares.
  const rowBranchIds = [...new Set(rows.map((r) => r.branch?.id ?? ""))]
  const targetBranchId = enabled.branchId
    ? values.branchId
    : !peopleLocked && rowBranchIds.length === 1
      ? rowBranchIds[0]
      : ""
  // A new client that has filiais needs one of them.
  const branchForced = !!enabled.clientId && branchOptions.some((b) => b.active)
  const departmentOptions = departmentsForClient(form.departments, targetClientId, [], targetBranchId)
  const cascadeDepartmentIds =
    enabled.departmentIds && lists.departmentIds.mode === "replace"
      ? lists.departmentIds.ids
      : [
          ...new Set([
            ...rows.flatMap((r) => r.departments.map((d) => d.id)),
            ...(enabled.departmentIds ? lists.departmentIds.ids : []),
          ]),
        ]
  const requesterOptions = requestersForDepartments(
    form.requesters,
    form.departments,
    targetClientId,
    cascadeDepartmentIds,
    [],
    targetBranchId
  )
  const projectOptions: PickerOption[] = form.projects
    .filter((p) => p.clientId === targetClientId)
    .map((p) => ({ id: p.id, name: `${p.code} — ${p.name}`, color: p.color }))
  const tasks = useProjectTasks(enabled.project ? values.projectId : "")
  const taskOptions: PickerOption[] = (tasks.data?.data ?? []).map((t) => ({
    id: t.id,
    name: `#${t.number} ${t.title}`,
  }))

  const toggle = (key: FieldKey, on: boolean) => {
    setEnabled((prev) => {
      const next = { ...prev, [key]: on }
      if (key === "clientId") {
        next.requesterIds = on
        next.departmentIds = on
        next.branchId = false
      }
      return next
    })
    if (key === "clientId" && on) {
      setLists((prev) => ({
        ...prev,
        requesterIds: { mode: "replace", ids: [] },
        departmentIds: { mode: "replace", ids: [] },
      }))
    }
  }
  const setValue = <K extends keyof typeof values>(key: K, value: (typeof values)[K]) =>
    setValues((prev) => ({ ...prev, [key]: value }))
  const setList = (key: ListKey, change: Partial<{ mode: Mode; ids: string[] }>) =>
    setLists((prev) => ({ ...prev, [key]: { ...prev[key], ...change } }))
  const selectClient = (clientId: string) => {
    setValues((prev) => ({ ...prev, clientId, branchId: "", projectId: "", projectTaskId: "" }))
    setLists((prev) => ({
      ...prev,
      requesterIds: { mode: "replace", ids: [] },
      departmentIds: { mode: "replace", ids: [] },
    }))
  }

  const buildInput = () => {
    const input: Record<string, unknown> = {}
    for (const key of [
      "name",
      "description",
      "notes",
      "date",
      "startTime",
      "endTime",
      "priority",
      "status",
      "clientId",
    ] as const) {
      if (enabled[key]) input[key] = values[key]
    }
    if (enabled.project) {
      input.projectId = values.projectId
      input.projectTaskId = values.projectTaskId
    }
    // A new client brings its own filial (required by the server when it has any).
    if (enabled.branchId || branchForced) input.branchId = values.branchId
    for (const key of Object.keys(lists) as ListKey[]) {
      if (enabled[key]) input[key] = lists[key]
    }
    return input
  }
  const anyEnabled = Object.values(enabled).some(Boolean)
  const missingBranch = branchForced && !values.branchId

  const apply = () => {
    save.mutate([rows.map((r) => r.id), buildInput()], {
      onSuccess: (result) => {
        const failed = result.failed ?? []
        if (result.updatedCount) toast(`${result.updatedCount} demanda(s) atualizada(s)`)
        if (failed.length) {
          const details = failed
            .slice(0, 3)
            .map((f) => `${f.name}: ${f.reason}`)
            .join("\n")
          toast(
            `${failed.length} demanda(s) não foram atualizadas\n${details}${failed.length > 3 ? `\ne mais ${failed.length - 3}…` : ""}`,
            "error"
          )
        }
        onSaved(
          failed.length === 0,
          failed.map((f) => f.id)
        )
        if (failed.length === 0) onClose()
      },
      onError: (error) => toast(errorMessage(error) || "Erro ao editar demandas", "error"),
    })
  }

  const listField = (
    key: ListKey,
    label: string,
    options: PickerOption[],
    opts: { disabledReason?: string; modes?: Mode[] } = {}
  ) => {
    const modes = opts.modes ?? (["add", "replace", "remove"] as Mode[])
    const locked = peopleLocked && (key === "requesterIds" || key === "departmentIds")
    return (
      <BulkField
        label={label}
        checked={!!enabled[key]}
        onChange={(on) => toggle(key, on)}
        locked={locked}
        disabledReason={opts.disabledReason}
      >
        {modes.length > 1 ? (
          <SegmentedControl
            value={lists[key].mode}
            onChange={(mode) => setList(key, { mode })}
            options={modes.map((m) => ({ value: m, label: MODE_LABELS[m] }))}
          />
        ) : (
          <Muted>{MODE_LABELS[modes[0]]}</Muted>
        )}
        <PickerField
          label={label}
          multiple
          options={options}
          value={lists[key].ids}
          onChange={(ids) => setList(key, { ids })}
          placeholder={
            lists[key].mode === "replace" && key === "tagIds"
              ? "Nenhuma (limpa as tags)"
              : `Selecione ${label.toLowerCase()}`
          }
        />
      </BulkField>
    )
  }

  const named = (items: { id: string; name: string; color: string }[]): PickerOption[] =>
    items.map((i) => ({ id: i.id, name: i.name, color: i.color }))

  return (
    <>
      <Muted>Marque os campos que deseja alterar. Os demais ficam como estão em cada demanda.</Muted>
      <BulkField label="Nome" checked={!!enabled.name} onChange={(on) => toggle("name", on)}>
        <TextField value={values.name} onChangeText={(v) => setValue("name", v)} placeholder="Novo nome" />
      </BulkField>
      <BulkField label="Descrição" checked={!!enabled.description} onChange={(on) => toggle("description", on)}>
        <TextField
          value={values.description}
          onChangeText={(v) => setValue("description", v)}
          placeholder="Nova descrição"
          multiline
        />
      </BulkField>
      <BulkField label="Cliente" checked={!!enabled.clientId} onChange={(on) => toggle("clientId", on)}>
        <PickerField
          label="Cliente"
          options={named(form.clients.filter((c) => c.active))}
          value={values.clientId ? [values.clientId] : []}
          onChange={(ids) => selectClient(ids[0] ?? "")}
          hint="Ao trocar o cliente, setores e solicitantes são substituídos e o projeto de outro cliente é removido."
        />
      </BulkField>
      {branchOptions.length > 0 || !targetClientId ? (
        <BulkField
          label="Filial"
          checked={branchForced || !!enabled.branchId}
          locked={branchForced}
          onChange={(on) => toggle("branchId", on)}
          disabledReason={noClientReason}
        >
          <PickerField
            label="Filial"
            options={named(branchOptions)}
            value={values.branchId ? [values.branchId] : []}
            onChange={(ids) => {
              setValue("branchId", ids[0] ?? "")
              toggle("branchId", true)
            }}
          />
        </BulkField>
      ) : null}
      {listField("departmentIds", "Setores", named(departmentOptions), {
        disabledReason: noClientReason,
        modes: peopleLocked ? ["replace"] : undefined,
      })}
      {listField("requesterIds", "Solicitantes", named(requesterOptions), {
        disabledReason: noClientReason,
        modes: peopleLocked ? ["replace"] : undefined,
      })}
      {listField("analystIds", "Analistas", named(form.analysts))}
      {listField("demandTypeIds", "Tipos", named(form.demandTypes))}
      <BulkField
        label="Projeto"
        checked={!!enabled.project}
        onChange={(on) => toggle("project", on)}
        disabledReason={noClientReason}
      >
        <PickerField
          label="Projeto"
          options={projectOptions}
          value={values.projectId ? [values.projectId] : []}
          onChange={(ids) => setValues((prev) => ({ ...prev, projectId: ids[0] ?? "", projectTaskId: "" }))}
          allowNone
          noneLabel="Sem projeto"
          placeholder="Sem projeto"
        />
        <PickerField
          label="Tarefa"
          options={taskOptions}
          value={values.projectTaskId ? [values.projectTaskId] : []}
          onChange={(ids) => setValue("projectTaskId", ids[0] ?? "")}
          disabled={!values.projectId || tasks.isFetching}
          allowNone
          noneLabel="Sem tarefa"
          placeholder={tasks.isFetching ? "Carregando tarefas..." : "Sem tarefa"}
        />
      </BulkField>
      <BulkField label="Data" checked={!!enabled.date} onChange={(on) => toggle("date", on)}>
        <DateField label="Data" value={values.date} onChange={(v) => setValue("date", v)} />
      </BulkField>
      <BulkField label="Hora de início" checked={!!enabled.startTime} onChange={(on) => toggle("startTime", on)}>
        <TimeField label="Hora de início" value={values.startTime} onChange={(v) => setValue("startTime", v)} />
      </BulkField>
      <BulkField label="Hora de término" checked={!!enabled.endTime} onChange={(on) => toggle("endTime", on)}>
        <TimeField label="Hora de término" value={values.endTime} onChange={(v) => setValue("endTime", v)} />
      </BulkField>
      <BulkField label="Prioridade" checked={!!enabled.priority} onChange={(on) => toggle("priority", on)}>
        <Row wrap gap={spacing.sm}>
          {PRIORITIES.map((p) => (
            <Chip
              key={p}
              label={priorityLabel(p)}
              color={priorityColor(p)}
              selected={values.priority === p}
              onPress={() => setValue("priority", p)}
            />
          ))}
        </Row>
      </BulkField>
      <BulkField label="Status" checked={!!enabled.status} onChange={(on) => toggle("status", on)}>
        <Row wrap gap={spacing.sm}>
          {DEMAND_STATUSES.map((s) => (
            <Chip
              key={s}
              label={statusLabel(s)}
              color={statusColor(s)}
              selected={values.status === s}
              onPress={() => setValue("status", s)}
            />
          ))}
        </Row>
      </BulkField>
      {listField("tagIds", "Tags", named(form.tags))}
      <BulkField label="Observações" checked={!!enabled.notes} onChange={(on) => toggle("notes", on)}>
        <TextField
          value={values.notes}
          onChangeText={(v) => setValue("notes", v)}
          placeholder="Novas observações (vazio limpa)"
          multiline
        />
      </BulkField>
      <View style={{ paddingTop: spacing.md }}>
        <Button
          title="Aplicar"
          icon="checkmark"
          disabled={!anyEnabled || missingBranch || save.isPending}
          loading={save.isPending}
          onPress={apply}
        />
      </View>
    </>
  )
}

/** One bulk-editable field: the switch turns it on, and only then its input shows. */
function BulkField({
  label,
  checked,
  onChange,
  locked,
  disabledReason,
  children,
}: {
  label: string
  checked: boolean
  onChange: (on: boolean) => void
  locked?: boolean
  disabledReason?: string
  children: ReactNode
}) {
  const disabled = !!disabledReason && !locked
  return (
    <Card style={{ gap: spacing.sm }}>
      <SwitchRow
        label={`Alterar ${label.toLowerCase()}`}
        description={disabled ? disabledReason : locked ? "Substituído junto com o cliente" : undefined}
        value={checked}
        onChange={(on) => {
          if (disabled || locked) return
          onChange(on)
        }}
      />
      {!disabled && checked ? children : null}
    </Card>
  )
}
