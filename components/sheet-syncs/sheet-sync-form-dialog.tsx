"use client"

import { SectionTabs } from "@/components/shared/section-tabs"
import { useState } from "react"
import { FileSpreadsheet, Loader2, PlugZap } from "lucide-react"
import { toast } from "@/lib/toast"
import { Button } from "@/components/ui/button"
import { Dialog, DialogBody, DialogContent, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog"
import { Field, FieldDescription, FieldLabel } from "@/components/ui/field"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { MultiSelect } from "@/components/ui/multi-select"
import { ClientMultiSelect } from "@/components/shared/client-select"
import { branchItems, pruneBranchIds, type BranchOption } from "@/lib/branches"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { Switch } from "@/components/ui/switch"
import { TimePicker } from "@/components/ui/time-picker"
import { createSheetSync, updateSheetSync } from "@/actions/demand-sheet-syncs"
import { testGoogleSheetAccess } from "@/actions/integrations/google-settings"
import { REPORT_PERIOD_LABELS, SHEET_SYNC_PERIODS } from "@/lib/report-period"
import { DEFAULT_REPORT_TIME, REPORT_SCHEDULES } from "@/lib/report-schedule"
import { SCHEDULE_LABELS, type ClientOption, type GoogleAccount, type SelectItemOption, type SheetSyncRow } from "./shared"

interface FormState {
  name: string
  spreadsheetUrl: string
  period: string
  clientIds: string[]
  branchIds: string[]
  analystIds: string[]
  schedule: string
  scheduleTime: string
  /** LAST_DAY = last day of the month. */
  dayOfMonth: string
  syncOnDemandChange: boolean
  isActive: boolean
}

const LAST_DAY = "last"
const DAYS_OF_MONTH = [LAST_DAY, ...Array.from({ length: 31 }, (_, i) => String(i + 1))]
const dayLabel = (d: string) => (d === LAST_DAY ? "Último dia do mês" : `Dia ${d}`)

function emptyForm(): FormState {
  return {
    name: "Apontamento de horas",
    spreadsheetUrl: "",
    period: "currentMonth",
    clientIds: [],
    branchIds: [],
    analystIds: [],
    schedule: "DAILY",
    scheduleTime: DEFAULT_REPORT_TIME,
    dayOfMonth: LAST_DAY,
    syncOnDemandChange: true,
    isActive: true,
  }
}

function toForm(s: SheetSyncRow): FormState {
  return {
    name: s.name,
    spreadsheetUrl: s.spreadsheetUrl,
    period: s.period === "previousMonth" ? "previousMonth" : "currentMonth",
    clientIds: s.clientIds,
    branchIds: s.branchIds,
    analystIds: s.analystIds,
    schedule: s.schedule,
    scheduleTime: s.scheduleTime ?? DEFAULT_REPORT_TIME,
    dayOfMonth: s.dayOfMonth ? String(s.dayOfMonth) : LAST_DAY,
    syncOnDemandChange: s.syncOnDemandChange,
    isActive: s.isActive,
  }
}

interface Props {
  open: boolean
  onOpenChange: (open: boolean) => void
  /** Record being edited; absent when creating. The parent remounts the dialog (`key`) per record. */
  sync?: SheetSyncRow
  clients: ClientOption[]
  branches: BranchOption[]
  analysts: SelectItemOption[]
  google: GoogleAccount | null
  onSaved: () => void
}

export function SheetSyncFormDialog({ open, onOpenChange, sync, clients, branches, analysts, google, onSaved }: Props) {
  const [form, setForm] = useState<FormState>(() => (sync ? toForm(sync) : emptyForm()))
  const [saving, setSaving] = useState(false)
  const [testing, setTesting] = useState(false)

  const patch = (p: Partial<FormState>) => setForm((f) => ({ ...f, ...p }))
  const branchOptions = branchItems(branches, clients, form.clientIds)
  const analystItems = analysts.map((a) => ({ value: a.id, label: a.name }))

  async function handleTest() {
    setTesting(true)
    const result = await testGoogleSheetAccess(form.spreadsheetUrl)
    setTesting(false)
    if (result.success) toast.success(result.message)
    else toast.error(result.error)
  }

  async function handleSave() {
    setSaving(true)
    const payload = {
      ...form,
      scheduleTime: form.schedule === "NONE" ? null : form.scheduleTime,
      dayOfMonth: form.dayOfMonth === LAST_DAY ? null : Number(form.dayOfMonth),
    }
    const result = sync ? await updateSheetSync(sync.id, payload) : await createSheetSync(payload)
    setSaving(false)
    if (!result.success) {
      toast.error(result.error || "Erro ao salvar a planilha")
      return
    }
    toast.success(sync ? "Planilha atualizada" : "Planilha cadastrada")
    onOpenChange(false)
    onSaved()
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <FileSpreadsheet className="h-4 w-4" /> {sync ? "Editar planilha" : "Nova planilha"}
          </DialogTitle>
        </DialogHeader>
        <DialogBody className="space-y-4">
          <SectionTabs
            sections={[
              {
                value: "sheet",
                label: "Planilha",
                content: (
                  <div className="space-y-4 pt-1">
                      <Field>
                        <FieldLabel htmlFor="ss-name">Nome</FieldLabel>
                        <Input id="ss-name" value={form.name} maxLength={120} onChange={(e) => patch({ name: e.target.value })} />
                      </Field>
                      <Field>
                        <FieldLabel htmlFor="ss-url">Link da planilha</FieldLabel>
                        <div className="flex gap-2">
                          <Input
                            id="ss-url"
                            value={form.spreadsheetUrl}
                            onChange={(e) => patch({ spreadsheetUrl: e.target.value })}
                            placeholder="https://docs.google.com/spreadsheets/d/..."
                          />
                          <Button type="button" variant="outline" onClick={handleTest} disabled={testing || !form.spreadsheetUrl || !google}>
                            {testing ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <PlugZap className="mr-2 h-4 w-4" />}
                            Testar acesso
                          </Button>
                        </div>
                        <FieldDescription>
                          {google ? (
                            <>
                              Compartilhe a planilha com <strong>{google.serviceAccountEmail}</strong> como Editor.{" "}
                            </>
                          ) : null}
                          Preenche as demandas na aba do mês (ex.: <strong>Outubro26</strong>) no layout dela; quando a aba do mês não existe,
                          cria copiando a do mês anterior. Nenhuma outra aba é alterada.
                        </FieldDescription>
                      </Field>
                      <div className="flex items-center gap-2">
                        <Switch id="ss-active" checked={form.isActive} onCheckedChange={(isActive) => patch({ isActive })} />
                        <Label htmlFor="ss-active">Ativa</Label>
                      </div>
                  </div>
                ),
              },
              {
                value: "content",
                label: "Dados enviados",
                content: (
                  <div className="space-y-4 pt-1">
                      <div className="grid gap-4 md:grid-cols-2">
                        <Field>
                          <FieldLabel>Clientes</FieldLabel>
                          <ClientMultiSelect
                            clients={clients}
                            value={form.clientIds}
                            onValueChange={(clientIds) => patch({ clientIds, branchIds: pruneBranchIds(form.branchIds, branches, clientIds) })}
                            placeholder="Todos os clientes com demandas no período"
                          />
                          <FieldDescription>
                            Demandas destes clientes na aba do mês.
                          </FieldDescription>
                        </Field>
                        <Field>
                          <FieldLabel>Período de referência</FieldLabel>
                          <Select
                            items={SHEET_SYNC_PERIODS.map((k) => ({ value: k, label: REPORT_PERIOD_LABELS[k] }))}
                            value={form.period}
                            onValueChange={(v) => v && patch({ period: v })}
                          >
                            <SelectTrigger className="w-full">
                              <SelectValue />
                            </SelectTrigger>
                            <SelectContent>
                              {SHEET_SYNC_PERIODS.map((k) => (
                                <SelectItem key={k} value={k}>
                                  {REPORT_PERIOD_LABELS[k]}
                                </SelectItem>
                              ))}
                            </SelectContent>
                          </Select>
                          <FieldDescription>Define a aba preenchida (mês atual = aba do mês da atualização).</FieldDescription>
                        </Field>
                      </div>
                      {branchOptions.length > 0 && (
                        <Field>
                          <FieldLabel>Filiais</FieldLabel>
                          <MultiSelect
                            items={branchOptions}
                            value={form.branchIds}
                            onValueChange={(branchIds) => patch({ branchIds })}
                            placeholder="Todas as filiais"
                            searchPlaceholder="Buscar filial..."
                          />
                          <FieldDescription>Vazio = todas. Com filiais escolhidas, só entram as demandas delas.</FieldDescription>
                        </Field>
                      )}
                      <Field>
                        <FieldLabel>Analistas</FieldLabel>
                        <MultiSelect
                          items={analystItems}
                          value={form.analystIds}
                          onValueChange={(analystIds) => patch({ analystIds })}
                          placeholder="Todos os analistas"
                          searchPlaceholder="Buscar analista..."
                        />
                        <FieldDescription>Para um apontamento por analista, selecione só o analista responsável pela planilha.</FieldDescription>
                      </Field>
                  </div>
                ),
              },
              {
                value: "schedule",
                label: "Atualização",
                content: (
                  <div className="space-y-4 pt-1">
                      <div className="grid gap-4 md:grid-cols-3">
                        <Field>
                          <FieldLabel>Frequência</FieldLabel>
                          <Select
                            items={REPORT_SCHEDULES.map((s) => ({ value: s, label: SCHEDULE_LABELS[s] }))}
                            value={form.schedule}
                            onValueChange={(v) => v && patch({ schedule: v })}
                          >
                            <SelectTrigger className="w-full">
                              <SelectValue />
                            </SelectTrigger>
                            <SelectContent>
                              {REPORT_SCHEDULES.map((s) => (
                                <SelectItem key={s} value={s}>
                                  {SCHEDULE_LABELS[s]}
                                </SelectItem>
                              ))}
                            </SelectContent>
                          </Select>
                        </Field>
                        {form.schedule === "MONTHLY" && (
                          <Field>
                            <FieldLabel>Dia do mês</FieldLabel>
                            <Select
                              items={DAYS_OF_MONTH.map((d) => ({ value: d, label: dayLabel(d) }))}
                              value={form.dayOfMonth}
                              onValueChange={(v) => v && patch({ dayOfMonth: v })}
                            >
                              <SelectTrigger className="w-full">
                                <SelectValue />
                              </SelectTrigger>
                              <SelectContent>
                                {DAYS_OF_MONTH.map((d) => (
                                  <SelectItem key={d} value={d}>
                                    {dayLabel(d)}
                                  </SelectItem>
                                ))}
                              </SelectContent>
                            </Select>
                          </Field>
                        )}
                        {form.schedule !== "NONE" && (
                          <Field>
                            <FieldLabel htmlFor="ss-time">Horário</FieldLabel>
                            <TimePicker id="ss-time" value={form.scheduleTime} onValueChange={(scheduleTime) => patch({ scheduleTime })} />
                          </Field>
                        )}
                      </div>
                      <div className="flex items-start gap-2">
                        <Switch
                          id="ss-on-change"
                          checked={form.syncOnDemandChange}
                          onCheckedChange={(syncOnDemandChange) => patch({ syncOnDemandChange })}
                        />
                        <div>
                          <Label htmlFor="ss-on-change">Atualizar ao lançar ou alterar demanda</Label>
                          <p className="text-xs text-muted-foreground">
                            Cerca de 2 minutos após a última alteração — várias alterações seguidas geram uma única atualização.
                          </p>
                        </div>
                      </div>
                  </div>
                ),
              },
            ]}
          />
        </DialogBody>
        <DialogFooter>
          <Button variant="ghost" onClick={() => onOpenChange(false)}>
            Cancelar
          </Button>
          <Button onClick={handleSave} disabled={saving}>
            {saving && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
            Salvar
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
