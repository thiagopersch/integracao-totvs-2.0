import { OAuth2Client } from "google-auth-library"
import { withSpan } from "@/lib/tracing"
import {
  GoogleCalendarError,
  type BusyPeriod,
  type CalendarGateway,
  type GCalendar,
  type GEvent,
  type Person,
} from "@/lib/google-calendar/types"

const API = "https://www.googleapis.com/calendar/v3"
const PEOPLE_API = "https://people.googleapis.com/v1"
const TIMEOUT_MS = 20_000
const MAX_ATTEMPTS = 3
/** freeBusy.query accepts at most 50 calendars per call. */
export const FREE_BUSY_BATCH = 50

type GaxiosLike = {
  message?: string
  response?: { status?: number; data?: { error?: string | { message?: string; errors?: { reason?: string }[] } } }
}

export function toCalendarError(error: unknown): GoogleCalendarError {
  if (error instanceof GoogleCalendarError) return error
  const { response, message = "" } = error as GaxiosLike
  const status = response?.status
  const body = response?.data?.error
  const detail = typeof body === "string" ? body : (body?.message ?? message)
  const reason = typeof body === "object" ? body?.errors?.[0]?.reason : undefined

  if (/invalid_grant/i.test(`${detail} ${message}`) || status === 401) {
    return new GoogleCalendarError("O acesso ao Google expirou. Conecte sua conta novamente.", "REAUTH", status)
  }
  if (status === 429 || (status === 403 && /rateLimit|userRateLimit|quota/i.test(`${reason} ${detail}`))) {
    return new GoogleCalendarError(
      "O Google limitou as consultas. Aguarde um instante e tente de novo.",
      "RATE_LIMIT",
      status
    )
  }
  if (status === 403)
    return new GoogleCalendarError("O Google não permite essa ação nesta agenda.", "FORBIDDEN", status)
  if (status === 404 || status === 410)
    return new GoogleCalendarError("Evento ou agenda não encontrado no Google.", "NOT_FOUND", status)
  if (status === 412) {
    return new GoogleCalendarError(
      "O evento foi alterado em outro lugar. Atualize a agenda e tente de novo.",
      "CONFLICT",
      status
    )
  }
  return new GoogleCalendarError(`Google Agenda: ${detail || "falha na comunicação"}`, "UNKNOWN", status)
}

type Query = Record<string, string | number | boolean | undefined>

function withQuery(url: string, query: Query = {}) {
  const params = new URLSearchParams()
  for (const [key, value] of Object.entries(query)) if (value !== undefined) params.set(key, String(value))
  const text = params.toString()
  return text ? `${url}?${text}` : url
}

const eventsUrl = (calendarId: string, eventId?: string) =>
  `${API}/calendars/${encodeURIComponent(calendarId)}/events${eventId ? `/${encodeURIComponent(eventId)}` : ""}`

/** Needed for the API to keep Meet data and Drive attachments sent back to it. */
const WRITE_FLAGS = { conferenceDataVersion: 1, supportsAttachments: true }

export function createRestGateway(auth: OAuth2Client): CalendarGateway {
  async function call<T>(
    url: string,
    method: "GET" | "POST" | "PATCH" | "DELETE" = "GET",
    data?: unknown,
    headers?: Record<string, string>
  ): Promise<T> {
    for (let attempt = 1; ; attempt++) {
      try {
        const res = await withSpan(`google-calendar ${method}`, { integration: "GOOGLE_CALENDAR" }, () =>
          auth.request<T>({ url, method, data, headers, timeout: TIMEOUT_MS })
        )
        return res.data
      } catch (error) {
        const mapped = toCalendarError(error)
        // Only a rate limit is retried: Google refused the call, so repeating a write is safe.
        if (mapped.code !== "RATE_LIMIT" || attempt >= MAX_ATTEMPTS) throw mapped
        await new Promise((resolve) => setTimeout(resolve, 500 * 2 ** attempt))
      }
    }
  }

  async function pages<T>(url: string, query: Query, limit = Infinity): Promise<T[]> {
    const items: T[] = []
    let pageToken: string | undefined
    do {
      const page = await call<{ items?: T[]; nextPageToken?: string }>(withQuery(url, { ...query, pageToken }))
      items.push(...(page.items ?? []))
      pageToken = page.nextPageToken
    } while (pageToken && items.length < limit)
    return items.slice(0, limit)
  }

  return {
    listCalendars: () => pages<GCalendar>(`${API}/users/me/calendarList`, { maxResults: 250 }),

    listEvents: (calendarId, query) =>
      pages<GEvent>(
        eventsUrl(calendarId),
        {
          timeMin: query.timeMin,
          timeMax: query.timeMax,
          iCalUID: query.iCalUID,
          singleEvents: query.singleEvents,
          orderBy: query.singleEvents ? "startTime" : undefined,
          showDeleted: query.showDeleted,
          maxResults: Math.min(query.maxResults ?? 2500, 2500),
        },
        query.maxResults
      ),

    getEvent: (calendarId, eventId) => call<GEvent>(eventsUrl(calendarId, eventId)),

    listInstances: (calendarId, eventId, query) =>
      pages<GEvent>(`${eventsUrl(calendarId, eventId)}/instances`, {
        showDeleted: query?.showDeleted,
        maxResults: 2500,
      }),

    insertEvent: (calendarId, body, { sendUpdates }) =>
      call<GEvent>(withQuery(eventsUrl(calendarId), { sendUpdates, ...WRITE_FLAGS }), "POST", body),

    patchEvent: (calendarId, eventId, body, { sendUpdates, etag }) =>
      call<GEvent>(
        withQuery(eventsUrl(calendarId, eventId), { sendUpdates, ...WRITE_FLAGS }),
        "PATCH",
        body,
        etag ? { "If-Match": etag } : undefined
      ),

    async deleteEvent(calendarId, eventId, { sendUpdates, etag }) {
      await call(
        withQuery(eventsUrl(calendarId, eventId), { sendUpdates }),
        "DELETE",
        undefined,
        etag ? { "If-Match": etag } : undefined
      )
    },

    async freeBusy(emails, timeMin, timeMax) {
      const result: Awaited<ReturnType<CalendarGateway["freeBusy"]>> = {}
      for (let i = 0; i < emails.length; i += FREE_BUSY_BATCH) {
        const batch = emails.slice(i, i + FREE_BUSY_BATCH)
        const data = await call<{
          calendars?: Record<string, { busy?: BusyPeriod[]; errors?: { reason?: string }[] }>
        }>(`${API}/freeBusy`, "POST", { timeMin, timeMax, items: batch.map((id) => ({ id })) })
        for (const email of batch) {
          const calendar = data.calendars?.[email]
          // No answer for a calendar is an error, never "free".
          result[email] = !calendar
            ? { busy: [], error: "sem resposta do Google" }
            : { busy: calendar.busy ?? [], error: calendar.errors?.[0]?.reason }
        }
      }
      return result
    },

    async searchPeople(query) {
      const data = await call<{
        people?: { names?: { displayName?: string }[]; emailAddresses?: { value?: string }[] }[]
      }>(
        withQuery(`${PEOPLE_API}/people:searchDirectoryPeople`, {
          query,
          readMask: "names,emailAddresses",
          sources: "DIRECTORY_SOURCE_TYPE_DOMAIN_PROFILE",
          pageSize: 20,
        })
      )
      return (data.people ?? []).flatMap((person): Person[] => {
        const email = person.emailAddresses?.[0]?.value
        return email ? [{ email, name: person.names?.[0]?.displayName }] : []
      })
    },
  }
}
