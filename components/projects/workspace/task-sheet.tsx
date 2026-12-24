"use client"

import { TaskAttachments } from "@/components/projects/workspace/task-attachments"
import { useCallback, useMemo, useRef, useState } from "react"
import Link from "next/link"
import { toast } from "@/lib/toast"
import {
  CalendarCheck,
  CalendarClock,
  CalendarDays,
  CheckSquare,
  CircleDot,
  Clock,
  Diamond,
  Flag,
  GitBranch,
  TriangleAlert,
  Hourglass,
  Layers,
  Link2,
  ListTodo,
  MessageSquare,
  Paperclip,
  Pencil,
  Plus,
  SendHorizontal,
  Tags,
  Trash2,
  UserRound,
} from "lucide-react"
import { Sheet, SheetContent, SheetDescription, SheetTitle } from "@/components/ui/sheet"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Textarea } from "@/components/ui/textarea"
import { Switch } from "@/components/ui/switch"
import { Combobox } from "@/components/ui/combobox"
import { DatePicker } from "@/components/ui/date-picker"
import { MultiSelect } from "@/components/ui/multi-select"
import { Skeleton } from "@/components/ui/skeleton"
import { ConfirmDialog } from "@/components/shared/confirm-dialog"
import { MarkdownEditor, MarkdownView } from "@/components/shared/markdown-editor"
import { ColorBadge } from "@/components/shared/color-badge"
import { autoTaskProgress, hoursExceeded } from "@/lib/project-tasks"
import { WithTooltip } from "@/components/shared/with-tooltip"
import { PendingRegion } from "@/components/shared/pending-region"
import { OptionSelect } from "@/components/projects/option-select"
import { PhaseBadge, PriorityBadge, ProgressCell, StageBadge } from "@/components/projects/project-badges"
import { CustomFieldValueView } from "@/components/projects/custom-fields/custom-field-value"
import { PriorityDot, UserAvatar } from "@/components/projects/workspace/task-card-bits"
import { TaskChecklist } from "@/components/projects/workspace/task-checklist"
import { AddRow, Section, autosize } from "@/components/projects/workspace/task-sheet-parts"
import {
  addTaskComment,
  addTaskDependency,
  deleteProjectTask,
  deleteTaskComment,
  moveProjectTask,
  patchProjectTask,
  quickCreateProjectTask,
  removeTaskDependency,
} from "@/actions/project-tasks"
import { deleteDemand } from "@/actions/demands"
import {
  PRIORITIES,
  PRIORITY_COLORS,
  PRIORITY_LABELS,
  formatHours,
  taskKey,
  type PhaseRef,
  type StageRef,
} from "@/lib/projects"
import { isEmptyCustomFieldValue, type CustomFieldDef } from "@/lib/custom-fields"
import { formatDateOnly, formatRelativeTime } from "@/utils/format"
import { cn } from "@/lib/utils"
import type { TaskDetail, TaskOptions, TeamMember } from "@/components/projects/workspace/types"
import type { ProjectTaskPatch } from "@/schemas/project-task.schema"
import { ActionBar } from "@/components/shared/action-bar"

interface TaskSheetProps {
  open: boolean
  /** A different task is being loaded (URL changed) — dims the content. */
  pending: boolean
  task: TaskDetail | null
  projectId: string
  projectCode: string
  options: TaskOptions
  defs: CustomFieldDef[]
  usersById: Record<string, string>
  currentUserId: string
  stages: StageRef[]
  phases: PhaseRef[]
  /** Assignee choices (project team). */
  team: TeamMember[]
  /** logTime = demands:create, editDemand/deleteDemand = demands:update/delete. */
  can: {
    update: boolean
    delete: boolean
    logTime: boolean
    editDemand: boolean
    deleteDemand: boolean
    moderate: boolean
    updateProject?: boolean
  }
  onClose: () => void
  onOpenTask: (taskId: string) => void
  onEdit: () => void
  /** New demand for this task (no id) or edit an existing one. */
  onLogTime: (demandId?: string) => void
  /** A quiet save started (no argument) or answered with the updated task. */
  onSaved: (task?: TaskDetail) => void
}

type ActionResult = { success: boolean; error?: string; warning?: string; task?: TaskDetail }

/**
 * Borderless control that only shows its frame on hover/focus — the Notion property look. MUI draws
 * the frame on an inner <fieldset> and sets its own heights, hence the descendant selectors.
 */
const ghost =
  "h-8 w-full bg-transparent text-sm hover:bg-muted [&_.MuiInputBase-root]:h-8 [&_.MuiPickersInputBase-root]:h-8 [&_.MuiPickersInputBase-root]:text-sm [&_fieldset]:border-transparent! [&:hover_fieldset]:border-border! [&:focus-within_fieldset]:border-ring!"

/** Panel width: dragged from its left edge. */
const MIN_WIDTH = 480
const DEFAULT_WIDTH = 768 // matches the previous fixed sm:max-w-3xl
const WIDTH_STORAGE_KEY = "task-sheet-width"
const maxWidth = () => Math.max(MIN_WIDTH, Math.floor(window.innerWidth * 0.9))

function storedWidth() {
  try {
    const value = Number(localStorage.getItem(WIDTH_STORAGE_KEY))
    return Number.isFinite(value) && value >= MIN_WIDTH ? value : DEFAULT_WIDTH
  } catch {
    return DEFAULT_WIDTH
  }
}

