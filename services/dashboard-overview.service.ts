import { addBranchUsage, type ClientBranchUsage } from "@/lib/client-branch-split";
import { Prisma } from "@/generated/prisma/client";
import { prisma } from "@/lib/prisma";
import { periodKey, round2 } from "@/lib/contract-usage";
import { shortMonthLabel, type Month } from "@/lib/finance";
import { periodToDateRange } from "@/lib/period";

type Num = number | bigint | string | null;
const n = (value: Num | undefined) => (value == null ? 0 : Number(value));

const SCHEDULE_LABELS: Record<string, string> = {
  NONE: "Sem agendamento",
  EVERY_3H: "A cada 3h",
  EVERY_6H: "A cada 6h",
  EVERY_12H: "A cada 12h",
  DAILY: "Diário",
  WEEKLY: "Semanal",
  MONTHLY: "Mensal",
};
const BACKUP_LABELS: Record<string, string> = { DONE: "Último: concluído", ERROR: "Último: erro", RUNNING: "Em execução" };
const PRIORITY_LABELS: Record<string, string> = { LOW: "Baixa", MEDIUM: "Média", HIGH: "Alta", URGENT: "Urgente" };
const PRIORITY_COLORS: Record<string, string> = { LOW: "#22c55e", MEDIUM: "#3b82f6", HIGH: "#f97316", URGENT: "#ef4444" };
const OTHERS_COLOR = "#9ca3af";
const MAX_CLIENT_SERIES = 6;

export type NamedColored = { name: string; value: number; color: string };

export type ClientsInsights = {
  newClientsByMonth: { month: string; value: number }[];
  statusByMonthTotal: number;
  tbcsByClient: (NamedColored & { clientId: string })[];
  tbcLicense: { name: string; value: number }[];
  filtersLastBackup: { name: string; value: number }[];
  filtersBySchedule: { name: string; value: number }[];
};

export type DemandsInsights = {
  months: string[];
  monthly: { month: string; demandas: number; horas: number }[];
  /** One row per month, one key per series id in `clientSeries`, plus `month`. */
  hoursByClientMonthly: Record<string, string | number>[];
  clientSeries: { key: string; name: string; color: string }[];
  /** Same months as `hoursByClientMonthly`: demand figures per client and branch. */
  branchUsageByMonth: ClientBranchUsage[];
  backlogByPriority: NamedColored[];
  hoursByType: NamedColored[];
  hoursByTag: NamedColored[];
  extraHoursMonthly: { month: string; horas: number }[];
};

