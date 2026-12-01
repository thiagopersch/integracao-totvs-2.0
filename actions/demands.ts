"use server"

import { after } from "next/server";

import { updateTag, cacheLife, cacheTag } from "next/cache";
import { demandService, demandHasAnalyst } from "@/services/demand.service";
import { contractUsageService, type UsageExceed } from "@/services/contract-usage.service";
import { demandRecurrenceService, occurrenceDates, type GeneratedOccurrence } from "@/services/demand-recurrence.service";
import { demandSheetSyncService } from "@/services/demand-sheet-sync.service";
import { auditService } from "@/services/audit.service";
import {
  bulkUpdateDemandSchema,
  createDemandSchema,
  timeToMinutes,
  updateDemandSchema,
  type BulkUpdateDemandInput,
  type RecurrenceInput,
  type SeriesScope,
} from "@/schemas/demand.schema";
import { toYmd } from "@/lib/demand-recurrence";
import { requirePermission } from "@/lib/rbac";
import { getRequestContext } from "@/lib/tenant";
import { findLinkedAnalystId, getDemandAnalystScope } from "@/lib/demand-scope";
import { syncTaskLoggedMinutes } from "@/services/project-task.service";
import { listAllAnalysts } from "@/actions/analysts";
import { listAllClients } from "@/actions/admin/clients";
import { listAllRequesters } from "@/actions/requesters";
import { listAllDepartments } from "@/actions/departments";
import { listAllDemandTypes } from "@/actions/demand-types";
import { listAllTags } from "@/actions/tags";
import { formatBlockingReferences } from "@/lib/entity-relations";
import type { Period } from "@/lib/period";
import { periodToDateRange } from "@/lib/period";
export async function getDemandPeriodOptions() {
  const ctx = await getRequestContext();
  const analystScope = await getDemandAnalystScope(ctx);
  return getCachedDemandPeriodOptions(ctx.organizationId, ctx.allowedClientIds, analystScope);
}

async function getCachedDemandPeriodOptions(organizationId: string, allowedClientIds: string[], analystScope?: string) {
  "use cache";
  cacheTag("demands");
  return demandService.getAvailablePeriods(organizationId, allowedClientIds, analystScope);
}

export async function getDemandFilterOptions(period?: Period | null) {
  const ctx = await getRequestContext();
  const analystScope = await getDemandAnalystScope(ctx);
  return getCachedDemandFilterOptions(ctx.organizationId, ctx.allowedClientIds, analystScope, period ?? null);
}

async function getCachedDemandFilterOptions(
  organizationId: string,
  allowedClientIds: string[],
  analystScope: string | undefined,
  period: Period | null
) {
  "use cache: remote";
  // Departments: the options carry each department's clients, edited on the departments page.
  cacheTag("demands", "departments");
  cacheLife("aggregates");
  return demandService.getFilterOptions(organizationId, allowedClientIds, analystScope, periodToDateRange(period));
}

/** Demand hours feed the contract consumption shown on /contracts and the dashboard. */
function invalidateDemandTags() {
  updateTag("demands");
  updateTag("contracts");
  updateTag("dashboard");
}

/**
 * Demands linked to projects are the projects' logged hours: re-sync the tasks' denormalized
 * hours and refresh the project screens (list hours/health, workspace, task sheet).
 */
async function syncProjectHours(links: { projectIds: (string | null | undefined)[]; taskIds: (string | null | undefined)[] }) {
  const projectIds = [...new Set(links.projectIds.filter((id): id is string => !!id))];
  const taskIds = [...new Set(links.taskIds.filter((id): id is string => !!id))];
  if (!projectIds.length && !taskIds.length) return;
  await syncTaskLoggedMinutes(taskIds);
  updateTag("projects");
  for (const id of projectIds) {
    updateTag(`project-${id}`);
    updateTag(`project-tasks-${id}`);
  }
  for (const id of taskIds) updateTag(`project-task-${id}`);
  // Logged hours feed the "horas acima da estimativa" automatic risk.
  after(async () => {
    const { projectRiskAutomationService } = await import("@/services/project-risk-automation.service");
    for (const id of projectIds) await projectRiskAutomationService.evaluateProjectQuietly(id);
  });
}

