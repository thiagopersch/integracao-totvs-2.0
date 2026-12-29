import type { RubeusErrorStatus } from "@/generated/prisma/client"
import { appDayKey, dayLabel, fillDays, type InstantRange } from "@/lib/app-time"
import { prisma } from "@/lib/prisma"
import { errorFingerprint, errorTitle } from "@/lib/rubeus-logs/fingerprint"
import type { RubeusLogRow } from "@/lib/rubeus-logs/types"
import { APP_TIME_ZONE } from "@/utils/format"

const BATCH = 1000
const CHART_LOGS = 20_000
const DURATION_BUCKETS: [limit: number, label: string][] = [
  [1000, "até 1s"],
  [5000, "1 a 5s"],
  [15_000, "5 a 15s"],
  [30_000, "15 a 30s"],
  [Infinity, "mais de 30s"],
]

const weekdayHour = new Intl.DateTimeFormat("en-US", {
  timeZone: APP_TIME_ZONE,
  weekday: "short",
  hour: "2-digit",
  hourCycle: "h23",
})
const WEEKDAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"]

function ranking(counts: Map<string, number>, take = 8) {
  const sorted = [...counts].sort((a, b) => b[1] - a[1]).map(([name, value]) => ({ name, value }))
  if (sorted.length <= take) return sorted
  const rest = sorted.slice(take - 1).reduce((sum, r) => sum + r.value, 0)
  return [...sorted.slice(0, take - 1), { name: "Outros", value: rest }]
}

const bump = (map: Map<string, number>, key: string) => map.set(key, (map.get(key) ?? 0) + 1)