export const dashboardOverviewService = {
  async getClients(organizationId: string, allowedClientIds: string[]): Promise<ClientsInsights> {
    const since = new Date();
    since.setUTCMonth(since.getUTCMonth() - 11, 1);
    since.setUTCHours(0, 0, 0, 0);

    const [newClients, tbcs, licenses, lastBackup, schedules, clients] = await Promise.all([
      prisma.client.findMany({ where: { organizationId, deletedAt: null, id: { in: allowedClientIds }, createdAt: { gte: since } }, select: { createdAt: true } }),
      prisma.tbc.groupBy({ by: ["clientId"], where: { organizationId, deletedAt: null, status: true, clientId: { in: allowedClientIds } }, _count: true }),
      prisma.tbc.groupBy({ by: ["notRequiredLicense"], where: { organizationId, deletedAt: null, status: true, clientId: { in: allowedClientIds } }, _count: true }),
      prisma.filter.groupBy({ by: ["lastBackupStatus"], where: { organizationId, deletedAt: null, status: true, clientId: { in: allowedClientIds } }, _count: true }),
      prisma.filter.groupBy({ by: ["schedule"], where: { organizationId, deletedAt: null, status: true, clientId: { in: allowedClientIds } }, _count: true }),
      prisma.client.findMany({ where: { organizationId, id: { in: allowedClientIds } }, select: { id: true, name: true, color: true } }),
    ]);
    const clientById = new Map(clients.map((c) => [c.id, c]));

    const buckets = new Map<string, number>();
    for (let i = 0; i < 12; i++) {
      const d = new Date(Date.UTC(since.getUTCFullYear(), since.getUTCMonth() + i, 1));
      buckets.set(periodKey({ year: d.getUTCFullYear(), month: d.getUTCMonth() + 1 }), 0);
    }
    for (const c of newClients) {
      const key = periodKey({ year: c.createdAt.getUTCFullYear(), month: c.createdAt.getUTCMonth() + 1 });
      if (buckets.has(key)) buckets.set(key, (buckets.get(key) ?? 0) + 1);
    }

    return {
      newClientsByMonth: [...buckets].map(([key, value]) => ({ month: shortMonthLabel(key), value })),
      statusByMonthTotal: newClients.length,
      tbcsByClient: tbcs
        .map((t) => ({ clientId: t.clientId, name: clientById.get(t.clientId)?.name ?? "—", color: clientById.get(t.clientId)?.color ?? "#6b7280", value: t._count }))
        .sort((a, b) => b.value - a.value)
        .slice(0, 12),
      tbcLicense: licenses.map((l) => ({ name: l.notRequiredLicense ? "Sem licença" : "Com licença", value: l._count })),
      filtersLastBackup: lastBackup.map((f) => ({ name: f.lastBackupStatus ? (BACKUP_LABELS[f.lastBackupStatus] ?? f.lastBackupStatus) : "Nunca executado", value: f._count })),
      filtersBySchedule: schedules.map((s) => ({ name: SCHEDULE_LABELS[s.schedule] ?? s.schedule, value: s._count })).sort((a, b) => b.value - a.value),
    };
  },

  /** `months` = the months to chart (a selected month, a whole year, or the trailing 12 months). */
  async getDemands(organizationId: string, allowedClientIds: string[], months: Month[]): Promise<DemandsInsights> {
    const first = periodToDateRange(months[0])!;
    const last = periodToDateRange(months[months.length - 1])!;
    const range = { gte: first.gte, lt: last.lt };
    const keys = months.map(periodKey);
    const scope = Prisma.sql`d.organization_id = ${organizationId} AND d.deleted_at IS NULL AND d.client_id = ANY(${allowedClientIds}::text[]) AND d.date >= ${range.gte} AND d.date < ${range.lt}`;

    const [perClientMonth, byType, byTag, backlog, extras, clients] = await Promise.all([
      prisma.$queryRaw<{ ym: string; cid: string; bid: string | null; cnt: Num; mins: Num }[]>(Prisma.sql`
        SELECT to_char(d.date, 'YYYY-MM') AS ym, d.client_id AS cid, d.branch_id AS bid, COUNT(*) AS cnt, COALESCE(SUM(d.duration_minutes), 0) AS mins
        FROM demands d WHERE ${scope} GROUP BY 1, 2, 3`),
      prisma.$queryRaw<{ name: string; color: string; mins: Num }[]>(Prisma.sql`
        SELECT t.name AS name, t.color AS color, COALESCE(SUM(d.duration_minutes), 0) AS mins
        FROM demands d JOIN demand_demand_types l ON l.demand_id = d.id JOIN demand_types t ON t.id = l.demand_type_id
        WHERE ${scope} GROUP BY t.id, t.name, t.color ORDER BY mins DESC LIMIT 10`),
      prisma.$queryRaw<{ name: string; color: string; mins: Num }[]>(Prisma.sql`
        SELECT t.name AS name, t.color AS color, COALESCE(SUM(d.duration_minutes), 0) AS mins
        FROM demands d JOIN demand_tags l ON l.demand_id = d.id JOIN tags t ON t.id = l.tag_id
        WHERE ${scope} GROUP BY t.id, t.name, t.color ORDER BY mins DESC LIMIT 10`),
      prisma.demand.groupBy({
        by: ["priority"],
        where: { organizationId, deletedAt: null, clientId: { in: allowedClientIds }, status: { in: ["PENDING", "IN_PROGRESS"] } },
        _count: true,
      }),
      prisma.contractExtraHours.groupBy({
        by: ["period"],
        where: { period: { in: keys }, contract: { clientId: { in: allowedClientIds }, client: { organizationId } } },
        _sum: { hours: true },
      }),
      prisma.client.findMany({ where: { organizationId, id: { in: allowedClientIds } }, select: { id: true, name: true, color: true } }),
    ]);
    const clientById = new Map(clients.map((c) => [c.id, c]));

    const totalByClient = new Map<string, number>();
    for (const r of perClientMonth) totalByClient.set(r.cid, (totalByClient.get(r.cid) ?? 0) + n(r.mins));
    const top = [...totalByClient].sort((a, b) => b[1] - a[1]).slice(0, MAX_CLIENT_SERIES).map(([id]) => id);
    const topSet = new Set(top);
    const hasOthers = totalByClient.size > top.length;

    const monthly = keys.map((key) => {
      const rows = perClientMonth.filter((r) => r.ym === key);
      return { month: shortMonthLabel(key), demandas: rows.reduce((s, r) => s + n(r.cnt), 0), horas: round2(rows.reduce((s, r) => s + n(r.mins), 0) / 60) };
    });
    const hoursByClientMonthly = keys.map((key) => {
      const row: Record<string, string | number> = { month: shortMonthLabel(key) };
      for (const id of top) row[id] = 0;
      if (hasOthers) row.others = 0;
      for (const r of perClientMonth.filter((x) => x.ym === key)) {
        const target = topSet.has(r.cid) ? r.cid : "others";
        row[target] = Number(row[target] ?? 0) + n(r.mins) / 60;
      }
      for (const id of Object.keys(row)) if (id !== "month") row[id] = round2(Number(row[id]));
      return row;
    });

    const extraByPeriod = new Map(extras.map((e) => [e.period, e._sum.hours ?? 0]));
    const toHours = (r: { name: string; color: string; mins: Num }): NamedColored => ({ name: r.name, color: r.color, value: round2(n(r.mins) / 60) });

    return {
      months: keys.map(shortMonthLabel),
      monthly,
      hoursByClientMonthly,
      branchUsageByMonth: keys.map((key) => {
        const usage: ClientBranchUsage = {};
        for (const r of perClientMonth) if (r.ym === key) addBranchUsage(usage, r.cid, r.bid, n(r.mins), n(r.cnt));
        return usage;
      }),
      clientSeries: [
        ...top.map((id) => ({ key: id, name: clientById.get(id)?.name ?? "—", color: clientById.get(id)?.color ?? "#6b7280" })),
        ...(hasOthers ? [{ key: "others", name: "Outros clientes", color: OTHERS_COLOR }] : []),
      ],
      backlogByPriority: (["URGENT", "HIGH", "MEDIUM", "LOW"] as const).map((p) => ({
        name: PRIORITY_LABELS[p],
        color: PRIORITY_COLORS[p],
        value: backlog.find((b) => b.priority === p)?._count ?? 0,
      })),
      hoursByType: byType.map(toHours),
      hoursByTag: byTag.map(toHours),
      extraHoursMonthly: keys.map((key) => ({ month: shortMonthLabel(key), horas: round2(extraByPeriod.get(key) ?? 0) })),
    };
  },
};