function parseDemandForm(formData: FormData) {
  return {
    name: formData.get("name") as string,
    description: formData.get("description") as string,
    date: formData.get("date") as string,
    startTime: formData.get("startTime") as string,
    endTime: formData.get("endTime") as string,
    priority: formData.get("priority") as string,
    status: formData.get("status") as string,
    notes: (formData.get("notes") as string) || undefined,
    // Absent list = keep (update); the form always sends the three lists.
    analystIds: formData.has("analystIds") ? (formData.getAll("analystIds") as string[]) : undefined,
    clientId: formData.get("clientId") as string,
    requesterIds: formData.has("requesterIds") ? (formData.getAll("requesterIds") as string[]) : undefined,
    departmentIds: formData.has("departmentIds") ? (formData.getAll("departmentIds") as string[]) : undefined,
    demandTypeIds: formData.has("demandTypeIds") ? (formData.getAll("demandTypeIds") as string[]) : undefined,
    tagIds: formData.getAll("tagIds") as string[],
    // Absent field = keep (update); "" = no project/task.
    projectId: formData.has("projectId") ? (formData.get("projectId") as string) : undefined,
    projectTaskId: formData.has("projectTaskId") ? (formData.get("projectTaskId") as string) : undefined,
    // "Repetir demanda": JSON of { frequency, weekdays, endDate }; absent = no repeat.
    recurrence: formData.get("recurrence") ? safeJson(formData.get("recurrence") as string) : undefined,
    confirmExceed: formData.get("confirmExceed") === "true",
    seriesScope: (formData.get("seriesScope") as string) || undefined,
  };
}

function safeJson(raw: string): unknown {
  try {
    return JSON.parse(raw);
  } catch {
    return undefined;
  }
}

/** Save result asking the user to confirm the contract hours warning before saving. */
type NeedsConfirmation = { success: false; needsConfirmation: true; exceed: UsageExceed[]; occurrences: number; error?: undefined };

/**
 * Contract hours check of a repeat: months where the client would reach/pass the contract hours with
 * the demands being saved (`excludeIds` = demands the save replaces). Null = nothing to warn.
 */
async function checkRecurrenceExceed(
  organizationId: string,
  clientId: string,
  dates: string[],
  minutes: number,
  excludeIds: string[]
): Promise<NeedsConfirmation | null> {
  const exceed = await contractUsageService.projectUsage(organizationId, clientId, dates.map((date) => ({ date, minutes })), excludeIds);
  return exceed.length ? { success: false, needsConfirmation: true, exceed, occurrences: dates.length } : null;
}

/** Side effects of the generated occurrences: audit, project hours, contract check, spreadsheets. */
async function afterOccurrencesGenerated(organizationId: string, sourceId: string, name: string, generated: GeneratedOccurrence[]) {
  if (!generated.length) return;
  await auditService.log({
    action: "CREATE",
    entity: "Demand",
    entityId: generated.map((d) => d.id).join(","),
    newData: { name, count: generated.length, recurrenceOf: sourceId },
  });
  await syncProjectHours({ projectIds: generated.map((d) => d.projectId), taskIds: generated.map((d) => d.projectTaskId) });
  contractUsageService.scheduleCheck(
    organizationId,
    generated.map((d) => ({ clientId: d.clientId, date: d.date, trigger: "demand" as const, demandId: d.id })),
  );
  demandSheetSyncService.scheduleDemandsChanged(organizationId, { clientIds: [generated[0].clientId] });
}

export async function createDemand(formData: FormData) {
  const ctx = await requirePermission("demands", "create");
  const parsed = createDemandSchema.safeParse(parseDemandForm(formData));
  if (!parsed.success) {
    return { success: false, error: "Dados inválidos", errors: parsed.error.flatten().fieldErrors };
  }

  const scope = await getDemandAnalystScope(ctx);
  if (scope && !parsed.data.analystIds.includes(scope)) {
    return { success: false, error: "Você só pode criar demandas para si mesmo" };
  }

  const { recurrence, confirmExceed, ...input } = parsed.data;
  // A repeat starts on its first matching date (e.g. "Personalizar" without the chosen date's weekday).
  const dates = recurrence ? occurrenceDates(input.date, recurrence) : [];
  if (recurrence && !confirmExceed) {
    const minutes = timeToMinutes(input.endTime) - timeToMinutes(input.startTime);
    const warning = await checkRecurrenceExceed(ctx.organizationId, input.clientId, dates, minutes, []);
    if (warning) return warning;
  }

  try {
    const entity = await demandService.create({ ...input, date: dates[0] ?? input.date }, ctx.organizationId, ctx.allowedClientIds);
    await auditService.log({ action: "CREATE", entity: "Demand", entityId: entity.id, newData: { name: entity.name } });
    await syncProjectHours({ projectIds: [entity.projectId], taskIds: [entity.projectTaskId] });
    // A new demand always re-sends the consumption email once the month is at 80%+.
    contractUsageService.scheduleCheck(ctx.organizationId, [{ clientId: entity.clientId, date: entity.date, trigger: "demand", demandId: entity.id }]);
    demandSheetSyncService.scheduleDemandsChanged(ctx.organizationId, { clientIds: [entity.clientId] });
    let created = 1;
    if (recurrence) {
      const generated = await demandRecurrenceService.startSeries(entity, recurrence);
      await afterOccurrencesGenerated(ctx.organizationId, entity.id, entity.name, generated);
      created += generated.length;
    }
    invalidateDemandTags();
    return { success: true, data: entity, created };
  } catch (error) {
    return { success: false, error: (error as Error).message };
  }
}

