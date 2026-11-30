import { after } from "next/server";
import { prisma } from "@/lib/prisma";
import { mapWithConcurrency } from "@/lib/concurrency";
import { demandMinutesByAnalyst, demandMinutesByAnalystTotal } from "@/services/demand-analyst-hours.service";
import { logger } from "@/lib/logger";
import { sendEmail, type EmailSendStatus } from "@/lib/mailer";
import { periodToDateRange } from "@/lib/period";
import {
  CONTRACT_ATTENTION_PERCENT,
  formatMonthLabel,
  sumMinutesByClient,
  monthOf,
  pendingThresholds,
  periodKey,
  periodKeysInRange,
  round2,
  usageLevel,
  usagePercent,
  type UsageLevel,
} from "@/lib/contract-usage";
import { buildContractUsageThresholdNotification } from "@/lib/notification-types";
import { notificationService } from "@/services/notification.service";
import { messageRenderService } from "@/services/message-render.service";
import { buildContractUsageVars, buildDemandVars, buildGeneralVars } from "@/lib/message-templates/vars-builder";

type Month = { year: number; month: number };

export type ClientMonthlyUsage = {
  clientId: string;
  clientName: string;
  clientColor: string;
  clientEmail: string | null;
  /** Hours available in the month: `baseHours` + `extraHours`. */
  contractedHours: number;
  /** Monthly allowance of the contracts (ClientContract.contractedHours). */
  baseHours: number;
  /** Extra hours bought for this month only (ContractExtraHours). */
  extraHours: number;
  /** All demand hours of the client in the month (= demandHours + projectHours). */
  usedHours: number;
  /** Demands not linked to a project ("avulsas"). */
  demandHours: number;
  /** Demands linked to a project (Gestão de Projetos "apontar horas"). */
  projectHours: number;
  percent: number;
  level: UsageLevel;
  notifyClient: boolean;
  contractIds: string[];
  /** Demands launched for the client in the month. */
  demandsCount: number;
};

/**
 * Monthly consumption per client: `contractedHours` is a monthly allowance, summed across every
 * contract in force during the month (not CANCELLED/SUSPENDED, validity overlapping the month — so
 * retroactive demands of a since-EXPIRED contract still count). Demands have no contract FK, so
 * usage is the client's demand time inside the month, same scoping the dashboard ranking uses.
 * Project hours are demands too (linked via Demand.projectId), so they're counted once.
 * Extra hours launched for the month (ContractExtraHours) add to the allowance of that month only.
 */
