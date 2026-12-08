import { startOfAppDay } from "@/lib/app-time"
import { countByMonth } from "@/lib/client-timeline-chart"
import { periodKey } from "@/lib/contract-usage"
import { periodToDateRange } from "@/lib/period"
import { prisma } from "@/lib/prisma"
import { trailingMonths } from "@/services/client-dashboard.service"

/**
 * Everything that happened with a client, newest first. Each source is read only when the person has
 * the grant that owns it, and only what identifies the event is returned (audit entries never carry
 * the old/new values).
 */

export const TIMELINE_TYPES = ["note", "demand", "error", "triage", "spike", "backup", "audit", "meeting"] as const
export type TimelineType = (typeof TIMELINE_TYPES)[number]

export type TimelineItem = {
  id: string
  type: TimelineType
  at: string
  title: string
  detail: string | null
  author: string | null
  tone: "good" | "bad" | "warn" | "neutral"
  href: string | null
}

export type TimelineCursor = { at: string; ids: string[] }

export type TimelineAccess = {
  types: ReadonlySet<TimelineType>
  /** Analyst whose demands may be seen; `null` = all. */
  analystScope: string | null
}

const PAGE = 30
const DEMAND_STATUS: Record<string, string> = {
  PENDING: "Pendente",
  IN_PROGRESS: "Em andamento",
  COMPLETED: "Concluída",
  CANCELLED: "Cancelada",
}
const ERROR_STATUS: Record<string, string> = {
  NEW: "Novo",
  ANALYSING: "Em análise",
  RESOLVED: "Resolvido",
  IGNORED: "Ignorado",
}
const AUDIT_ACTION: Record<string, string> = {
  CREATE: "Criou",
  UPDATE: "Alterou",
  DELETE: "Excluiu",
  RESTORE: "Restaurou",
  TEST_CONNECTION: "Testou a conexão de",
}
const AUDIT_ENTITY: Record<string, string> = {
  Client: "cliente",
  Tbc: "TBC",
  Filter: "filtro de backup",
  ClientContract: "contrato",
}

/** Which instants a source is asked for, and how many rows (all of them when `take` is empty). */
type Window = { when: { lte?: Date; gte?: Date } | undefined; take: number | undefined }
type Source = (
  organizationId: string,
  clientId: string,
  window: Window,
  access: TimelineAccess
) => Promise<TimelineItem[]>

const item = (
  type: TimelineType,
  id: string,
  at: Date,
  values: Partial<TimelineItem> & { title: string }
): TimelineItem => ({
  id: `${type}:${id}`,
  type,
  at: at.toISOString(),
  detail: null,
  author: null,
  tone: "neutral",
  href: null,
  ...values,
})

const typesFor = (access: TimelineAccess, only: TimelineType | null) =>
  TIMELINE_TYPES.filter((type) => access.types.has(type) && (!only || only === type))