/**
 * Edits a demand. With "Repetir" on a single demand, it becomes the first occurrence of a new series.
 * On a demand of a series, `seriesScope: "following"` applies the edit to it and regenerates the
 * following occurrences from the (possibly new) rule — like Google Calendar's "this and following".
 */
export async function updateDemand(id: string, formData: FormData) {
  const ctx = await requirePermission("demands", "update");
  const parsed = updateDemandSchema.safeParse(parseDemandForm(formData));
  if (!parsed.success) {
    return { success: false, error: "Dados inválidos", errors: parsed.error.flatten().fieldErrors };
  }

  const scope = await getDemandAnalystScope(ctx);
  if (scope && (!(await demandHasAnalyst(id, scope)) || (parsed.data.analystIds && !parsed.data.analystIds.includes(scope)))) {
    return { success: false, error: "Você só pode editar demandas em que é analista" };
  }

  const { recurrence, confirmExceed, seriesScope, ...input } = parsed.data;
  const existing = await demandService.getById(id, ctx.organizationId, ctx.allowedClientIds);
  if (!existing) return { success: false, error: "Demanda não encontrada ou fora do seu escopo de acesso" };

  const series = existing.recurrenceId;
  const following = series && seriesScope === "following";
  // Single demand + Repetir → new series; series + "following" → replace the following ones.
  const regenerate: RecurrenceInput | undefined = !series ? recurrence : following ? recurrence : undefined;
  const followingIds = following ? await demandRecurrenceService.followingIds(series, existing.date, ctx.organizationId, id) : [];

  if (regenerate && !confirmExceed) {
    const startDate = input.date ?? toYmd(existing.date);
    const minutes = input.startTime && input.endTime ? timeToMinutes(input.endTime) - timeToMinutes(input.startTime) : existing.durationMinutes;
    const dates = occurrenceDates(startDate, regenerate).filter((d) => d > startDate.slice(0, 10));
    const warning = await checkRecurrenceExceed(ctx.organizationId, input.clientId ?? existing.clientId, [startDate.slice(0, 10), ...dates], minutes, [
      id,
      ...followingIds,
    ]);
    if (warning) return warning;
  }

  try {
    const before = await demandService.projectLinks([id, ...followingIds], ctx.organizationId);
    const clientsBefore = await demandService.clientIdsOf([id], ctx.organizationId);
    const entity = await demandService.update(id, input, ctx.organizationId, ctx.allowedClientIds);
    await auditService.log({ action: "UPDATE", entity: "Demand", entityId: id, newData: { name: entity.name, ...(following ? { seriesScope } : {}) } });

    if (following) {
      // The old series ends before this demand; its following occurrences are replaced.
      if (followingIds.length) {
        await demandService.bulkSoftDelete(followingIds, ctx.organizationId, ctx.allowedClientIds);
        await auditService.log({ action: "BULK_DELETE", entity: "Demand", entityId: followingIds.join(","), newData: { count: followingIds.length, replacedBy: id } });
        demandSheetSyncService.scheduleDemandsChanged(ctx.organizationId, { demandIds: followingIds });
      }
      await demandRecurrenceService.endSeriesBefore(series, existing.date);
      if (!regenerate) await demandRecurrenceService.detach(id);
    }

    await syncProjectHours({
      projectIds: [...before.projectIds, entity.projectId],
      taskIds: [...before.taskIds, entity.projectTaskId],
    });
    contractUsageService.scheduleCheck(ctx.organizationId, [{ clientId: entity.clientId, date: entity.date, trigger: "contract", demandId: entity.id }]);
    // A demand moved to another client changes both clients' spreadsheets.
    demandSheetSyncService.scheduleDemandsChanged(ctx.organizationId, { clientIds: [...clientsBefore, entity.clientId] });

    let created = 0;
    if (regenerate) {
      const generated = await demandRecurrenceService.startSeries(entity, regenerate);
      await afterOccurrencesGenerated(ctx.organizationId, entity.id, entity.name, generated);
      created = generated.length;
    }
    invalidateDemandTags();
    return { success: true, data: entity, created, replaced: followingIds.length };
  } catch (error) {
    return { success: false, error: (error as Error).message };
  }
}