async function getMonthlyUsage(organizationId: string, month: Month, clientIds?: string[]): Promise<ClientMonthlyUsage[]> {
  const range = periodToDateRange(month)!;
  const contracts = await prisma.clientContract.findMany({
    where: {
      status: { notIn: ["CANCELLED", "SUSPENDED"] },
      startDate: { lt: range.lt },
      OR: [{ endDate: null }, { endDate: { gte: range.gte } }],
      client: { organizationId, deletedAt: null },
      ...(clientIds ? { clientId: { in: clientIds } } : {}),
    },
    select: {
      id: true,
      clientId: true,
      contractedHours: true,
      notifyClient: true,
      client: { select: { name: true, color: true, email: true } },
      extraHours: { where: { period: periodKey(month) }, select: { hours: true } },
    },
  });
  if (contracts.length === 0) return [];

  const contractClientIds = [...new Set(contracts.map((c) => c.clientId))];
  // Demands linked to a project (Gestão de Projetos) are already in the totals — the second query
  // only breaks that share out for display ("Avulsas Xh · Projetos Yh"), never adds to it.
  const [minutesByClient, projectMinutesByClient] = await Promise.all([
    prisma.demand.groupBy({
      by: ["clientId"],
      where: { deletedAt: null, organizationId, clientId: { in: contractClientIds }, date: range },
      _sum: { durationMinutes: true },
      _count: { _all: true },
    }),
    prisma.demand.groupBy({
      by: ["clientId"],
      where: { deletedAt: null, organizationId, clientId: { in: contractClientIds }, date: range, projectId: { not: null } },
      _sum: { durationMinutes: true },
    }),
  ]);
  const minutesByClientId = sumMinutesByClient(
    minutesByClient.map((d) => ({ clientId: d.clientId, minutes: d._sum.durationMinutes || 0 })),
    projectMinutesByClient.map((d) => ({ clientId: d.clientId, minutes: d._sum.durationMinutes || 0 }))
  );
  const demandsCountByClientId = new Map(minutesByClient.map((d) => [d.clientId, d._count._all]));

  const byClient = new Map<string, ClientMonthlyUsage>();
  for (const contract of contracts) {
    const minutes = minutesByClientId.get(contract.clientId);
    const entry = byClient.get(contract.clientId) ?? {
      clientId: contract.clientId,
      clientName: contract.client.name,
      clientColor: contract.client.color,
      clientEmail: contract.client.email?.trim() || null,
      contractedHours: 0,
      baseHours: 0,
      extraHours: 0,
      usedHours: round2((minutes?.totalMinutes ?? 0) / 60),
      demandHours: round2(((minutes?.totalMinutes ?? 0) - (minutes?.projectMinutes ?? 0)) / 60),
      projectHours: round2((minutes?.projectMinutes ?? 0) / 60),
      percent: 0,
      level: "ok" as UsageLevel,
      notifyClient: false,
      contractIds: [],
      demandsCount: demandsCountByClientId.get(contract.clientId) ?? 0,
    };
    const extra = contract.extraHours.reduce((sum, e) => sum + e.hours, 0);
    entry.baseHours = round2(entry.baseHours + contract.contractedHours);
    entry.extraHours = round2(entry.extraHours + extra);
    entry.contractedHours = round2(entry.baseHours + entry.extraHours);
    entry.notifyClient ||= contract.notifyClient;
    entry.contractIds.push(contract.id);
    byClient.set(contract.clientId, entry);
  }

  return [...byClient.values()].map((u) => {
    const percent = usagePercent(u.usedHours, u.contractedHours);
    return { ...u, percent, level: usageLevel(percent) };
  });
}

/**
 * Extra hours (ContractExtraHours) per client launched for the months of `range` — or of the current
 * month without one, matching the monthly allowance figure they're added to. Contracts CANCELLED or
 * SUSPENDED don't count, same rule as getMonthlyUsage.
 */
async function getExtraHoursByClient(
  organizationId: string,
  clientIds: string[],
  range?: { gte: Date; lt: Date }
): Promise<Map<string, number>> {
  if (clientIds.length === 0) return new Map();
  const periods = range ? periodKeysInRange(range) : [periodKey(monthOf(new Date()))];
  const rows = await prisma.contractExtraHours.findMany({
    where: {
      period: { in: periods },
      contract: { clientId: { in: clientIds }, status: { notIn: ["CANCELLED", "SUSPENDED"] }, client: { organizationId } },
    },
    select: { hours: true, contract: { select: { clientId: true } } },
  });
  const result = new Map<string, number>();
  for (const row of rows) result.set(row.contract.clientId, round2((result.get(row.contract.clientId) ?? 0) + row.hours));
  return result;
}

export type UsageExceed = {
  /** "2026-12" */
  period: string;
  label: string;
  contractedHours: number;
  /** Hours already launched for the client in the month (without the demands being replaced). */
  currentHours: number;
  /** Hours of the demands being saved in the month. */
  newHours: number;
  totalHours: number;
  excessHours: number;
};

/**
 * Months where the client's demand hours would reach/pass the contract once `occurrences` are saved
 * ("Repetir demanda" warning). `excludeDemandIds` are demands the save replaces (the edited demand,
 * the regenerated following ones) — their hours leave the month. Months without a contract in force
 * are not reported.
 */