const dateValue = (value: Date | string | null) => (value ? new Date(value).toISOString().slice(0, 10) : "")

/** What each property is for — shown by the (i) next to its label. */
const PROPERTY_HELP: Record<string, string> = {
  Etapa:
    "Coluna do quadro (Kanban) em que a tarefa está. Mudar a etapa também muda o status (ex.: concluída) e registra há quanto tempo ela está parada nessa etapa.",
  Prioridade: "Urgência da tarefa. Define a cor da tarefa e a ordem nas listas.",
  Responsável:
    "Pessoa da equipe do projeto que executa a tarefa. Recebe as notificações de prazo, atribuição e horas excedidas.",
  Fase: "Agrupamento macro do cronograma (ex.: Levantamento, Desenvolvimento, Homologação). As fases são cadastradas em Configurações do projeto.",
  Início: "Data planejada para começar. Junto com o prazo, posiciona a tarefa no cronograma (Gantt) e no calendário.",
  Prazo: "Data limite. Gera alertas de prazo próximo/atraso e o risco automático de tarefa atrasada.",
  Estimativa:
    "Horas previstas para a tarefa. Comparada às horas apontadas: passar de 100% gera alerta e risco automático.",
  Progresso:
    "Percentual concluído (0 a 100%). Fica automático quando a tarefa tem checklist, subtarefas, dependências ou horas apontadas com estimativa; caso contrário é informado manualmente.",
  Marco: "Marca a tarefa como marco (entrega importante) — aparece com destaque no cronograma.",
  Tags: "Etiquetas livres para filtrar e agrupar tarefas.",
}

/** One property row; the label itself carries the help tooltip. */
function Property({
  icon: Icon,
  label,
  className,
  children,
}: {
  icon: React.ComponentType<{ className?: string }>
  label: string
  className?: string
  children: React.ReactNode
}) {
  const help = PROPERTY_HELP[label]
  return (
    <div className={cn("grid min-h-9 grid-cols-[116px_minmax(0,1fr)] items-center gap-2 text-sm", className)}>
      <WithTooltip label={help}>
        <span
          tabIndex={help ? 0 : undefined}
          className={cn("flex w-fit max-w-full items-center gap-2 text-muted-foreground", help && "cursor-help")}
        >
          <Icon className="h-4 w-4 shrink-0" /> <span className="truncate">{label}</span>
        </span>
      </WithTooltip>
      <div className="min-w-0">{children}</div>
    </div>
  )
}

/** Number input saved on blur/Enter (estimate, progress). */
function NumberProperty({
  value,
  suffix,
  min,
  max,
  step,
  disabled,
  onSave,
}: {
  value: number | null
  suffix: string
  min: number
  max: number
  step: number
  disabled: boolean
  onSave: (value: number | null) => void
}) {
  return (
    <div className="flex items-center gap-1.5">
      <Input
        key={String(value)}
        type="number"
        min={min}
        max={max}
        step={step}
        defaultValue={value ?? ""}
        disabled={disabled}
        placeholder="Vazio"
        className={cn(ghost, "w-20 shrink-0")}
        onKeyDown={(e) => e.key === "Enter" && e.currentTarget.blur()}
        onBlur={(e) => {
          const raw = e.currentTarget.value.trim()
          if (raw !== "" && Number(raw) > max) {
            toast.warning(`Valor máximo: ${max}${suffix === "%" ? "%" : ` ${suffix}`}`)
            e.currentTarget.value = String(max)
          }
          const next = raw === "" ? null : Math.min(max, Math.max(min, Number(raw)))
          if (next !== value && (next === null || Number.isFinite(next))) onSave(next)
        }}
      />
      <span className="text-xs text-muted-foreground">{suffix}</span>
    </div>
  )
}

/** Rendered markdown; click to edit in the markdown editor (Salvar/Cancelar), like a Notion block. */
function DescriptionBlock({
  value,
  readOnly,
  busy,
  onSave,
}: {
  value: string
  readOnly: boolean
  busy: boolean
  onSave: (value: string) => Promise<boolean>
}) {
  const [draft, setDraft] = useState<string | null>(null)

  if (draft !== null) {
    return (
      <div className="space-y-2">
        <MarkdownEditor
          value={draft}
          onChange={setDraft}
          height={280}
          autoFocus
          label="Descrição da tarefa"
          placeholder="Contexto, passos, critérios de aceite… (aceita markdown)"
        />
        <ActionBar align="end">
          <Button size="sm" variant="ghost" onClick={() => setDraft(null)} disabled={busy}>
            Cancelar
          </Button>
          <Button
            size="sm"
            disabled={busy}
            onClick={async () => {
              if (draft === value || (await onSave(draft))) setDraft(null)
            }}
          >
            Salvar
          </Button>
        </ActionBar>
      </div>
    )
  }
  if (!value) {
    return readOnly ? (
      <p className="text-sm text-muted-foreground">Sem descrição.</p>
    ) : (
      <button
        type="button"
        className="-mx-2 w-[calc(100%+1rem)] cursor-text rounded-md px-2 py-3 text-left text-sm text-muted-foreground hover:bg-muted/50"
        onClick={() => setDraft("")}
      >
        Adicione uma descrição, contexto, critérios de aceite…
      </button>
    )
  }
  return (
    <div
      className={cn("-mx-2 rounded-md px-2 py-1", !readOnly && "cursor-text hover:bg-muted/40")}
      onClick={(e) => {
        // Links inside the description stay clickable.
        if (!readOnly && !(e.target as HTMLElement).closest("a")) setDraft(value)
      }}
    >
      <MarkdownView value={value} />
    </div>
  )
}

