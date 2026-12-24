"use server"

import { prisma } from "@/lib/prisma";
import { requirePermission } from "@/lib/rbac";
import { assertClientListScope } from "@/lib/client-scope";
import { assertBranchesOfClients } from "@/services/branch.service";
import { auditService } from "@/services/audit.service";
import { demandReportService } from "@/services/demand-report.service";
import { sendEmail } from "@/lib/mailer";
import { rateLimit } from "@/lib/rate-limiter";
import { messageTemplateService } from "@/services/message-template.service";
import { demandReportScheduleSchema } from "@/schemas/demand-report-schedule.schema";

function parse(input: unknown) {
  const parsed = demandReportScheduleSchema.safeParse(input);
  return parsed.success
    ? { data: parsed.data, error: null }
    : { data: null, error: parsed.error.issues[0]?.message ?? "Dados inválidos" };
}

export async function getReportSchedulesPageData() {
  const ctx = await requirePermission("report_schedules", "read");
  const [schedules, templates, clients, branches] = await Promise.all([
    demandReportService.list(ctx),
    messageTemplateService.listReportScheduleTemplates(ctx),
    prisma.client.findMany({
      where: { organizationId: ctx.organizationId, deletedAt: null, id: { in: ctx.allowedClientIds } },
      orderBy: { name: "asc" },
      select: { id: true, name: true, email: true, color: true },
    }),
    prisma.branch.findMany({
      where: { organizationId: ctx.organizationId, deletedAt: null, clientId: { in: ctx.allowedClientIds } },
      orderBy: { name: "asc" },
      select: { id: true, clientId: true, name: true, color: true, status: true },
    }),
  ]);
  return { schedules, templates, clients, branches };
}

export async function createReportSchedule(input: unknown) {
  const ctx = await requirePermission("report_schedules", "create");
  const { data, error } = parse(input);
  if (!data) return { success: false, error };
  try {
    await assertClientListScope(data.clientIds, ctx);
    await assertBranchesOfClients(data.branchIds ?? [], data.clientIds.length ? data.clientIds : ctx.allowedClientIds, ctx.organizationId);
    const entity = await demandReportService.create(data, ctx);
    await auditService.log({
      action: "CREATE",
      entity: "DemandReportSchedule",
      entityId: entity.id,
      newData: { name: entity.name, toEmails: entity.toEmails, ccEmails: entity.ccEmails, schedule: entity.schedule },
    });
    return { success: true, id: entity.id };
  } catch (e) {
    return { success: false, error: (e as Error).message };
  }
}

export async function updateReportSchedule(id: string, input: unknown) {
  const ctx = await requirePermission("report_schedules", "update");
  const { data, error } = parse(input);
  if (!data) return { success: false, error };
  try {
    await assertClientListScope(data.clientIds, ctx);
    await assertBranchesOfClients(data.branchIds ?? [], data.clientIds.length ? data.clientIds : ctx.allowedClientIds, ctx.organizationId);
    const entity = await demandReportService.update(id, data, ctx);
    await auditService.log({
      action: "UPDATE",
      entity: "DemandReportSchedule",
      entityId: id,
      newData: { name: entity.name, toEmails: entity.toEmails, ccEmails: entity.ccEmails, schedule: entity.schedule },
    });
    return { success: true, id };
  } catch (e) {
    return { success: false, error: (e as Error).message };
  }
}

export async function setReportScheduleActive(id: string, isActive: boolean) {
  const ctx = await requirePermission("report_schedules", "update");
  try {
    const entity = await demandReportService.setActive(id, isActive, ctx);
    await auditService.log({
      action: isActive ? "ACTIVATE" : "DEACTIVATE",
      entity: "DemandReportSchedule",
      entityId: id,
      newData: { name: entity.name },
    });
    return { success: true };
  } catch (e) {
    return { success: false, error: (e as Error).message };
  }
}

export async function deleteReportSchedule(id: string) {
  const ctx = await requirePermission("report_schedules", "delete");
  try {
    await demandReportService.remove(id, ctx);
    await auditService.log({ action: "DELETE", entity: "DemandReportSchedule", entityId: id });
    return { success: true };
  } catch (e) {
    return { success: false, error: (e as Error).message };
  }
}

