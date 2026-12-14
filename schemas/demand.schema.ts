import { z } from "zod";
import { nameSchema } from "@/lib/validators";
import { expandRecurrence, MAX_OCCURRENCES, RECURRENCE_FREQUENCIES } from "@/lib/demand-recurrence";
import { scheduleError } from "@/lib/demand-schedule";

const PRIORITIES = ["LOW", "MEDIUM", "HIGH", "URGENT"] as const;
const STATUSES = ["PENDING", "IN_PROGRESS", "COMPLETED", "CANCELLED"] as const;
const TIME_REGEX = /^([01]\d|2[0-3]):([0-5]\d)$/;

/** "Repetir demanda": present only when the flag is on. The start is the demand's own date. */
export const recurrenceSchema = z.object({
  frequency: z.enum(RECURRENCE_FREQUENCIES),
  weekdays: z.array(z.number().int().min(0).max(6)).default([]),
  endDate: z.string().min(1, "Informe até quando repetir"),
});

/** Editing/deleting a demand of a series: only this one, or this one and the following ones. */
export const SERIES_SCOPES = ["this", "following"] as const;
export type SeriesScope = (typeof SERIES_SCOPES)[number];

/** End after start and at most 24h; without `date` (partial/bulk edit) both times are on the same day. */
function checkSchedule(data: { date?: string; startTime?: string; endDate?: string; endTime?: string }, ctx: z.RefinementCtx) {
  const { date, startTime, endDate, endTime } = data;
  if (!startTime || !endTime) return;
  if (endDate && !date) {
    ctx.addIssue({ code: "custom", message: "Informe a data de início", path: ["date"] });
    return;
  }
  const error = scheduleError({ date: date || "2000-01-01", startTime, endDate: date ? endDate : undefined, endTime });
  if (error) ctx.addIssue({ code: "custom", message: error.message, path: [error.path] });
}

/** Shared checks of the repeat fields (period, custom weekdays, occurrence count). */
function checkRecurrence(data: { date?: string; recurrence?: z.output<typeof recurrenceSchema> }, ctx: z.RefinementCtx) {
  const rec = data.recurrence;
  if (!rec || !data.date) return;
  if (rec.endDate.slice(0, 10) < data.date.slice(0, 10)) {
    ctx.addIssue({ code: "custom", message: "A data final deve ser igual ou depois da data da demanda", path: ["recurrence"] });
    return;
  }
  if (rec.frequency === "CUSTOM" && rec.weekdays.length === 0) {
    ctx.addIssue({ code: "custom", message: "Selecione ao menos um dia da semana", path: ["recurrence"] });
    return;
  }
  const count = expandRecurrence({ ...rec, startDate: data.date }).length;
  if (count === 0) ctx.addIssue({ code: "custom", message: "Nenhuma data no período escolhido", path: ["recurrence"] });
  else if (count > MAX_OCCURRENCES) {
    ctx.addIssue({ code: "custom", message: `Máximo de ${MAX_OCCURRENCES} repetições — reduza o período`, path: ["recurrence"] });
  }
}

export const createDemandSchema = z
  .object({
    name: nameSchema("Nome"),
    description: z.string().min(1, "Descrição é obrigatória"),
    date: z.string().min(1, "Data é obrigatória"),
    startTime: z.string().regex(TIME_REGEX, "Hora de início inválida"),
    /** Empty = ends on the same day it starts. */
    endDate: z.string().optional(),
    endTime: z.string().regex(TIME_REGEX, "Hora de término inválida"),
    priority: z.enum(PRIORITIES).default("MEDIUM"),
    status: z.enum(STATUSES).default("PENDING"),
    notes: z.string().max(2000).optional(),
    analystIds: z.array(z.string().min(1)).min(1, "Selecione ao menos um analista"),
    clientId: z.string().min(1, "Cliente é obrigatório"),
    /** Required when the client has branches (checked by the service). */
    branchId: z.string().optional(),
    requesterIds: z.array(z.string().min(1)).min(1, "Selecione ao menos um solicitante"),
    departmentIds: z.array(z.string().min(1)).min(1, "Selecione ao menos um setor"),
    demandTypeIds: z.array(z.string().min(1)).min(1, "Selecione ao menos um tipo"),
    tagIds: z.array(z.string()).default([]),
    /** Gestão de Projetos: project (must be of the same client) and, optionally, one of its tasks. */
    projectId: z.string().optional(),
    projectTaskId: z.string().optional(),
    recurrence: recurrenceSchema.optional(),
    /** The user already saw (and accepted) the contract hours warning. */
    confirmExceed: z.boolean().optional(),
  })
  .superRefine(checkRecurrence)
  .refine((data) => !data.projectTaskId || !!data.projectId, { message: "Selecione o projeto da tarefa", path: ["projectTaskId"] })
  .superRefine(checkSchedule);