const SOURCES: Record<TimelineType, Source> = {
  async note(organizationId, clientId, { when, take }) {
    const rows = await prisma.clientNote.findMany({
      where: { organizationId, clientId, deletedAt: null, occurredAt: when },
      orderBy: { occurredAt: "desc" },
      take,
    })
    return rows.map((n) => item("note", n.id, n.occurredAt, { title: "Anotação", detail: n.body, author: n.userName }))
  },

  async demand(organizationId, clientId, { when, take }, { analystScope }) {
    const rows = await prisma.demand.findMany({
      where: {
        organizationId,
        clientId,
        deletedAt: null,
        createdAt: when,
        ...(analystScope ? { demandAnalysts: { some: { analystId: analystScope } } } : {}),
      },
      select: { id: true, name: true, status: true, createdAt: true },
      orderBy: { createdAt: "desc" },
      take,
    })
    return rows.map((d) =>
      item("demand", d.id, d.createdAt, {
        title: `Demanda: ${d.name}`,
        detail: DEMAND_STATUS[d.status] ?? d.status,
        tone: d.status === "COMPLETED" ? "good" : "neutral",
      })
    )
  },

  async error(organizationId, clientId, { when, take }) {
    const rows = await prisma.rubeusErrorGroup.findMany({
      where: { organizationId, clientId, firstSeenAt: when },
      orderBy: { firstSeenAt: "desc" },
      take,
    })
    return rows.map((g) =>
      item("error", g.id, g.firstSeenAt, {
        title: "Erro novo na Rubeus",
        detail: g.title,
        tone: "bad",
        href: `/registry/clients/${clientId}?tab=errors`,
      })
    )
  },

  async triage(organizationId, clientId, { when, take }) {
    const rows = await prisma.rubeusErrorGroupEvent.findMany({
      where: { group: { organizationId, clientId }, createdAt: when },
      include: { group: { select: { title: true } } },
      orderBy: { createdAt: "desc" },
      take,
    })
    return rows.map((e) =>
      item("triage", e.id, e.createdAt, {
        title: `Erro marcado como ${ERROR_STATUS[e.toStatus]}`,
        detail: e.note ? `${e.group.title}\n${e.note}` : e.group.title,
        author: e.userName ?? "Automático",
        tone: e.toStatus === "RESOLVED" ? "good" : e.toStatus === "NEW" ? "bad" : "warn",
        href: `/registry/clients/${clientId}?tab=errors`,
      })
    )
  },

  async spike(organizationId, clientId, { when, take }) {
    const rows = await prisma.clientErrorAlert.findMany({
      where: { organizationId, clientId, createdAt: when },
      orderBy: { createdAt: "desc" },
      take,
    })
    return rows.map((a) =>
      item("spike", a.id, a.createdAt, {
        title: "Pico de erros na Rubeus",
        detail: `${a.errors} erros em ${a.day.split("-").reverse().join("/")} (média ${a.average.toLocaleString("pt-BR")})`,
        tone: "bad",
      })
    )
  },

  async backup(organizationId, clientId, { when, take }) {
    const rows = await prisma.backupRun.findMany({
      where: { organizationId, filter: { clientId }, startedAt: when },
      select: {
        id: true,
        status: true,
        errorMessage: true,
        startedAt: true,
        filterId: true,
        filter: { select: { filter: true } },
        executedBy: { select: { name: true } },
      },
      orderBy: { startedAt: "desc" },
      take,
    })
    return rows.map((r) =>
      item("backup", r.id, r.startedAt, {
        title: `Backup ${r.status === "ERROR" ? "com erro" : r.status === "RUNNING" ? "em execução" : "concluído"}: ${r.filter.filter}`,
        detail: r.errorMessage,
        author: r.executedBy?.name ?? "Agendado",
        tone: r.status === "ERROR" ? "bad" : r.status === "RUNNING" ? "warn" : "good",
        href: `/totvs/backups/${r.filterId}`,
      })
    )
  },

  async audit(organizationId, clientId, { when, take }) {
    const [tbcs, filters, contracts] = await Promise.all([
      prisma.tbc.findMany({ where: { organizationId, clientId }, select: { id: true, name: true } }),
      prisma.filter.findMany({ where: { organizationId, clientId }, select: { id: true, filter: true } }),
      prisma.clientContract.findMany({ where: { clientId }, select: { id: true } }),
    ])
    const names = new Map<string, string>([
      ...tbcs.map((t) => [t.id, t.name] as const),
      ...filters.map((f) => [f.id, f.filter] as const),
    ])
    const rows = await prisma.auditLog.findMany({
      where: {
        organizationId,
        createdAt: when,
        OR: [
          { entity: "Client", entityId: clientId },
          { entity: "Tbc", entityId: { in: tbcs.map((t) => t.id) } },
          { entity: "Filter", entityId: { in: filters.map((f) => f.id) } },
          { entity: "ClientContract", entityId: { in: contracts.map((c) => c.id) } },
        ],
      },
      select: {
        id: true,
        action: true,
        entity: true,
        entityId: true,
        createdAt: true,
        user: { select: { name: true } },
      },
      orderBy: { createdAt: "desc" },
      take,
    })
    return rows.map((a) =>
      item("audit", a.id, a.createdAt, {
        title: `${AUDIT_ACTION[a.action] ?? a.action} ${AUDIT_ENTITY[a.entity] ?? a.entity}`,
        detail: names.get(a.entityId) ?? null,
        author: a.user?.name ?? "Sistema",
      })
    )
  },

  async meeting(organizationId, clientId, { when, take }) {
    const rows = await prisma.calendarEventLink.findMany({
      where: { organizationId, clientId, createdAt: when },
      select: { id: true, createdAt: true, createdBy: { select: { name: true } } },
      orderBy: { createdAt: "desc" },
      take,
    })
    return rows.map((m) =>
      item("meeting", m.id, m.createdAt, {
        title: "Reunião vinculada ao cliente",
        author: m.createdBy.name,
        href: `/registry/clients/${clientId}/meetings`,
      })
    )
  },
}

export const clientTimelineService = {
  async list(
    organizationId: string,
    clientId: string,
    access: TimelineAccess,
    only: TimelineType | null,
    cursor: TimelineCursor | null
  ) {
    const types = typesFor(access, only)
    const when = cursor ? { lte: new Date(cursor.at) } : undefined
    const seen = new Set(cursor?.ids)
    // Items already shown at the cursor's instant come back again (`lte`), so each source asks for
    // that many more; otherwise a page's worth of ties would hide everything older.
    const lists = await Promise.all(
      types.map(async (type) => {
        const take = PAGE + (cursor?.ids.filter((id) => id.startsWith(`${type}:`)).length ?? 0)
        const rows = await SOURCES[type](organizationId, clientId, { when, take }, access)
        return { rows, full: rows.length === take }
      })
    )
    const merged = lists
      .flatMap((list) => list.rows)
      .filter((i) => !seen.has(i.id))
      .sort((a, b) => b.at.localeCompare(a.at))
    const items = merged.slice(0, PAGE)
    const last = items.at(-1)
    // A source that came back full may still have more, even if the merge didn't overflow.
    const more = merged.length > PAGE || lists.some((list) => list.full)
    const next: TimelineCursor | null =
      more && last
        ? {
            at: last.at,
            ids: [
              ...(cursor?.at === last.at ? cursor.ids : []),
              ...items.filter((i) => i.at === last.at).map((i) => i.id),
            ],
          }
        : null
    return { items, next }
  },

  /** The same events as the list over the last 12 months, counted per month and type. */
  async monthly(organizationId: string, clientId: string, access: TimelineAccess, only: TimelineType | null) {
    const types = typesFor(access, only)
    const months = trailingMonths()
    const when = { gte: startOfAppDay(periodToDateRange(months[0])!.gte) }
    const lists = await Promise.all(
      types.map((type) => SOURCES[type](organizationId, clientId, { when, take: undefined }, access))
    )
    return { types, rows: countByMonth(lists.flat(), months.map(periodKey), types) }
  },
}