export async function duplicateDemand(id: string) {
  const ctx = await requirePermission("demands", "create");
  const scope = await getDemandAnalystScope(ctx);

  try {
    const entity = await demandService.duplicate(id, ctx.organizationId, ctx.allowedClientIds, scope);
    await auditService.log({ action: "CREATE", entity: "Demand", entityId: entity.id, newData: { name: entity.name, duplicatedFrom: id } });
    await syncProjectHours({ projectIds: [entity.projectId], taskIds: [entity.projectTaskId] });
    // The copy adds hours to the contract just like a new demand.
    contractUsageService.scheduleCheck(ctx.organizationId, [{ clientId: entity.clientId, date: entity.date, trigger: "demand", demandId: entity.id }]);
    demandSheetSyncService.scheduleDemandsChanged(ctx.organizationId, { clientIds: [entity.clientId] });
    invalidateDemandTags();
    return { success: true, data: entity };
  } catch (error) {
    return { success: false, error: (error as Error).message };
  }
}

/** Links shown in the delete dialog before the user confirms. */
export async function getDemandDeleteImpact(ids: string[]) {
  const { organizationId, allowedClientIds } = await requirePermission("demands", "delete");
  try {
    return { success: true as const, data: await demandService.deleteImpact(ids, organizationId, allowedClientIds) };
  } catch (error) {
    return { success: false as const, error: (error as Error).message };
  }
}

/** Deletes a demand; `seriesScope: "following"` also deletes the following occurrences of its series. */
export async function deleteDemand(id: string, seriesScope: SeriesScope = "this") {
  const { organizationId, userId, allowedClientIds } = await requirePermission("demands", "delete");
  try {
    const demand = seriesScope === "following" ? await demandService.getById(id, organizationId, allowedClientIds) : null;
    const followingIds = demand?.recurrenceId ? await demandRecurrenceService.followingIds(demand.recurrenceId, demand.date, organizationId, id) : [];
    const links = await demandService.projectLinks([id, ...followingIds], organizationId);
    await demandService.softDelete(id, organizationId, allowedClientIds);
    await auditService.log({ action: "DELETE", entity: "Demand", entityId: id });
    if (demand?.recurrenceId) {
      if (followingIds.length) {
        const result = await demandService.bulkSoftDelete(followingIds, organizationId, allowedClientIds);
        if (result.deletedIds.length) {
          await auditService.log({
            action: "BULK_DELETE",
            entity: "Demand",
            entityId: result.deletedIds.join(","),
            organizationId,
            userId,
            newData: { count: result.deletedCount, seriesOf: id },
          });
        }
      }
      await demandRecurrenceService.endSeriesBefore(demand.recurrenceId, demand.date);
    }
    demandSheetSyncService.scheduleDemandsChanged(organizationId, { demandIds: [id, ...followingIds] });
    await syncProjectHours(links);
    invalidateDemandTags();
    return { success: true, deletedCount: 1 + followingIds.length };
  } catch (error) {
    return { success: false, error: (error as Error).message };
  }
}