async function projectUsage(
  organizationId: string,
  clientId: string,
  occurrences: { date: string; minutes: number }[],
  excludeDemandIds: string[] = []
): Promise<UsageExceed[]> {
  const newMinutes = new Map<string, number>();
  for (const o of occurrences) {
    const key = o.date.slice(0, 7);
    newMinutes.set(key, (newMinutes.get(key) ?? 0) + o.minutes);
  }
  const removedMinutes = new Map<string, number>();
  if (excludeDemandIds.length) {
    const removed = await prisma.demand.findMany({
      where: { id: { in: excludeDemandIds }, organizationId, clientId, deletedAt: null },
      select: { date: true, durationMinutes: true },
    });
    for (const d of removed) {
      const key = periodKey(monthOf(d.date));
      removedMinutes.set(key, (removedMinutes.get(key) ?? 0) + d.durationMinutes);
    }
  }

  const months = [...newMinutes.keys()].sort();
  const usages = await Promise.all(
    months.map((key) => {
      const [year, month] = key.split("-").map(Number);
      return getMonthlyUsage(organizationId, { year, month }, [clientId]);
    })
  );

  const result: UsageExceed[] = [];
  months.forEach((key, i) => {
    const usage = usages[i].find((u) => u.clientId === clientId);
    if (!usage || usage.contractedHours <= 0) return;
    const currentHours = round2(Math.max(0, usage.usedHours - (removedMinutes.get(key) ?? 0) / 60));
    const newHours = round2((newMinutes.get(key) ?? 0) / 60);
    const totalHours = round2(currentHours + newHours);
    if (totalHours < usage.contractedHours) return;
    const [year, month] = key.split("-").map(Number);
    result.push({
      period: key,
      label: formatMonthLabel({ year, month }),
      contractedHours: usage.contractedHours,
      currentHours,
      newHours,
      totalHours,
      excessHours: round2(totalHours - usage.contractedHours),
    });
  });
  return result;
}

export type UsageCheckTrigger = "demand" | "contract" | "manual";

export type UsageNotifyResult = {
  /** NO_CONTRACT: no contract in force this month; NO_RECIPIENT: no client/alert email configured;
   *  NOT_DUE: nothing to send for this trigger (below 80% / no new threshold). */
  status: EmailSendStatus | "NO_CONTRACT" | "NO_RECIPIENT" | "NOT_DUE";
  to?: string;
  cc?: string[];
  percent?: number;
};

/** Email recipients: the client (when the contract opts in and it has an email) with the
 *  contract-alert address in CC — otherwise just the contract-alert address. */
async function resolveRecipients(organizationId: string, usage: ClientMonthlyUsage) {
  const settings = await prisma.emailSettings.findUnique({ where: { organizationId }, select: { contractAlertEmail: true } });
  const alertEmail = settings?.contractAlertEmail?.trim() || null;
  const clientEmail = usage.notifyClient ? usage.clientEmail : null;
  const to = clientEmail ?? alertEmail;
  const cc =
    clientEmail && alertEmail && alertEmail.toLowerCase() !== clientEmail.toLowerCase() ? [alertEmail] : undefined;
  return { to, cc, sentToClient: !!clientEmail };
}

