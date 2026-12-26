import { prisma } from "@/lib/prisma"
import { isMissingTableError } from "@/lib/prisma-errors"

export type UserCalendarEntry = { calendarId: string; name: string }

/**
 * The Google calendars each user registered as theirs (profile → "Minhas agendas"). The Agenda only
 * shows and writes to these; with none registered it shows the user's primary calendar alone.
 */
export const userCalendarService = {
  async list(userId: string, organizationId: string): Promise<UserCalendarEntry[]> {
    try {
      return await prisma.userCalendar.findMany({
        where: { userId, organizationId },
        orderBy: { name: "asc" },
        select: { calendarId: true, name: true },
      })
    } catch (error) {
      // A database still without the table keeps the Agenda working (primary calendar only).
      if (isMissingTableError(error)) return []
      throw error
    }
  },

  /** Replaces the user's registered calendars with `entries` (already checked against their Google account). */
  async replace(userId: string, organizationId: string, entries: UserCalendarEntry[]) {
    const unique = [...new Map(entries.map((e) => [e.calendarId, e])).values()]
    await prisma.$transaction([
      prisma.userCalendar.deleteMany({ where: { userId, organizationId } }),
      prisma.userCalendar.createMany({
        data: unique.map((e) => ({ userId, organizationId, calendarId: e.calendarId, name: e.name.slice(0, 200) })),
        skipDuplicates: true,
      }),
    ])
    return unique
  },
}