export const rubeusErrorGroupService = {
  /** Puts every error log not yet grouped in its group. A resolved error that happens again is reopened. */
  async assignPending(organizationId: string, clientId: string) {
    for (;;) {
      const logs = await prisma.rubeusLog.findMany({
        where: { organizationId, clientId, logTypeId: 1, errorGroupId: null },
        select: { id: true, row: true, createdAtRubeus: true, createdAt: true },
        take: BATCH,
      })
      if (!logs.length) return
      const byFingerprint = new Map<string, { row: RubeusLogRow; ids: string[]; first: Date; last: Date }>()
      for (const log of logs) {
        const row = log.row as unknown as RubeusLogRow
        const at = log.createdAtRubeus ?? log.createdAt
        const key = errorFingerprint(row)
        const entry = byFingerprint.get(key)
        if (!entry) byFingerprint.set(key, { row, ids: [log.id], first: at, last: at })
        else {
          entry.ids.push(log.id)
          if (at < entry.first) entry.first = at
          if (at > entry.last) entry.last = at
        }
      }
      for (const [fingerprint, entry] of byFingerprint) {
        await prisma.rubeusErrorGroup.createMany({
          data: [
            {
              organizationId,
              clientId,
              fingerprint,
              title: errorTitle(entry.row),
              categoriesTitle: entry.row.categories_title,
              firstSeenAt: entry.first,
              lastSeenAt: entry.last,
            },
          ],
          skipDuplicates: true,
        })
        const group = await prisma.rubeusErrorGroup.findUniqueOrThrow({
          where: { clientId_fingerprint: { clientId, fingerprint } },
        })
        const reopened = group.status === "RESOLVED" && !!group.resolvedAt && entry.last > group.resolvedAt
        await prisma.$transaction([
          prisma.rubeusErrorGroup.update({
            where: { id: group.id },
            data: {
              firstSeenAt: entry.first < group.firstSeenAt ? entry.first : group.firstSeenAt,
              lastSeenAt: entry.last > group.lastSeenAt ? entry.last : group.lastSeenAt,
              ...(reopened
                ? {
                    status: "NEW",
                    resolvedAt: null,
                    events: { create: { fromStatus: "RESOLVED", toStatus: "NEW", note: "O erro voltou a ocorrer" } },
                  }
                : {}),
            },
          }),
          prisma.rubeusLog.updateMany({ where: { id: { in: entry.ids } }, data: { errorGroupId: group.id } }),
        ])
      }
    }
  },

  /** Charts, groups and sync history of one client in a period. */
  async dashboard(organizationId: string, clientId: string, range: InstantRange) {
    await this.assignPending(organizationId, clientId)
    const [logs, syncs] = await Promise.all([
      prisma.rubeusLog.findMany({
        where: { organizationId, clientId, logTypeId: 1, createdAtRubeus: { gte: range.gte, lt: range.lt } },
        select: {
          createdAtRubeus: true,
          categoriesTitle: true,
          portalTitle: true,
          duration: true,
          errorGroupId: true,
          row: true,
        },
        orderBy: { createdAtRubeus: "desc" },
        take: CHART_LOGS,
      }),
      prisma.rubeusSyncItem.findMany({
        where: { clientId, run: { organizationId }, status: { not: "PENDING" } },
        select: {
          status: true,
          found: true,
          newLogs: true,
          detailsFetched: true,
          error: true,
          finishedAt: true,
          run: { select: { startedAt: true, trigger: true } },
        },
        orderBy: { run: { startedAt: "desc" } },
        take: 30,
      }),
    ])

    const days = new Map<string, number>()
    const categories = new Map<string, number>()
    const portals = new Map<string, number>()
    const processes = new Map<string, number>()
    const durations = new Map<string, number>()
    const heatmap = Array.from({ length: 7 }, () => Array<number>(24).fill(0))
    const groups = new Map<string, { count: number; portals: Set<string> }>()
    for (const log of logs) {
      const at = log.createdAtRubeus!
      bump(days, appDayKey(at))
      bump(categories, log.categoriesTitle ?? "Sem categoria")
      bump(portals, log.portalTitle ?? "Sem portal")
      bump(processes, (log.row as unknown as RubeusLogRow).selective_process_title ?? "Sem processo")
      if (log.duration != null) bump(durations, DURATION_BUCKETS.find(([limit]) => log.duration! <= limit)![1])
      const parts = Object.fromEntries(weekdayHour.formatToParts(at).map((p) => [p.type, p.value]))
      heatmap[WEEKDAYS.indexOf(parts.weekday)][Number(parts.hour)]++
      if (log.errorGroupId) {
        const group = groups.get(log.errorGroupId) ?? { count: 0, portals: new Set<string>() }
        group.count++
        if (log.portalTitle) group.portals.add(log.portalTitle)
        groups.set(log.errorGroupId, group)
      }
    }

    const rows = await prisma.rubeusErrorGroup.findMany({
      where: { organizationId, clientId, id: { in: [...groups.keys()] } },
      orderBy: { lastSeenAt: "desc" },
    })

    return {
      total: logs.length,
      truncated: logs.length === CHART_LOGS,
      daily: fillDays(
        [...days].map(([key, errors]) => ({ key, errors })),
        range,
        { errors: 0 }
      ),
      categories: ranking(categories),
      portals: ranking(portals),
      processes: ranking(processes),
      durations: durations.size ? DURATION_BUCKETS.map(([, name]) => ({ name, value: durations.get(name) ?? 0 })) : [],
      heatmap,
      groups: rows.map((group) => ({
        id: group.id,
        title: group.title,
        category: group.categoriesTitle ?? "Sem categoria",
        status: group.status,
        assigneeName: group.assigneeName,
        occurrences: groups.get(group.id)!.count,
        portals: [...groups.get(group.id)!.portals],
        firstSeenAt: group.firstSeenAt.toISOString(),
        lastSeenAt: group.lastSeenAt.toISOString(),
      })),
      syncs: syncs.map((item) => ({
        startedAt: item.run.startedAt.toISOString(),
        day: `${dayLabel(appDayKey(item.run.startedAt))}`,
        trigger: item.run.trigger,
        status: item.status,
        found: item.found,
        newLogs: item.newLogs,
        detailsFetched: item.detailsFetched,
        error: item.error,
      })),
    }
  },

  /** One group with its latest occurrences and its history. `null` when it isn't this client's. */
  async detail(organizationId: string, clientId: string, groupId: string, range?: InstantRange) {
    const group = await prisma.rubeusErrorGroup.findFirst({
      where: { id: groupId, organizationId, clientId },
      include: { events: { orderBy: { createdAt: "desc" } }, _count: { select: { logs: true } } },
    })
    if (!group) return null
    const where = {
      organizationId,
      clientId,
      errorGroupId: groupId,
      ...(range ? { createdAtRubeus: { gte: range.gte, lt: range.lt } } : {}),
    }
    const [logs, matched] = await Promise.all([
      prisma.rubeusLog.findMany({
        where,
        select: { row: true, detail: true },
        orderBy: [{ createdAtRubeus: "desc" }, { rubeusLogId: "desc" }],
        take: 200,
      }),
      range ? prisma.rubeusLog.count({ where }) : group._count.logs,
    ])
    return {
      id: group.id,
      title: group.title,
      status: group.status,
      assigneeId: group.assigneeId,
      total: group._count.logs,
      matched,
      occurrences: logs.map((log) => ({ ...(log.row as unknown as RubeusLogRow), hasDetail: log.detail !== null })),
      events: group.events.map((event) => ({
        id: event.id,
        userName: event.userName,
        fromStatus: event.fromStatus,
        toStatus: event.toStatus,
        note: event.note,
        createdAt: event.createdAt.toISOString(),
      })),
    }
  },

  /** Changes the status and/or adds a note. Returns how many groups got an entry. */
  async setStatus(
    organizationId: string,
    clientId: string,
    groupIds: string[],
    /** `assignee` null removes the current one; undefined leaves it. */
    change: { status?: RubeusErrorStatus; note?: string; userName: string; assignee?: { id: string; name: string } | null }
  ) {
    const groups = await prisma.rubeusErrorGroup.findMany({
      where: { id: { in: groupIds }, organizationId, clientId },
      select: { id: true, status: true, assigneeId: true },
    })
    let changed = 0
    for (const group of groups) {
      const status = change.status ?? group.status
      const assignee = change.assignee === undefined || (change.assignee?.id ?? null) === group.assigneeId ? undefined : change.assignee
      if (status === group.status && !change.note && assignee === undefined) continue
      const assigned = assignee === undefined ? null : assignee ? `Responsável: ${assignee.name}` : "Sem responsável"
      await prisma.rubeusErrorGroup.update({
        where: { id: group.id },
        data: {
          status,
          ...(assignee === undefined ? {} : { assigneeId: assignee?.id ?? null, assigneeName: assignee?.name ?? null }),
          ...(status !== group.status ? { resolvedAt: status === "RESOLVED" ? new Date() : null } : {}),
          events: {
            create: {
              userName: change.userName,
              fromStatus: group.status,
              toStatus: status,
              note: [assigned, change.note].filter(Boolean).join("\n") || null,
            },
          },
        },
      })
      changed++
    }
    return changed
  },
}