async function sendUsageEmail(
  organizationId: string,
  usage: ClientMonthlyUsage,
  month: Month,
  demandId?: string
): Promise<UsageNotifyResult> {
  const { to, cc, sentToClient } = await resolveRecipients(organizationId, usage);
  if (!to) return { status: "NO_RECIPIENT", percent: usage.percent };

  const [client, contracts, demand, minutesByAnalyst] = await Promise.all([
    prisma.client.findUniqueOrThrow({
      where: { id: usage.clientId },
      select: { name: true, legalName: true, document: true, email: true, phone: true, responsible: true, site: true, linkCrm: true },
    }),
    prisma.clientContract.findMany({
      where: { id: { in: usage.contractIds } },
      select: { startDate: true, endDate: true, status: true, notes: true },
    }),
    demandId
      ? prisma.demand.findFirst({
          where: { id: demandId, organizationId, clientId: usage.clientId, deletedAt: null },
          select: {
            name: true,
            description: true,
            date: true,
            startTime: true,
            endTime: true,
            durationMinutes: true,
            status: true,
            priority: true,
            demandDemandTypes: { select: { demandType: { select: { name: true } } }, orderBy: { demandType: { name: "asc" } } },
            demandDepartments: { select: { department: { select: { name: true } } }, orderBy: { department: { name: "asc" } } },
            demandAnalysts: { select: { analyst: { select: { name: true, email: true } } }, orderBy: { analyst: { name: "asc" } } },
            demandRequesters: { select: { requester: { select: { name: true, email: true } } }, orderBy: { requester: { name: "asc" } } },
          },
        })
      : null,
    demandMinutesByAnalystTotal({ deletedAt: null, organizationId, clientId: usage.clientId, date: periodToDateRange(month)! }),
  ]);
  const analysts = await prisma.analyst.findMany({
    where: { id: { in: minutesByAnalyst.map((m) => m.analystId) } },
    select: { id: true, hourlyRate: true },
  });
  const rateByAnalystId = new Map(analysts.map((a) => [a.id, a.hourlyRate]));
  const analystUsage = minutesByAnalyst.map((m) => ({
    hours: m.minutes / 60,
    hourlyRate: rateByAnalystId.get(m.analystId) ?? null,
  }));

  const vars = {
    ...buildGeneralVars({ recipientName: sentToClient ? client.responsible || client.name : client.name, recipientEmail: to }),
    ...buildContractUsageVars({
      client,
      usedHours: usage.usedHours,
      contractedHours: usage.contractedHours,
      baseHours: usage.baseHours,
      extraHours: usage.extraHours,
      percent: usage.percent,
      level: usage.level,
      periodLabel: formatMonthLabel(month),
      demandsCount: usage.demandsCount,
      contracts,
      analystUsage,
    }),
    ...buildDemandVars(demand),
  };
  const email = await messageRenderService.renderEmail(organizationId, "CONTRACT_USAGE", vars);
  const status = await sendEmail(organizationId, to, email.subject, email.text, undefined, { cc, html: email.html });
  return { status, to, cc, percent: usage.percent };
}

/**
 * Evaluates a client's consumption for one month and notifies:
 * - Bell (in-app, users linked to the client): only when a NEW threshold (80/85/90/95/100%) is
 *   reached in the month — recorded in `contract_usage_alerts`, one alert for the highest of them.
 * - Email (template CONTRACT_USAGE): `demand` → every time the month is at 80%+ (each new demand
 *   re-sends the current "X% de 100%"); `contract` → only with a new threshold; `manual` → always,
 *   whatever the percentage.
 */
async function checkAndNotify(
  organizationId: string,
  clientId: string,
  month: Month,
  trigger: UsageCheckTrigger,
  /** The demand that triggered the check — fills the "Demanda lançada" variables. */
  demandId?: string
): Promise<UsageNotifyResult> {
  const [usage] = await getMonthlyUsage(organizationId, month, [clientId]);
  if (!usage || usage.contractedHours <= 0) return { status: "NO_CONTRACT" };

  const period = periodKey(month);
  let newThreshold: number | null = null;
  const existing = await prisma.contractUsageAlert.findMany({ where: { clientId, period }, select: { threshold: true } });
  const pending = pendingThresholds(usage.percent, existing.map((e) => e.threshold));
  if (pending.length > 0) {
    // skipDuplicates + only the rows actually inserted: a concurrent check of the same client/month
    // can't notify the same threshold twice.
    const inserted = await prisma.contractUsageAlert.createManyAndReturn({
      data: pending.map((threshold) => ({
        organizationId,
        clientId,
        period,
        threshold,
        usedHours: usage.usedHours,
        contractedHours: usage.contractedHours,
      })),
      skipDuplicates: true,
      select: { threshold: true },
    });
    if (inserted.length > 0) newThreshold = Math.max(...inserted.map((r) => r.threshold));
  }

  if (newThreshold !== null) {
    await notificationService.broadcastToClientUsers(
      organizationId,
      clientId,
      buildContractUsageThresholdNotification({
        clientId,
        clientName: usage.clientName,
        threshold: newThreshold,
        percent: usage.percent,
        usedHours: usage.usedHours,
        contractedHours: usage.contractedHours,
        baseHours: usage.baseHours,
        extraHours: usage.extraHours,
        period,
        periodLabel: formatMonthLabel(month),
      })
    );
  }

  const shouldEmail =
    trigger === "manual" ||
    (trigger === "demand" && usage.percent >= CONTRACT_ATTENTION_PERCENT) ||
    newThreshold !== null;
  if (!shouldEmail) return { status: "NOT_DUE", percent: usage.percent };

  return sendUsageEmail(organizationId, usage, month, demandId);
}

