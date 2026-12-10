"use client"

import { useMemo, useState } from "react"
import Link from "next/link"
import type { ColumnDef } from "@tanstack/react-table"
import { Controller, useForm, useWatch } from "react-hook-form"
import { zodResolver } from "@hookform/resolvers/zod"
import { Eye, Loader2, Plus, RotateCcw, ShieldAlert } from "lucide-react"
import { DataTable } from "@/components/shared/data-table"
import { DataTableFilterPanel } from "@/components/shared/data-table-filter-panel"
import { ConfirmDialog } from "@/components/shared/confirm-dialog"
import { EntityActionsCell } from "@/components/shared/entity-actions-cell"
import { createSelectColumn } from "@/components/shared/select-column"
import { TruncatedText } from "@/components/shared/truncated-text"
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Checkbox } from "@/components/ui/checkbox"
import { Dialog, DialogBody, DialogContent, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog"
import { DropdownMenuItem } from "@/components/ui/dropdown-menu"
import { Field, FieldDescription, FieldError, FieldLabel } from "@/components/ui/field"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { Skeleton } from "@/components/ui/skeleton"
import { Textarea } from "@/components/ui/textarea"
import {
  bulkDeleteAiInstructions,
  deleteAiInstruction,
  previewAiPrompt,
  restoreAiInstruction,
  restoreAiInstructionDefault,
  saveAiInstruction,
  setAiInstructionStatus,
} from "@/actions/admin/ai-instructions"
import { useCrudTable } from "@/hooks/use-crud-table"
import {
  AI_INSTRUCTION_USAGES,
  AI_INSTRUCTION_USAGE_LABELS,
  AI_INSTRUCTION_USAGE_WHERE,
  AI_PLACEHOLDER_HELP,
  getInstructionBlock,
  type AiInstructionUsageId,
} from "@/lib/ai/instruction-registry"
import { canDeactivate } from "@/lib/ai/instructions"
import { toast } from "@/lib/toast"
import { aiInstructionSchema, type AiInstructionInput } from "@/schemas/ai-instruction.schema"
import type { AiInstruction } from "@/generated/prisma/client"
import type { PaginationMeta } from "@/types/common"

const SORTABLE_COLUMNS = ["title", "usage", "position", "status", "updatedAt"]
const ALL = { value: "all", label: "Todos" }
const STATUS_ITEMS = [ALL, { value: "true", label: "Ativo" }, { value: "false", label: "Inativo" }]
const USAGE_OPTIONS = AI_INSTRUCTION_USAGES.map((value) => ({ value, label: AI_INSTRUCTION_USAGE_LABELS[value] }))
const USAGE_ITEMS = [ALL, ...USAGE_OPTIONS]
/** The features that have a prompt of their own to preview (general instructions go into them). */
const PREVIEW_ITEMS = USAGE_OPTIONS.filter((o) => o.value !== "GENERAL")
const ORIGIN_ITEMS = [ALL, { value: "system", label: "Padrão do sistema" }, { value: "custom", label: "Personalizada" }]
const MAX_CONTENT = 20_000
const dateTime = new Intl.DateTimeFormat("pt-BR", {
  dateStyle: "short",
  timeStyle: "short",
  timeZone: "America/Sao_Paulo",
})

/** A system block keeps its title, usage and order; the AI tab only edits its text and switch. */
const blockOf = (row?: Pick<AiInstruction, "key"> | null) => (row?.key ? getInstructionBlock(row.key) : undefined)

interface Confirmation {
  title: string
  description: string
  label: string
  variant?: "destructive"
  run: () => void | Promise<void>
}

export function AiInstructionTable({
  data,
  meta,
  counts,
}: {
  data: AiInstruction[]
  meta: PaginationMeta
  /** Active instructions per usage. */
  counts: Record<string, number>
}) {
  const {
    searchParams,
    deleteDialog,
    setDeleteDialog,
    editDialog,
    setEditDialog,
    pushParams,
    handleDelete,
    handleToggleStatus,
    sort,
    onSortChange,
    refresh,
    isPending,
    optimisticRows,
  } = useCrudTable<AiInstruction>({
    deleteAction: deleteAiInstruction,
    restoreAction: restoreAiInstruction,
    setStatusAction: setAiInstructionStatus,
    deleteSuccessMessage: "Instrução excluída com sucesso",
    restoreSuccessMessage: "Instrução restaurada com sucesso",
    defaultSort: { field: "usage", direction: "asc" },
  })
  const [statusFilter, setStatusFilter] = useState(searchParams.get("status") || "")
  const [usageFilter, setUsageFilter] = useState(searchParams.get("usage") || "")
  const [originFilter, setOriginFilter] = useState(searchParams.get("origin") || "")
  const [confirmation, setConfirmation] = useState<Confirmation | null>(null)
  const [preview, setPreview] = useState<{
    open: boolean
    usage: AiInstructionUsageId
    loading: boolean
    text: string
  }>({
    open: false,
    usage: "ASSISTANT",
    loading: false,
    text: "",
  })
  const editing = editDialog.entity
  const block = blockOf(editing)
  const isSystem = !!block

  const form = useForm<AiInstructionInput>({
    resolver: zodResolver(aiInstructionSchema),
    values: editing
      ? {
          title: editing.title,
          usage: editing.usage,
          position: editing.position,
          content: editing.content,
          status: editing.status,
        }
      : { title: "", usage: "ASSISTANT", position: 100, content: "", status: true },
  })
  const { errors, isSubmitting } = form.formState
  const content = useWatch({ control: form.control, name: "content" }) ?? ""

  function close() {
    form.reset()
    setEditDialog({ open: false })
  }

  async function persist(input: AiInstructionInput) {
    const result = await saveAiInstruction(input, editing?.id)
    if (!result.success) {
      toast.error(result.error)
      return
    }
    toast.success(editing ? "Instrução atualizada" : "Instrução criada")
    close()
    refresh()
  }

  function onSubmit(input: AiInstructionInput) {
    // Protections (prompt injection, privacy) are editable, but not by accident.
    if (block?.kind === "guardrail" && (input.content !== editing?.content || !input.status)) {
      setConfirmation({
        title: "Alterar uma proteção do assistente",
        description:
          "Este texto protege o assistente contra instruções vindas de documentos e dados externos. Um texto mais fraco pode fazer o assistente obedecer conteúdo de terceiros. Confirmar a alteração?",
        label: "Alterar proteção",
        run: () => persist(input),
      })
      return
    }
    return persist(input)
  }

  function toggleStatus(row: AiInstruction) {
    if (blockOf(row)?.kind === "guardrail" && row.status) {
      setConfirmation({
        title: "Desativar uma proteção do assistente",
        description: `"${row.title}" protege o assistente contra instruções vindas de documentos e dados externos. Sem ela, o assistente pode obedecer conteúdo de terceiros. Desativar mesmo assim?`,
        label: "Desativar",
        variant: "destructive",
        run: () => handleToggleStatus(row.id, row.status),
      })
      return
    }
    handleToggleStatus(row.id, row.status)
  }

  function restoreDefault(row: AiInstruction) {
    setConfirmation({
      title: "Restaurar o texto padrão",
      description: `O texto atual de "${row.title}" será substituído pelo padrão do sistema e a instrução volta a ficar ativa.`,
      label: "Restaurar padrão",
      run: async () => {
        const result = await restoreAiInstructionDefault(row.id)
        if (!result.success) toast.error(result.error)
        else {
          toast.success("Texto padrão restaurado")
          refresh()
        }
      },
    })
  }

  async function loadPreview(usage: AiInstructionUsageId) {
    setPreview({ open: true, usage, loading: true, text: "" })
    const result = await previewAiPrompt(usage)
    if (!result.success) {
      toast.error(result.error)
      setPreview((p) => ({ ...p, loading: false, text: "" }))
      return
    }
    setPreview({ open: true, usage, loading: false, text: result.prompt })
  }

  const columns: ColumnDef<AiInstruction>[] = useMemo(
    () => [
      createSelectColumn<AiInstruction>(),
      {
        accessorKey: "status",
        header: "Status",
        cell: ({ row }) => (
          <Badge variant={row.original.status ? "success" : "destructive"}>
            {row.original.status ? "Ativo" : "Inativo"}
          </Badge>
        ),
      },
      {
        accessorKey: "title",
        header: "Título",
        cell: ({ row }) => (
          <span className="flex items-center gap-2">
            <TruncatedText text={row.original.title} />
            {blockOf(row.original)?.kind === "guardrail" && (
              <Badge variant="outline" className="shrink-0">
                <ShieldAlert className="mr-1 h-3 w-3" /> Proteção
              </Badge>
            )}
          </span>
        ),
      },
      { accessorKey: "usage", header: "Uso", cell: ({ row }) => AI_INSTRUCTION_USAGE_LABELS[row.original.usage] },
      {
        id: "where",
        header: "Onde é usado",
        cell: ({ row }) => (
          <span className="text-xs text-muted-foreground">{AI_INSTRUCTION_USAGE_WHERE[row.original.usage].where}</span>
        ),
      },
      {
        id: "origin",
        header: "Origem",
        cell: ({ row }) => {
          const b = blockOf(row.original)
          if (!b) return <Badge variant="secondary">Personalizada</Badge>
          return (
            <Badge variant="outline">
              {row.original.content === b.content ? "Padrão do sistema" : "Padrão editado"}
            </Badge>
          )
        },
      },
      { accessorKey: "position", header: "Ordem" },
      {
        accessorKey: "updatedAt",
        header: "Atualizado em",
        cell: ({ row }) => dateTime.format(new Date(row.original.updatedAt)),
      },
      {
        id: "actions",
        cell: ({ row }) => {
          const b = blockOf(row.original)
          return (
            <EntityActionsCell
              onEdit={() => setEditDialog({ open: true, entity: row.original })}
              onDelete={b ? undefined : () => setDeleteDialog({ open: true, id: row.original.id })}
              onToggleStatus={b && !canDeactivate(b) ? undefined : () => toggleStatus(row.original)}
              isActive={row.original.status}
              extraItems={
                b ? (
                  <DropdownMenuItem onClick={() => restoreDefault(row.original)}>
                    <RotateCcw className="mr-2 h-4 w-4" /> Restaurar padrão
                  </DropdownMenuItem>
                ) : undefined
              }
            />
          )
        },
      },
    ],
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [setEditDialog, setDeleteDialog, handleToggleStatus]
  )

  const filterField = (
    label: string,
    items: { value: string; label: string }[],
    value: string,
    onChange: (v: string) => void
  ) => (
    <Field>
      <FieldLabel>{label}</FieldLabel>
      <Select items={items} value={value || "all"} onValueChange={(v) => onChange(v === "all" || !v ? "" : v)}>
        <SelectTrigger className="w-full">
          <SelectValue placeholder="Todos" />
        </SelectTrigger>
        <SelectContent>
          {items.map((item) => (
            <SelectItem key={item.value} value={item.value}>
              {item.label}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
    </Field>
  )

  const filterPanel = (
    <DataTableFilterPanel
      onApply={() =>
        pushParams({
          usage: usageFilter || undefined,
          origin: originFilter || undefined,
          status: statusFilter || undefined,
          page: 1,
        })
      }
      onClear={() => {
        setUsageFilter("")
        setOriginFilter("")
        setStatusFilter("")
        pushParams({ usage: undefined, origin: undefined, status: undefined, page: 1 })
      }}
    >
      {filterField("Uso", USAGE_ITEMS, usageFilter, setUsageFilter)}
      {filterField("Origem", ORIGIN_ITEMS, originFilter, setOriginFilter)}
      {filterField("Status", STATUS_ITEMS, statusFilter, setStatusFilter)}
    </DataTableFilterPanel>
  )

  function filterByUsage(usage: string) {
    const next = searchParams.get("usage") === usage ? "" : usage
    setUsageFilter(next)
    pushParams({ usage: next || undefined, page: 1 })
  }

  return (
    <>
      <ul className="mb-4 grid gap-2 sm:grid-cols-2 xl:grid-cols-5" aria-label="Onde cada instrução é usada">
        {AI_INSTRUCTION_USAGES.map((usage) => {
          const info = AI_INSTRUCTION_USAGE_WHERE[usage]
          const selected = searchParams.get("usage") === usage
          return (
            <li key={usage} className={`surface flex flex-col gap-1 p-3 text-sm ${selected ? "ring-2 ring-primary" : ""}`}>
              <button
                type="button"
                aria-pressed={selected}
                onClick={() => filterByUsage(usage)}
                className="flex flex-1 cursor-pointer flex-col gap-1 text-left"
              >
                <span className="flex items-start justify-between gap-2">
                  <span className="font-medium">{AI_INSTRUCTION_USAGE_LABELS[usage]}</span>
                  <Badge variant="secondary" className="shrink-0">
                    {counts[usage] ?? 0} {counts[usage] === 1 ? "ativa" : "ativas"}
                  </Badge>
                </span>
                <span className="text-xs text-muted-foreground">{info.what}</span>
              </button>
              {info.href ? (
                <Link href={info.href} className="text-xs underline">
                  {info.where}
                </Link>
              ) : (
                <span className="text-xs text-muted-foreground">{info.where}</span>
              )}
            </li>
          )
        })}
      </ul>

      <DataTable
        refreshing={isPending}
        columns={columns}
        data={optimisticRows(data)}
        page={meta.page}
        pageSize={meta.pageSize}
        total={meta.total}
        pageCount={meta.totalPages}
        onPageChange={(p) => pushParams({ page: p })}
        onPageSizeChange={(ps) => pushParams({ pageSize: ps, page: 1 })}
        searchPlaceholder="Buscar por título ou texto..."
        onSearch={(v) => pushParams({ search: v || undefined, page: 1 })}
        toolbarActions={
          <>
            <Button variant="outline" onClick={() => loadPreview(preview.usage)}>
              <Eye className="mr-2 h-4 w-4" /> Ver prompt final
            </Button>
            <Button onClick={() => setEditDialog({ open: true })}>
              <Plus className="mr-2 h-4 w-4" /> Nova instrução
            </Button>
          </>
        }
        filterPanel={filterPanel}
        sort={sort}
        onSortChange={onSortChange}
        sortableColumns={SORTABLE_COLUMNS}
        bulkDelete={{
          getId: (row) => row.id,
          getRowLabel: (row) => row.title,
          action: bulkDeleteAiInstructions,
          onSuccess: () => refresh(),
        }}
      />

      <Dialog open={editDialog.open} onOpenChange={(open) => !open && !isSubmitting && close()}>
        <DialogContent size="lg">
          <DialogHeader>
            <DialogTitle>
              {editing ? (isSystem ? "Editar instrução do sistema" : "Editar instrução") : "Nova instrução"}
            </DialogTitle>
          </DialogHeader>
          <form onSubmit={form.handleSubmit(onSubmit)} className="flex min-h-0 flex-1 flex-col overflow-hidden">
            <DialogBody>
              {block && (
                <Alert variant={block.kind === "guardrail" ? "warning" : "default"}>
                  <AlertTitle>
                    {block.kind === "guardrail" ? "Proteção do assistente" : "Instrução do sistema"}
                  </AlertTitle>
                  <AlertDescription>
                    {block.description}
                    {block.kind === "guardrail" &&
                      " Enfraquecer este texto pode fazer o assistente seguir instruções vindas de documentos externos."}
                    {!canDeactivate(block) &&
                      " Este bloco não pode ser desativado; para desfazer uma edição, use Restaurar padrão."}
                  </AlertDescription>
                </Alert>
              )}
              <div className="flex items-center gap-2">
                <Controller
                  control={form.control}
                  name="status"
                  render={({ field }) => (
                    <Checkbox
                      id="status"
                      disabled={!!block && !canDeactivate(block)}
                      checked={field.value}
                      onCheckedChange={(v) => field.onChange(!!v)}
                    />
                  )}
                />
                <Label htmlFor="status">Instrução ativa (enviada ao assistente)</Label>
              </div>
              <div className="grid gap-4 md:grid-cols-3">
                <Field className="md:col-span-2">
                  <FieldLabel htmlFor="title">Título</FieldLabel>
                  <Input id="title" {...form.register("title")} readOnly={isSystem} aria-invalid={!!errors.title} />
                  <FieldError errors={[errors.title]} />
                </Field>
                <Field>
                  <FieldLabel htmlFor="position">Ordem</FieldLabel>
                  <Input
                    id="position"
                    type="number"
                    min={0}
                    max={9999}
                    {...form.register("position", { valueAsNumber: true })}
                    readOnly={isSystem}
                    aria-invalid={!!errors.position}
                  />
                  <FieldError errors={[errors.position]} />
                </Field>
              </div>
              <Field>
                <FieldLabel>Onde vale</FieldLabel>
                <Controller
                  control={form.control}
                  name="usage"
                  render={({ field }) => (
                    <Select
                      items={USAGE_OPTIONS}
                      value={field.value}
                      disabled={isSystem}
                      onValueChange={(v) => v && field.onChange(v)}
                    >
                      <SelectTrigger className="w-full">
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        {USAGE_OPTIONS.map((item) => (
                          <SelectItem key={item.value} value={item.value}>
                            {item.label}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  )}
                />
                <FieldDescription>
                  Geral vale para todos os recursos, menos a busca na web, que só recebe instruções marcadas para ela.
                </FieldDescription>
                <FieldError errors={[errors.usage]} />
              </Field>
              <Field>
                <FieldLabel htmlFor="content">Texto da instrução</FieldLabel>
                <Textarea
                  id="content"
                  rows={14}
                  className="font-mono text-sm"
                  {...form.register("content")}
                  aria-invalid={!!errors.content}
                />
                <FieldDescription>
                  {content.length.toLocaleString("pt-BR")} / {MAX_CONTENT.toLocaleString("pt-BR")} caracteres. Quanto
                  mais longo, maior o custo de cada resposta da IA.
                  {block?.placeholders?.length
                    ? ` Variáveis: ${block.placeholders.map((p) => `{{${p}}} (${AI_PLACEHOLDER_HELP[p] ?? p})`).join("; ")}`
                    : ""}
                </FieldDescription>
                <FieldError errors={[errors.content]} />
              </Field>
              {block && (
                <details className="rounded-md border p-3 text-sm">
                  <summary className="cursor-pointer font-medium">Ver o texto padrão do sistema</summary>
                  <pre className="mt-2 max-h-64 overflow-auto whitespace-pre-wrap font-mono text-xs text-muted-foreground">
                    {block.content}
                  </pre>
                </details>
              )}
            </DialogBody>
            <DialogFooter>
              <Button type="button" variant="outline" onClick={close} disabled={isSubmitting}>
                Cancelar
              </Button>
              <Button type="submit" disabled={isSubmitting}>
                {isSubmitting && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
                Salvar
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      <Dialog open={preview.open} onOpenChange={(open) => !open && setPreview((p) => ({ ...p, open: false }))}>
        <DialogContent size="lg">
          <DialogHeader>
            <DialogTitle>Prompt final</DialogTitle>
          </DialogHeader>
          <DialogBody>
            <Field>
              <FieldLabel>Recurso</FieldLabel>
              <Select
                items={PREVIEW_ITEMS}
                value={preview.usage}
                onValueChange={(v) => v && loadPreview(v as AiInstructionUsageId)}
              >
                <SelectTrigger className="w-full">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {PREVIEW_ITEMS.map((item) => (
                    <SelectItem key={item.value} value={item.value}>
                      {item.label}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
              <FieldDescription>
                O texto fixo que a IA recebe com as instruções ativas hoje. Entre colchetes ficam os dados que o sistema
                acrescenta a cada pedido.
              </FieldDescription>
            </Field>
            {preview.loading ? (
              <div className="space-y-2">
                <Skeleton className="h-4 w-full" />
                <Skeleton className="h-4 w-5/6" />
                <Skeleton className="h-4 w-4/6" />
                <Skeleton className="h-4 w-full" />
              </div>
            ) : (
              <pre className="max-h-[50vh] overflow-auto whitespace-pre-wrap rounded-md border p-3 font-mono text-xs">
                {preview.text}
              </pre>
            )}
          </DialogBody>
        </DialogContent>
      </Dialog>

      <ConfirmDialog
        open={deleteDialog.open}
        onOpenChange={(open) => setDeleteDialog({ open, id: deleteDialog.id })}
        title="Excluir instrução"
        description="Tem certeza que deseja excluir esta instrução? O assistente deixa de recebê-la."
        confirmLabel="Excluir"
        variant="destructive"
        onConfirm={() => deleteDialog.id && handleDelete(deleteDialog.id)}
      />

      <ConfirmDialog
        open={!!confirmation}
        onOpenChange={(open) => !open && setConfirmation(null)}
        title={confirmation?.title ?? ""}
        description={confirmation?.description ?? ""}
        confirmLabel={confirmation?.label}
        variant={confirmation?.variant}
        onConfirm={async () => {
          const pending = confirmation
          setConfirmation(null)
          await pending?.run()
        }}
      />
    </>
  )
}