export function TaskSheet({
  open,
  pending,
  task: serverTask,
  projectId,
  projectCode,
  options,
  defs,
  usersById,
  currentUserId,
  can,
  onClose,
  onOpenTask,
  onEdit,
  onLogTime,
  onSaved,
  stages,
  phases,
  team,
}: TaskSheetProps) {
  const [busy, setBusy] = useState(false)
  // Optimistic edits: the sheet shows the new value at once, until every save in flight answered
  // with the updated task.
  const [overlay, setOverlay] = useState<{ id: string; data: Partial<TaskDetail> } | null>(null)
  const task: TaskDetail | null =
    serverTask && overlay?.id === serverTask.id ? ({ ...serverTask, ...overlay.data } as TaskDetail) : serverTask
  const saving = useRef(0)
  const [confirmDelete, setConfirmDelete] = useState(false)
  const [newComment, setNewComment] = useState("")
  /** Task whose "add predecessor" picker is open. */
  const [addingFor, setAddingFor] = useState<string | null>(null)
  const [removal, setRemoval] = useState<
    { kind: "demand"; id: string; name: string } | { kind: "comment"; id: string } | null
  >(null)
  const hoursRef = useRef<HTMLDivElement>(null)
  const [width, setWidth] = useState(DEFAULT_WIDTH)

  // Restore the saved width each time the sheet opens (state adjusted during render, not in an effect).
  const [wasOpen, setWasOpen] = useState(false)
  if (open !== wasOpen) {
    setWasOpen(open)
    if (open) setWidth(storedWidth())
  }

  /** Drag the panel's left edge to resize it (up to 90% of the screen). */
  function startResize(event: React.PointerEvent<HTMLDivElement>) {
    event.preventDefault()
    const handle = event.currentTarget
    handle.setPointerCapture(event.pointerId)
    let next = width
    const move = (e: PointerEvent) => {
      next = Math.min(maxWidth(), Math.max(MIN_WIDTH, window.innerWidth - e.clientX))
      setWidth(next)
    }
    const stop = () => {
      handle.removeEventListener("pointermove", move)
      handle.removeEventListener("pointerup", stop)
      handle.removeEventListener("pointercancel", stop)
      try {
        localStorage.setItem(WIDTH_STORAGE_KEY, String(next))
      } catch {
        // Width just isn't remembered.
      }
    }
    handle.addEventListener("pointermove", move)
    handle.addEventListener("pointerup", stop)
    handle.addEventListener("pointercancel", stop)
  }

  /** Re-measures the title on mount (it remounts per task via its `key`) and whenever its box resizes. */
  const titleRef = useCallback((el: HTMLTextAreaElement | null) => {
    if (!el) return
    autosize(el)
    const observer = new ResizeObserver(() => autosize(el))
    observer.observe(el)
    return () => observer.disconnect()
  }, [])

  async function run(action: () => Promise<ActionResult>, success?: string, opts: { silent?: boolean } = {}) {
    if (!opts.silent) setBusy(true)
    saving.current++
    onSaved()
    const result = await action().catch((): ActionResult => ({ success: false }))
    saving.current--
    if (!opts.silent) setBusy(false)
    onSaved(result.task)
    if (result.success) {
      if (saving.current === 0) setOverlay(null)
      if (success) toast.success(success)
      if (result.warning) toast.warning(result.warning)
      return true
    }
    toast.error(result.error || "Erro ao salvar")
    setOverlay(null)
    return false
  }

  /** Shows `data` right away (optimistic) — dropped when the saves answer or one fails. */
  function optimistic(data: Partial<TaskDetail>) {
    if (!serverTask) return
    const { id } = serverTask
    setOverlay((prev) => ({ id, data: { ...(prev?.id === id ? prev.data : {}), ...data } }))
  }

  /** Inline property edits save silently (only errors/warnings toast), like Notion. */
  const patch = (data: ProjectTaskPatch) => {
    if (!task) return Promise.resolve(false)
    const view: Partial<TaskDetail> = { ...(data as Partial<TaskDetail>) }
    if ("assigneeId" in data) {
      const member = team.find((m) => m.id === data.assigneeId)
      view.assignee = (
        member ? { ...(task.assignee ?? {}), id: member.id, name: member.name } : null
      ) as TaskDetail["assignee"]
    }
    if ("tagIds" in data && data.tagIds)
      view.tags = options.tags.filter((t) => data.tagIds!.includes(t.id)) as TaskDetail["tags"]
    if ("startDate" in data)
      view.startDate = (data.startDate ? new Date(data.startDate) : null) as TaskDetail["startDate"]
    if ("dueDate" in data) view.dueDate = (data.dueDate ? new Date(data.dueDate) : null) as TaskDetail["dueDate"]
    delete (view as Record<string, unknown>).tagIds
    optimistic(view)
    return run(() => patchProjectTask(projectId, task.id, data, task.id), undefined, { silent: true })
  }

  async function sendComment() {
    if (!task || !newComment.trim()) return
    if (await run(() => addTaskComment(projectId, task.id, { content: newComment }, task.id))) setNewComment("")
  }

  // Denormalized total — `demands` is capped at the latest 200.
  const loggedMinutes = task?.loggedMinutes ?? 0
  // With a checklist and/or subtasks the server derives the progress — the field is read-only then.
  const autoProgress =
    !!task &&
    autoTaskProgress(task.checklistItems, task.children, {
      predecessors: task.predecessors.map((d) => d.predecessor),
      loggedMinutes: task.loggedMinutes,
      estimateHours: task.estimateHours,
    }) !== null
  const overEstimate = !!task && hoursExceeded(task.loggedMinutes, task.estimateHours)
  const taskId = task?.id
  const predecessors = task?.predecessors
  const predecessorOptions = useMemo(() => {
    const taken = new Set(predecessors?.map((p) => p.predecessorId))
    return options.tasks
      .filter((t) => t.id !== taskId && !taken.has(t.id))
      .map((t) => ({ value: t.id, label: `${taskKey(projectCode, t.number)} ${t.title}` }))
  }, [options.tasks, taskId, predecessors, projectCode])
  const filledDefs = task ? defs.filter((d) => !isEmptyCustomFieldValue(task.customFields[d.id])) : []
  const currentUserName = usersById[currentUserId] ?? "Você"
  const readOnly = !can.update

  return (
    // dirty={false}: every edit is saved on the spot (patchProjectTask), so there is nothing to discard.
    <Sheet open={open} dirty={false} onOpenChange={(next) => !next && onClose()}>
      <SheetContent
        className="gap-0 data-[side=right]:w-full data-[side=right]:md:w-(--task-sheet-width) data-[side=right]:sm:max-w-[95vw]"
        style={{ "--task-sheet-width": `${width}px` } as React.CSSProperties}
      >
        <div
          role="separator"
          aria-orientation="vertical"
          aria-label="Redimensionar a tarefa"
          title="Arraste para redimensionar"
          onPointerDown={startResize}
          className="absolute inset-y-0 left-0 z-10 hidden w-1.5 cursor-col-resize hover:bg-primary/30 active:bg-primary/40 sm:block"
        />
        {!task ? (
          <div className="space-y-3 p-6">
            <SheetTitle className="sr-only">Carregando tarefa</SheetTitle>
            {pending ? (
              <>
                <Skeleton className="h-6 w-2/3" />
                <Skeleton className="h-4 w-1/3" />
                <Skeleton className="h-40 w-full" />
              </>
            ) : (
              <p className="text-sm text-muted-foreground">Tarefa não encontrada ou excluída.</p>
            )}
          </div>
        ) : (
          <PendingRegion pending={pending} className="min-h-0 flex-1">
            <div className="flex h-full flex-col">
              {/* Top bar: breadcrumb + page actions */}
              <div className="flex items-center gap-2 border-b px-4 py-2 pr-12 text-xs text-muted-foreground">
                <span className="font-mono">{taskKey(projectCode, task.number)}</span>
                {task.parent && (
                  <button
                    type="button"
                    className="min-w-0 truncate hover:text-foreground hover:underline"
                    onClick={() => onOpenTask(task.parent!.id)}
                  >
                    / {taskKey(projectCode, task.parent.number)} {task.parent.title}
                  </button>
                )}
                <div className="ml-auto flex shrink-0 items-center gap-1">
                  {can.logTime && (
                    <Button size="sm" variant="ghost" onClick={() => onLogTime()}>
                      <Clock className="mr-1.5 h-4 w-4" /> Apontar horas
                    </Button>
                  )}
                  {can.update && (
                    <WithTooltip label="Formulário completo (tarefa pai, campos personalizados)">
                      <Button
                        size="icon"
                        variant="ghost"
                        className="h-8 w-8"
                        onClick={onEdit}
                        aria-label="Editar tarefa"
                      >
                        <Pencil className="h-4 w-4" />
                      </Button>
                    </WithTooltip>
                  )}
                  {can.delete && (
                    <WithTooltip label="Excluir tarefa">
                      <Button
                        size="icon"
                        variant="ghost"
                        className="h-8 w-8 text-destructive"
                        onClick={() => setConfirmDelete(true)}
                        aria-label="Excluir tarefa"
                      >
                        <Trash2 className="h-4 w-4" />
                      </Button>
                    </WithTooltip>
                  )}
                </div>
              </div>

              <div className="min-h-0 flex-1 overflow-y-auto">
                <div className="h-1.5" style={{ backgroundColor: PRIORITY_COLORS[task.priority] }} />
                <div className="mx-auto max-w-4xl space-y-8 px-6 py-6 sm:px-10">
                  {/* Title */}
                  <div className="space-y-1">
                    <SheetTitle className="sr-only">{task.title}</SheetTitle>
                    <SheetDescription className="sr-only">Detalhes da tarefa</SheetDescription>
                    <div className="flex items-start gap-2">
                      {task.isMilestone && (
                        <Diamond className="mt-2.5 h-5 w-5 shrink-0 fill-amber-500 text-amber-500" />
                      )}
                      <textarea
                        key={`${task.id}:${task.title}`}
                        ref={titleRef}
                        rows={1}
                        defaultValue={task.title}
                        readOnly={readOnly}
                        aria-label="Título da tarefa"
                        placeholder="Sem título"
                        className="min-h-0 w-full resize-none overflow-hidden border-0 bg-transparent p-0 py-1 text-xl md:text-2xl font-bold leading-tight text-foreground outline-none placeholder:text-muted-foreground/60 focus:outline-none"
                        onInput={(e) => autosize(e.currentTarget)}
                        onKeyDown={(e) => {
                          if (e.key === "Enter") {
                            e.preventDefault()
                            e.currentTarget.blur()
                          }
                          if (e.key === "Escape") {
                            e.currentTarget.value = task.title
                            e.currentTarget.blur()
                          }
                        }}
                        onBlur={(e) => {
                          const title = e.currentTarget.value.trim()
                          if (!title) e.currentTarget.value = task.title
                          else if (title !== task.title) void patch({ title })
                        }}
                      />
                    </div>
                  </div>

                  {/* Properties */}
                  <div className="@container">
                    <div className="grid grid-cols-1 gap-x-6 gap-y-1 @3xl:grid-cols-2">
                      <Property icon={CircleDot} label="Etapa">
                        {readOnly ? (
                          <StageBadge stage={stages.find((st) => st.id === task.stageId)} />
                        ) : (
                          <OptionSelect
                            className={ghost}
                            options={stages.map((st) => ({ value: st.id, label: st.name, color: st.color }))}
                            value={task.stageId}
                            onChange={(stageId) =>
                              stageId &&
                              stageId !== task.stageId &&
                              run(() => moveProjectTask(projectId, task.id, { stageId }, task.id))
                            }
                          />
                        )}
                      </Property>
                      <Property icon={UserRound} label="Responsável">
                        {readOnly ? (
                          (task.assignee?.name ?? <span className="text-muted-foreground">Vazio</span>)
                        ) : (
                          <OptionSelect
                            className={ghost}
                            emptyLabel="Sem responsável"
                            options={team.map((m) => ({ value: m.id, label: m.name }))}
                            value={task.assigneeId}
                            onChange={(id) => (id || null) !== task.assigneeId && patch({ assigneeId: id || null })}
                          />
                        )}
                      </Property>
                      <Property icon={Flag} label="Prioridade">
                        {readOnly ? (
                          <PriorityBadge priority={task.priority} />
                        ) : (
                          <OptionSelect
                            className={ghost}
                            options={[...PRIORITIES]
                              .reverse()
                              .map((p) => ({ value: p, label: PRIORITY_LABELS[p], color: PRIORITY_COLORS[p] }))}
                            value={task.priority}
                            onChange={(priority) =>
                              priority &&
                              priority !== task.priority &&
                              patch({ priority: priority as (typeof PRIORITIES)[number] })
                            }
                          />
                        )}
                      </Property>
                      <Property icon={Layers} label="Fase">
                        {!readOnly && phases.length === 0 ? (
                          <span className="flex items-center gap-1.5 px-2.5 text-xs text-muted-foreground">
                            <WithTooltip
                              label={
                                can.updateProject
                                  ? "As fases são cadastradas em Configurações do projeto."
                                  : "Peça ao gerente do projeto para cadastrar as fases."
                              }
                            >
                              <span tabIndex={0} className="cursor-help">
                                Sem fases
                              </span>
                            </WithTooltip>
                            {can.updateProject && (
                              <Link
                                href={`/operations/projects/${projectId}/configuracoes`}
                                className="text-primary underline underline-offset-2"
                              >
                                Cadastrar
                              </Link>
                            )}
                          </span>
                        ) : readOnly ? (
                          <PhaseBadge phase={phases.find((ph) => ph.id === task.phaseId)} />
                        ) : (
                          <OptionSelect
                            className={ghost}
                            emptyLabel="Sem fase"
                            options={phases.map((ph) => ({ value: ph.id, label: ph.name, color: ph.color }))}
                            value={task.phaseId}
                            onChange={(id) => (id || null) !== task.phaseId && patch({ phaseId: id || null })}
                          />
                        )}
                      </Property>
                      <Property icon={CalendarDays} label="Início">
                        <DatePicker
                          className={ghost}
                          placeholder="Vazio"
                          disabled={readOnly}
                          value={dateValue(task.startDate)}
                          onValueChange={(v) => v !== dateValue(task.startDate) && patch({ startDate: v || null })}
                        />
                      </Property>
                      <Property icon={CalendarClock} label="Prazo">
                        <DatePicker
                          className={ghost}
                          placeholder="Vazio"
                          disabled={readOnly}
                          value={dateValue(task.dueDate)}
                          onValueChange={(v) => v !== dateValue(task.dueDate) && patch({ dueDate: v || null })}
                        />
                      </Property>
                      <Property icon={Hourglass} label="Estimativa">
                        <div className="flex items-center gap-2">
                          <NumberProperty
                            value={task.estimateHours}
                            suffix="h"
                            min={0}
                            max={100000}
                            step={0.5}
                            disabled={readOnly}
                            onSave={(estimateHours) => void patch({ estimateHours })}
                          />
                          <WithTooltip
                            label={
                              overEstimate
                                ? `Ultrapassou: ${Math.round((task.loggedMinutes / 60 / task.estimateHours!) * 100)}% da estimativa. Clique para ver as horas.`
                                : "Ver as horas apontadas"
                            }
                          >
                            <button
                              type="button"
                              className={cn(
                                "flex min-w-0 cursor-pointer items-center gap-1 rounded-full px-2 py-0.5 text-xs tabular-nums hover:bg-muted",
                                overEstimate
                                  ? "bg-destructive/10 font-medium text-destructive"
                                  : "text-muted-foreground"
                              )}
                              onClick={() => hoursRef.current?.scrollIntoView({ behavior: "smooth", block: "start" })}
                            >
                              {overEstimate && <TriangleAlert className="h-3 w-3 shrink-0" />}
                              <span className="truncate">{formatHours(task.loggedMinutes, "minutes")} apontadas</span>
                            </button>
                          </WithTooltip>
                        </div>
                      </Property>
                      <Property icon={ListTodo} label="Progresso">
                        <div className="flex items-center gap-2">
                          {!autoProgress && !readOnly && (
                            <NumberProperty
                              value={task.progress}
                              suffix="%"
                              min={0}
                              max={100}
                              step={5}
                              disabled={false}
                              onSave={(progress) => void patch({ progress: progress ?? 0 })}
                            />
                          )}
                          <WithTooltip
                            label={
                              autoProgress ? "Automático (checklist, subtarefas, dependências e horas)" : undefined
                            }
                          >
                            <div className={cn("min-w-0 flex-1", (autoProgress || readOnly) && "px-2.5")}>
                              <ProgressCell value={task.status === "DONE" ? 100 : task.progress} />
                            </div>
                          </WithTooltip>
                        </div>
                      </Property>
                      <Property icon={Diamond} label="Marco">
                        <div className="px-2.5">
                          <Switch
                            checked={task.isMilestone}
                            disabled={readOnly}
                            onCheckedChange={(checked) => patch({ isMilestone: !!checked })}
                          />
                        </div>
                      </Property>
                      <Property icon={Tags} label="Tags" className="@3xl:col-span-2">
                        {readOnly ? (
                          task.tags.length ? (
                            <div className="flex flex-wrap gap-1">
                              {task.tags.map((t) => (
                                <ColorBadge key={t.id} label={t.name} color={t.color} />
                              ))}
                            </div>
                          ) : (
                            <span className="text-muted-foreground">Vazio</span>
                          )
                        ) : (
                          <MultiSelect
                            className={cn(ghost, "h-auto min-h-8 [&_.MuiInputBase-root]:h-auto")}
                            placeholder="Vazio"
                            searchPlaceholder="Buscar tag..."
                            items={options.tags.map((t) => ({ value: t.id, label: t.name, color: t.color }))}
                            value={task.tags.map((t) => t.id)}
                            onValueChange={(tagIds) => patch({ tagIds })}
                          />
                        )}
                      </Property>
                      {task.completedAt && (
                        <Property icon={CalendarCheck} label="Concluída em">
                          <span className="px-2.5">{formatDateOnly(task.completedAt)}</span>
                        </Property>
                      )}
                      {filledDefs.map((d) => (
                        <Property key={d.id} icon={CheckSquare} label={d.label}>
                          <div className="px-2.5">
                            <CustomFieldValueView def={d} value={task.customFields[d.id]} usersById={usersById} />
                          </div>
                        </Property>
                      ))}
                    </div>
                  </div>

                  {/* Description */}
                  <div className="border-t pt-4">
                    <DescriptionBlock
                      key={task.id}
                      value={task.description ?? ""}
                      readOnly={readOnly}
                      busy={busy}
                      onSave={(description) => patch({ description: description || null })}
                    />
                  </div>

                  {/* Subtasks */}
                  <Section icon={GitBranch} title="Subtarefas" count={task.children.length || undefined}>
                    {task.children.length > 0 && (
                      <ul className="space-y-0.5">
                        {task.children.map((child) => (
                          <li key={child.id}>
                            <button
                              type="button"
                              className="flex w-full cursor-pointer items-center gap-2 rounded-md px-2 py-1.5 text-left text-sm hover:bg-muted/60"
                              onClick={() => onOpenTask(child.id)}
                            >
                              <PriorityDot priority={child.priority} />
                              <span className="font-mono text-xs text-muted-foreground">
                                {taskKey(projectCode, child.number)}
                              </span>
                              <span
                                className={cn(
                                  "flex-1 truncate",
                                  child.status === "DONE" && "text-muted-foreground line-through"
                                )}
                              >
                                {child.title}
                              </span>
                              <span className="text-xs text-muted-foreground">{child.assignee?.name}</span>
                              <StageBadge stage={child.stage} />
                            </button>
                          </li>
                        ))}
                      </ul>
                    )}
                    {can.update && (
                      <AddRow
                        placeholder="Nova subtarefa"
                        disabled={busy}
                        onAdd={(title) =>
                          run(
                            () => quickCreateProjectTask(projectId, { title, parentId: task.id }, task.id),
                            "Subtarefa criada"
                          )
                        }
                      />
                    )}
                  </Section>

                  {/* Checklist */}
                  <TaskChecklist
                    key={task.id}
                    projectId={projectId}
                    taskId={task.id}
                    serverItems={task.checklistItems}
                    canUpdate={can.update}
                    onSaved={onSaved}
                  />

                  {/* Dependencies */}
                  <Section
                    icon={Link2}
                    title="Dependências"
                    count={task.predecessors.length + task.successors.length || undefined}
                  >
                    <div className="space-y-3">
                      <div className="space-y-1">
                        {task.predecessors.length > 0 && (
                          <p className="text-xs font-medium text-muted-foreground">Depende de (término → início)</p>
                        )}
                        {task.predecessors.map((dep) => (
                          <div
                            key={dep.id}
                            className="group flex items-center gap-2 rounded-md px-2 py-1 text-sm hover:bg-muted/50"
                          >
                            <WithTooltip
                              label={`${taskKey(projectCode, dep.predecessor.number)} ${dep.predecessor.title}`}
                            >
                              <button
                                type="button"
                                className="flex min-w-0 flex-1 cursor-pointer items-center gap-2 text-left"
                                onClick={() => onOpenTask(dep.predecessor.id)}
                              >
                                <span className="font-mono text-xs text-muted-foreground">
                                  {taskKey(projectCode, dep.predecessor.number)}
                                </span>
                                <span className="truncate">{dep.predecessor.title}</span>
                              </button>
                            </WithTooltip>
                            <StageBadge stage={dep.predecessor.stage} />
                            {can.update && (
                              <Button
                                size="icon"
                                variant="ghost"
                                className="h-7 w-7 opacity-0 group-hover:opacity-100 focus-visible:opacity-100 pointer-coarse:opacity-100"
                                aria-label="Remover dependência"
                                onClick={() =>
                                  run(() => removeTaskDependency(projectId, dep.id, task.id), "Dependência removida")
                                }
                              >
                                <Trash2 className="h-3.5 w-3.5" />
                              </Button>
                            )}
                          </div>
                        ))}
                        {can.update &&
                          (addingFor === task.id ? (
                            <div className="pt-1">
                              <Combobox
                                items={predecessorOptions}
                                value=""
                                placeholder="Escolha a tarefa predecessora"
                                disabled={busy}
                                onValueChange={async (predecessorId) => {
                                  if (!predecessorId) return
                                  if (
                                    await run(
                                      () =>
                                        addTaskDependency(projectId, { predecessorId, successorId: task.id }, task.id),
                                      "Dependência adicionada"
                                    )
                                  )
                                    setAddingFor(null)
                                }}
                              />
                            </div>
                          ) : (
                            <button
                              type="button"
                              className="flex h-8 w-full cursor-pointer items-center gap-2 rounded-md px-2 text-sm text-muted-foreground hover:bg-muted/50"
                              onClick={() => setAddingFor(task.id)}
                            >
                              <Plus className="h-4 w-4" /> Adicionar predecessora
                            </button>
                          ))}
                      </div>
                      {task.successors.length > 0 && (
                        <div className="space-y-1">
                          <p className="text-xs font-medium text-muted-foreground">Bloqueia</p>
                          {task.successors.map((dep) => (
                            <WithTooltip
                              key={dep.id}
                              label={`${taskKey(projectCode, dep.successor.number)} ${dep.successor.title}`}
                            >
                              <button
                                type="button"
                                className="flex w-full cursor-pointer items-center gap-2 rounded-md px-2 py-1 text-left text-sm hover:bg-muted/50"
                                onClick={() => onOpenTask(dep.successor.id)}
                              >
                                <span className="font-mono text-xs text-muted-foreground">
                                  {taskKey(projectCode, dep.successor.number)}
                                </span>
                                <span className="flex-1 truncate">{dep.successor.title}</span>
                                <StageBadge stage={dep.successor.stage} />
                              </button>
                            </WithTooltip>
                          ))}
                        </div>
                      )}
                    </div>
                  </Section>

                  {/* Demands / hours */}
                  <div ref={hoursRef}>
                    <Section
                      icon={Clock}
                      title="Horas apontadas"
                      count={formatHours(loggedMinutes, "minutes")}
                      help="As horas da tarefa são as demandas vinculadas a ela — também aparecem em Demandas e consomem o contrato do cliente."
                    >
                      {task.demands.length === 0 && !can.logTime && (
                        <p className="px-2 text-sm text-muted-foreground">Nenhuma demanda vinculada.</p>
                      )}
                      <ul className="space-y-0.5">
                        {task.demands.map((demand) => {
                          const analysts = demand.demandAnalysts.map(({ analyst }) => analyst)
                          return (
                            <li
                              key={demand.id}
                              className="group flex items-start gap-3 rounded-md px-2 py-1.5 text-sm hover:bg-muted/50"
                            >
                              <span className="w-20 shrink-0 tabular-nums text-muted-foreground">
                                {formatDateOnly(demand.date)}
                              </span>
                              <div className="min-w-0 flex-1">
                                <p className="truncate font-medium">{demand.name}</p>
                                <p className="text-xs text-muted-foreground">
                                  {analysts
                                    .map((analyst) =>
                                      analyst.userId === currentUserId ? `${analyst.name} (você)` : analyst.name
                                    )
                                    .join(", ")}
                                </p>
                              </div>
                              <span className="tabular-nums">{formatHours(demand.durationMinutes, "minutes")}</span>
                              {(can.editDemand || can.deleteDemand) && (
                                <div className="flex opacity-0 group-hover:opacity-100 focus-within:opacity-100 pointer-coarse:opacity-100">
                                  {can.editDemand && (
                                    <WithTooltip label="Editar demanda">
                                      <Button
                                        size="icon"
                                        variant="ghost"
                                        className="h-7 w-7"
                                        onClick={() => onLogTime(demand.id)}
                                      >
                                        <Pencil className="h-3.5 w-3.5" />
                                      </Button>
                                    </WithTooltip>
                                  )}
                                  {can.deleteDemand && (
                                    <WithTooltip label="Excluir demanda">
                                      <Button
                                        size="icon"
                                        variant="ghost"
                                        className="h-7 w-7"
                                        onClick={() => setRemoval({ kind: "demand", id: demand.id, name: demand.name })}
                                      >
                                        <Trash2 className="h-3.5 w-3.5" />
                                      </Button>
                                    </WithTooltip>
                                  )}
                                </div>
                              )}
                            </li>
                          )
                        })}
                      </ul>
                      {can.logTime && (
                        <button
                          type="button"
                          className="flex h-8 w-full cursor-pointer items-center gap-2 rounded-md px-2 text-sm text-muted-foreground hover:bg-muted/50"
                          onClick={() => onLogTime()}
                        >
                          <Plus className="h-4 w-4" /> Apontar horas
                        </button>
                      )}
                    </Section>
                  </div>

                  {/* Comments */}
                  <Section icon={Paperclip} title="Anexos">
                    <TaskAttachments key={task.id} projectId={projectId} taskId={task.id} canWrite={can.update} />
                  </Section>

                  <Section icon={MessageSquare} title="Comentários" count={task.comments.length || undefined}>
                    <ul className="space-y-4">
                      {task.comments.map((comment) => (
                        <li key={comment.id} className="group flex gap-3">
                          <UserAvatar name={comment.user.name} image={comment.user.image} className="mt-0.5 h-7 w-7" />
                          <div className="min-w-0 flex-1">
                            <div className="flex items-center gap-2 text-xs">
                              <span className="font-semibold">{comment.user.name}</span>
                              <span className="text-muted-foreground">{formatRelativeTime(comment.createdAt)}</span>
                              {(comment.user.id === currentUserId || can.moderate) && (
                                <Button
                                  size="icon"
                                  variant="ghost"
                                  className="ml-auto h-6 w-6 opacity-0 group-hover:opacity-100 focus-visible:opacity-100 pointer-coarse:opacity-100"
                                  aria-label="Excluir comentário"
                                  onClick={() => setRemoval({ kind: "comment", id: comment.id })}
                                >
                                  <Trash2 className="h-3.5 w-3.5" />
                                </Button>
                              )}
                            </div>
                            <p className="mt-0.5 whitespace-pre-wrap text-sm leading-relaxed">{comment.content}</p>
                          </div>
                        </li>
                      ))}
                    </ul>
                    {can.update && (
                      <div className="flex gap-3 pt-2">
                        <UserAvatar name={currentUserName} className="mt-1 h-7 w-7" />
                        {/* Material filled field: tonal surface, underline that takes the primary color on focus. */}
                        <div className="flex-1 rounded-t-lg border-b border-input bg-muted transition-[border-color,box-shadow] focus-within:border-primary focus-within:shadow-[0_1px_0_var(--primary)]">
                          <Textarea
                            rows={1}
                            value={newComment}
                            onChange={(e) => setNewComment(e.target.value)}
                            onKeyDown={(e) => {
                              if (e.key === "Enter" && (e.metaKey || e.ctrlKey)) {
                                e.preventDefault()
                                void sendComment()
                              }
                            }}
                            placeholder="Adicionar um comentário… use @Nome para avisar alguém do projeto"
                            className="min-h-10 resize-none border-0 bg-transparent dark:bg-transparent"
                          />
                          <div className="flex items-center justify-between px-2.5 pb-2">
                            <span className="text-[11px] text-muted-foreground">Ctrl/⌘ + Enter para enviar</span>
                            <Button
                              size="icon"
                              className="h-7 w-7"
                              disabled={!newComment.trim() || busy}
                              onClick={() => void sendComment()}
                              aria-label="Enviar comentário"
                            >
                              <SendHorizontal className="h-3.5 w-3.5" />
                            </Button>
                          </div>
                        </div>
                      </div>
                    )}
                  </Section>
                </div>
              </div>
            </div>
          </PendingRegion>
        )}

        <ConfirmDialog
          open={removal !== null}
          onOpenChange={(next) => !next && setRemoval(null)}
          title={removal?.kind === "demand" ? "Excluir demanda" : "Excluir comentário"}
          description={
            removal?.kind === "demand"
              ? `Excluir a demanda "${removal.name}"? As horas deixam de contar na tarefa.`
              : "Excluir este comentário?"
          }
          confirmLabel="Excluir"
          variant="destructive"
          onConfirm={async () => {
            const target = removal
            setRemoval(null)
            if (!target) return
            if (target.kind === "demand") await run(() => deleteDemand(target.id), "Demanda excluída")
            else await run(() => deleteTaskComment(projectId, target.id, task?.id), "Comentário excluído")
          }}
        />
        <ConfirmDialog
          open={confirmDelete}
          onOpenChange={setConfirmDelete}
          title="Excluir tarefa"
          description="Excluir esta tarefa? Tarefas com subtarefas ou demandas vinculadas não podem ser excluídas."
          confirmLabel="Excluir"
          variant="destructive"
          onConfirm={async () => {
            setConfirmDelete(false)
            if (task && (await run(() => deleteProjectTask(projectId, task.id), "Tarefa excluída"))) onClose()
          }}
        />
      </SheetContent>
    </Sheet>
  )
}