/** Clients that would receive the report right now — shown before "Enviar agora". */
export async function previewReportSchedule(id: string) {
  const ctx = await requirePermission("report_schedules", "read");
  const schedule = await demandReportService.getOwned(id, ctx);
  if (!schedule) return { success: false as const, error: "Regra de envio não encontrada" };
  const { mode, periodLabel, clients } = await demandReportService.previewRun(schedule, ctx.userId);
  const allClients = mode !== "DEMANDS_PER_CLIENT";
  return {
    success: true as const,
    /** ALL_CLIENTS modes send a single email listing every client to `toEmails`. */
    allClients,
    periodLabel,
    clients: clients.map((c) => ({
      id: c.id,
      name: c.name,
      to: allClients ? schedule.toEmails : [...schedule.toEmails, ...(schedule.sendToClientEmail && c.email ? [c.email] : [])],
    })),
    to: schedule.toEmails,
    cc: schedule.ccEmails,
  };
}

/** The e-mail as it would go out now (for the first client, when it is one per client). Sends nothing. */
export async function previewReportEmail(id: string) {
  const ctx = await requirePermission("report_schedules", "read");
  if (!(await demandReportService.getOwned(id, ctx))) return { success: false as const, error: "Regra de envio não encontrada" };
  try {
    let email: { subject: string; html: string; text: string; attachments: string[] } | null = null;
    const result = await demandReportService.sample(id, ctx.userId, ctx.organizationId, {
      to: "previa@exemplo.invalid",
      deliver: async (_org, _to, subject, text, _user, options) => {
        email = { subject, text, html: options?.html ?? "", attachments: options?.attachments?.map((a) => a.filename) ?? [] };
        return "SENT";
      },
    });
    return email ? { success: true as const, email: email as { subject: string; html: string; text: string; attachments: string[] } } : { success: false as const, error: result.message };
  } catch (e) {
    return { success: false as const, error: (e as Error).message };
  }
}

/** Sends that same e-mail to the signed-in user only: no client, no copy. */
export async function sendReportTestToMe(id: string) {
  const ctx = await requirePermission("report_schedules", "execute");
  if (!(await demandReportService.getOwned(id, ctx))) return { success: false as const, error: "Regra de envio não encontrada" };
  if (!(await rateLimit(`report-test:${ctx.userId}`, 60_000, 5)).allowed) {
    return { success: false as const, error: "Muitos testes seguidos. Aguarde um minuto." };
  }
  try {
    const me = await prisma.user.findUnique({ where: { id: ctx.userId }, select: { email: true } });
    if (!me) return { success: false as const, error: "Usuário não encontrado" };
    const result = await demandReportService.sample(id, ctx.userId, ctx.organizationId, {
      to: me.email,
      deliver: (org, to, subject, text, userId, options) => sendEmail(org, to, `[TESTE] ${subject}`, text, userId, options),
    });
    return result.sent ? { success: true as const, to: me.email } : { success: false as const, error: result.message };
  } catch (e) {
    return { success: false as const, error: (e as Error).message };
  }
}

export async function runReportScheduleNow(id: string) {
  const ctx = await requirePermission("report_schedules", "execute");
  try {
    // Only the rule's creator (or an admin) can send it by hand.
    if (!(await demandReportService.getOwned(id, ctx))) throw new Error("Regra de envio não encontrada");
    const result = await demandReportService.run(id, ctx.organizationId, { manual: true, userId: ctx.userId });
    return { success: result.status === "SUCCESS" || result.status === "PARTIAL", ...result };
  } catch (e) {
    return { success: false, status: "FAILED" as const, message: (e as Error).message, sent: 0, failed: 0, skipped: 0 };
  }
}

/** Past sends of a rule, from the audit trail (one `SEND_REPORT` entry per run). */
export async function getReportScheduleHistory(id: string) {
  const ctx = await requirePermission("report_schedules", "read");
  const schedule = await demandReportService.getOwned(id, ctx);
  if (!schedule) return { success: false as const, error: "Regra de envio não encontrada" };
  const entries = await prisma.auditLog.findMany({
    where: { organizationId: ctx.organizationId, entity: "DemandReportSchedule", entityId: id, action: "SEND_REPORT" },
    orderBy: { createdAt: "desc" },
    take: 30,
    select: { id: true, createdAt: true, newData: true, user: { select: { name: true } } },
  });
  return {
    success: true as const,
    runs: entries.map((e) => {
      const data = (e.newData ?? {}) as { status?: string; message?: string; manual?: boolean };
      return {
        id: e.id,
        at: e.createdAt,
        status: data.status ?? "",
        message: data.message ?? "",
        by: data.manual ? (e.user?.name ?? "Envio manual") : "Agendamento",
      };
    }),
  };
}