export const updateDemandSchema = z
  .object({
    name: nameSchema("Nome").optional(),
    description: z.string().min(1, "Descrição é obrigatória").optional(),
    date: z.string().min(1, "Data é obrigatória").optional(),
    startTime: z.string().regex(TIME_REGEX, "Hora de início inválida").optional(),
    endDate: z.string().optional(),
    endTime: z.string().regex(TIME_REGEX, "Hora de término inválida").optional(),
    priority: z.enum(PRIORITIES).optional(),
    status: z.enum(STATUSES).optional(),
    notes: z.string().max(2000).optional(),
    analystIds: z.array(z.string().min(1)).min(1, "Selecione ao menos um analista").optional(),
    clientId: z.string().min(1, "Cliente é obrigatório").optional(),
    /** "" clears it; undefined keeps it. */
    branchId: z.string().optional(),
    requesterIds: z.array(z.string().min(1)).min(1, "Selecione ao menos um solicitante").optional(),
    departmentIds: z.array(z.string().min(1)).min(1, "Selecione ao menos um setor").optional(),
    demandTypeIds: z.array(z.string().min(1)).min(1, "Selecione ao menos um tipo").optional(),
    tagIds: z.array(z.string()).default([]),
    /** "" clears the link; undefined keeps it. */
    projectId: z.string().optional(),
    projectTaskId: z.string().optional(),
    recurrence: recurrenceSchema.optional(),
    confirmExceed: z.boolean().optional(),
    /** Demand of a series: apply to this one only (default) or to this and the following ones. */
    seriesScope: z.enum(SERIES_SCOPES).optional(),
  })
  .superRefine(checkRecurrence)
  .superRefine(checkSchedule);

const listChange = (label: string, required = true) =>
  z
    .object({ mode: z.enum(["add", "replace", "remove"]), ids: z.array(z.string().min(1)) })
    .refine((c) => c.mode === "replace" ? !required || c.ids.length > 0 : c.ids.length > 0, { message: `Selecione ao menos um ${label}` })
    .optional();

/** Bulk edit: only the fields present are applied to each selected demand (lists as add/replace/remove). */
export const bulkUpdateDemandSchema = z
  .object({
    name: nameSchema("Nome").optional(),
    description: z.string().min(1, "Descrição é obrigatória").optional(),
    notes: z.string().max(2000).optional(),
    date: z.string().min(1, "Data é obrigatória").optional(),
    startTime: z.string().regex(TIME_REGEX, "Hora de início inválida").optional(),
    endTime: z.string().regex(TIME_REGEX, "Hora de término inválida").optional(),
    priority: z.enum(PRIORITIES).optional(),
    status: z.enum(STATUSES).optional(),
    clientId: z.string().min(1, "Cliente é obrigatório").optional(),
    branchId: z.string().optional(),
    analystIds: listChange("analista"),
    requesterIds: listChange("solicitante"),
    departmentIds: listChange("setor"),
    demandTypeIds: listChange("tipo"),
    tagIds: listChange("tag", false),
    /** "" clears the project (and its task). */
    projectId: z.string().optional(),
    projectTaskId: z.string().optional(),
  })
  .refine((d) => !d.clientId || (d.requesterIds?.mode === "replace" && d.departmentIds?.mode === "replace"), {
    message: "Ao trocar o cliente, substitua também os solicitantes e setores",
    path: ["clientId"],
  })
  .refine((d) => !d.projectTaskId || d.projectId !== undefined, { message: "Selecione o projeto da tarefa", path: ["projectTaskId"] })
  .superRefine(({ startTime, endTime }, ctx) => checkSchedule({ startTime, endTime }, ctx));

export type CreateDemandInput = z.output<typeof createDemandSchema>;
export type UpdateDemandInput = z.output<typeof updateDemandSchema>;
export type RecurrenceInput = z.output<typeof recurrenceSchema>;
export type BulkUpdateDemandInput = z.output<typeof bulkUpdateDemandSchema>;