/** Applies the same changes to every selected demand; each one is validated and saved on its own. */
export async function bulkUpdateDemands(ids: string[], input: BulkUpdateDemandInput) {
  const ctx = await requirePermission("demands", "update");
  const parsed = bulkUpdateDemandSchema.safeParse(input);
  if (!parsed.success) {
    return { success: false, error: parsed.error.issues[0]?.message ?? "Dados inválidos" };
  }

  try {
    const scope = await getDemandAnalystScope(ctx);
    const before = await demandService.projectLinks(ids, ctx.organizationId);
    const clientsBefore = await demandService.clientIdsOf(ids, ctx.organizationId);
    const result = await demandService.bulkUpdate(ids, parsed.data, ctx.organizationId, ctx.allowedClientIds, scope);
    if (result.updated.length) {
      await auditService.log({
        action: "BULK_UPDATE",
        entity: "Demand",
        entityId: result.updated.map((d) => d.id).join(","),
        organizationId: ctx.organizationId,
        userId: ctx.userId,
        newData: { count: result.updated.length, fields: Object.keys(parsed.data) },
      });
      await syncProjectHours({
        projectIds: [...before.projectIds, ...result.updated.map((d) => d.projectId)],
        taskIds: [...before.taskIds, ...result.updated.map((d) => d.projectTaskId)],
      });
      contractUsageService.scheduleCheck(
        ctx.organizationId,
        result.updated.map((d) => ({ clientId: d.clientId, date: d.date, trigger: "contract" as const, demandId: d.id })),
      );
      demandSheetSyncService.scheduleDemandsChanged(ctx.organizationId, {
        clientIds: [...clientsBefore, ...result.updated.map((d) => d.clientId)],
      });
      invalidateDemandTags();
    }
    return { success: true, updatedCount: result.updated.length, failed: result.failed };
  } catch (error) {
    return { success: false, error: (error as Error).message };
  }
}

export async function bulkDeleteDemands(ids: string[]) {
  const { organizationId, userId, allowedClientIds } = await requirePermission("demands", "delete");
  try {
    const links = await demandService.projectLinks(ids, organizationId);
    const result = await demandService.bulkSoftDelete(ids, organizationId, allowedClientIds);
    await syncProjectHours(links);
    if (result.deletedIds.length) {
      demandSheetSyncService.scheduleDemandsChanged(organizationId, { demandIds: result.deletedIds });
      await auditService.log({
        action: "BULK_DELETE",
        entity: "Demand",
        entityId: result.deletedIds.join(","),
        organizationId,
        userId,
        newData: { count: result.deletedCount },
      });
    }
    if (result.blocked.length) {
      await auditService.logBulkDeleteBlocked("Demand", result.blocked, organizationId, userId);
    }
    invalidateDemandTags();
    return {
      success: true,
      deletedCount: result.deletedCount,
      blocked: result.blocked.map((b) => ({ id: b.id, reasons: formatBlockingReferences(b.reasons) })),
    };
  } catch (error) {
    return { success: false, error: (error as Error).message };
  }
}

/**
 * Data the demand form needs beyond its catalogs: projects the user can log hours on (with a client,
 * not finished) and the logged-in user's own analyst, used as the default "Analista" of a new demand.
 */
export async function getDemandFormContext() {
  const ctx = await requirePermission("demands", "create");
  const [projects, myAnalystId] = await Promise.all([
    demandService.listLinkableProjects(ctx.organizationId, ctx.allowedClientIds),
    findLinkedAnalystId(ctx.userId),
  ]);
  return { projects: projects.map((p) => ({ ...p, clientId: p.clientId! })), myAnalystId };
}

/**
 * Everything the shared demand form needs, loaded on demand (e.g. "Apontar horas" on a project,
 * where the page doesn't preload the demand catalogs).
 */
export async function getDemandFormData() {
  await requirePermission("demands", "create");
  const [analysts, clients, requesters, departments, demandTypes, tags, context] = await Promise.all([
    listAllAnalysts(),
    listAllClients(),
    listAllRequesters(),
    listAllDepartments(),
    listAllDemandTypes(),
    listAllTags(),
    getDemandFormContext(),
  ]);
  return { catalogs: { analysts, clients, requesters, departments, demandTypes, tags }, context };
}

/**
 * Form catalogs and (optionally) the demand to edit in one round trip — Server Actions run one at a
 * time per client, so two separate calls would always queue. `withCatalogs: false` when the client
 * already has them.
 */
export async function openDemandForm(demandId: string | null, withCatalogs: boolean) {
  const [form, demand] = await Promise.all([
    withCatalogs ? getDemandFormData() : Promise.resolve(null),
    demandId ? getDemandForEdit(demandId) : Promise.resolve(null),
  ]);
  return { form, demand };
}

/** Full demand for the shared edit form (opened from a project task's "Demandas" tab). */
export async function getDemandForEdit(id: string) {
  const ctx = await requirePermission("demands", "update");
  const scope = await getDemandAnalystScope(ctx);
  const demand = await demandService.getById(id, ctx.organizationId, ctx.allowedClientIds);
  if (!demand || (scope && !demand.demandAnalysts.some(({ analyst }) => analyst.id === scope))) return null;
  return demand;
}