export type UsageCheckItem = { clientId: string; date: Date; trigger: UsageCheckTrigger; demandId?: string };

/** Runs `checkAndNotify` once per distinct (client, month) — so an import sends one email per
 *  client/month, not one per row. Errors are logged, never thrown, so a mail/notification failure
 *  can't break the mutation that triggered the check. */
async function checkMany(organizationId: string, items: UsageCheckItem[]): Promise<void> {
  const unique = new Map<string, UsageCheckItem & { month: Month }>();
  for (const item of items) {
    const month = monthOf(item.date);
    const key = `${item.clientId}:${periodKey(month)}`;
    if (!unique.has(key)) unique.set(key, { ...item, month });
  }
  // Distinct (client, month) pairs are independent — checked a few at a time instead of serially.
  await mapWithConcurrency([...unique.values()], 4, async ({ clientId, month, trigger, demandId }) => {
    try {
      await checkAndNotify(organizationId, clientId, month, trigger, demandId);
    } catch (error) {
      logger.error("Falha ao verificar consumo de horas do contrato", {
        organizationId,
        clientId,
        period: periodKey(month),
        error: (error as Error).message,
      });
    }
  });
}

/**
 * ALL_CLIENTS consumption email (report schedules): each client's consumption of the month with the
 * same per-client variables as the automatic email (sorted by client name). Clients without a
 * contract in force in the month are left out, like on the contracts dashboard.
 */
async function getAllClientsUsageVars(organizationId: string, month: Month, clientIds?: string[]) {
  const usage = (await getMonthlyUsage(organizationId, month, clientIds)).sort((a, b) =>
    a.clientName.localeCompare(b.clientName, "pt-BR")
  );
  if (usage.length === 0) return { usage, clients: [] as ReturnType<typeof buildContractUsageVars>[] };

  const ids = usage.map((u) => u.clientId);
  const [clients, contracts, minutesByAnalyst] = await Promise.all([
    prisma.client.findMany({
      where: { id: { in: ids } },
      select: { id: true, name: true, legalName: true, document: true, email: true, phone: true, responsible: true, site: true, linkCrm: true },
    }),
    prisma.clientContract.findMany({
      where: { id: { in: usage.flatMap((u) => u.contractIds) } },
      select: { clientId: true, startDate: true, endDate: true, status: true, notes: true },
    }),
    demandMinutesByAnalyst({ deletedAt: null, organizationId, clientId: { in: ids }, date: periodToDateRange(month)! }),
  ]);
  const analysts = await prisma.analyst.findMany({
    where: { id: { in: [...new Set(minutesByAnalyst.map((m) => m.analystId))] } },
    select: { id: true, hourlyRate: true },
  });
  const rateByAnalystId = new Map(analysts.map((a) => [a.id, a.hourlyRate]));
  const clientById = new Map(clients.map((c) => [c.id, c]));
  const periodLabel = formatMonthLabel(month);

  return {
    usage,
    clients: usage.map((u) =>
      buildContractUsageVars({
        client: clientById.get(u.clientId) ?? { name: u.clientName },
        usedHours: u.usedHours,
        contractedHours: u.contractedHours,
        baseHours: u.baseHours,
        extraHours: u.extraHours,
        percent: u.percent,
        level: u.level,
        periodLabel,
        demandsCount: u.demandsCount,
        contracts: contracts.filter((c) => c.clientId === u.clientId),
        analystUsage: minutesByAnalyst
          .filter((m) => m.clientId === u.clientId)
          .map((m) => ({ hours: m.minutes / 60, hourlyRate: rateByAnalystId.get(m.analystId) ?? null })),
      })
    ),
  };
}

export const contractUsageService = {
  getMonthlyUsage,
  projectUsage,
  getAllClientsUsageVars,
  getExtraHoursByClient,
  checkAndNotify,
  checkMany,

  /** Schedules the check to run after the response is sent (next/server `after`), so server
   *  actions don't wait on SMTP. */
  scheduleCheck(organizationId: string, items: UsageCheckItem[]) {
    if (items.length === 0) return;
    after(() => checkMany(organizationId, items));
  },
};
