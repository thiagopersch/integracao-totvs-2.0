import { beforeEach, describe, expect, it, vi } from "vitest"

const links = vi.hoisted(() => ({
  findUnique: vi.fn(),
  create: vi.fn(),
  upsert: vi.fn(),
  delete: vi.fn(),
  deleteMany: vi.fn(),
  findMany: vi.fn(),
}))
const clientFindFirst = vi.hoisted(() => vi.fn())
vi.mock("@/lib/prisma", () => ({ prisma: { calendarEventLink: links, client: { findFirst: clientFindFirst } } }))

import { addDays, toDay, toTime, weekdayOf } from "@/lib/agenda/dates"
import { createFakeGateway, resetFakeCalendars } from "@/lib/google-calendar/fake"
import { REQUIRED_SCOPES, openFlow, rejectionOf, sealFlow, type OAuthResult } from "@/lib/google-calendar/oauth"
import type { RequestContext } from "@/lib/tenant"
import type { AgendaEventForm } from "@/lib/agenda/events"
import { agendaService } from "@/services/agenda.service"

const ME = "eu@exemplo.test"
const ctx: RequestContext = {
  userId: "u1",
  email: ME,
  role: "USER",
  organizationId: "o1",
  permissions: ["agenda:read"],
  allowedClientIds: ["c1"],
  isAdmin: false,
  unrestrictedBranchClientIds: ["c1"],
  allowedBranchIds: [],
}

const today = toDay(new Date())
// A Monday far enough ahead to be inside every window used below.
const monday = addDays(today, 7 + ((8 - weekdayOf(today)) % 7))

const form = (over: Partial<AgendaEventForm> = {}): AgendaEventForm => ({
  title: "Série de teste",
  allDay: false,
  start: `${monday}T16:00`,
  end: `${monday}T17:00`,
  location: "",
  description: "",
  guests: [],
  meet: true,
  recurrence: { freq: "daily", interval: 1, byDay: [], ends: "count", until: "", count: 6 },
  ...over,
})

const session = () => ({ gateway: createFakeGateway(ME), email: ME, directory: true, calendarIds: [] })

async function occurrences(title: string) {
  const { events } = await agendaService.listEvents(session(), [ME], monday, addDays(monday, 20))
  return events.filter((e) => e.title === title)
}

async function createSeries() {
  await agendaService.create(ctx, session(), { calendarId: ME, form: form(), sendUpdates: "none", clientId: null })
  return occurrences("Série de teste")
}

beforeEach(() => {
  resetFakeCalendars()
  vi.clearAllMocks()
  links.findUnique.mockResolvedValue(null)
})

describe("editing a series", () => {
  async function save(
    eventId: string,
    scope: "this" | "following" | "all",
    change: Partial<AgendaEventForm>,
    using = session()
  ) {
    const detail = await agendaService.getDetail(ctx, session(), ME, eventId)
    return agendaService.update(ctx, using, {
      calendarId: ME,
      eventId,
      etag: detail.event.etag,
      scope,
      form: { ...detail.form, ...change },
      sendUpdates: "none",
    })
  }

  it("changes only one occurrence with 'this'", async () => {
    const series = await createSeries()
    expect(series).toHaveLength(6)
    await save(series[2].id, "this", { title: "Só esta" })
    expect(await occurrences("Só esta")).toHaveLength(1)
    expect(await occurrences("Série de teste")).toHaveLength(5)
  })

  it("moves the whole series with 'all' without dropping earlier occurrences", async () => {
    const series = await createSeries()
    const day = series[3].start.slice(0, 10)
    await save(series[3].id, "all", { start: `${day}T18:00`, end: `${day}T19:00` })
    const after = await occurrences("Série de teste")
    expect(after).toHaveLength(6)
    expect(toDay(after[0].start)).toBe(monday)
    expect(toTime(after[0].start)).toBe("18:00")
  })

  it("splits with 'following', keeping the count, the Meet link and the client link", async () => {
    const series = await createSeries()
    links.findUnique.mockResolvedValue({ id: "l1", clientId: "c1", client: { id: "c1", name: "C", deletedAt: null } })
    await save(series[2].id, "following", { title: "Nova fase" })
    const [old, next] = [await occurrences("Série de teste"), await occurrences("Nova fase")]
    expect(old).toHaveLength(2)
    expect(next).toHaveLength(4)
    expect(next[0].meetLink).toBe(series[0].meetLink)
    expect(links.create).toHaveBeenCalledWith({ data: expect.objectContaining({ clientId: "c1" }) })
  })

  it("removes the new series when the old one can't be trimmed", async () => {
    const series = await createSeries()
    const broken = session()
    broken.gateway = { ...broken.gateway, patchEvent: () => Promise.reject(new Error("falhou")) }
    await expect(save(series[2].id, "following", { title: "Nova fase" }, broken)).rejects.toThrow("falhou")
    expect(await occurrences("Nova fase")).toHaveLength(0)
    expect(await occurrences("Série de teste")).toHaveLength(6)
  })

  it("deletes this and following by trimming", async () => {
    const series = await createSeries()
    await agendaService.remove(ctx, session(), {
      calendarId: ME,
      eventId: series[4].id,
      etag: series[4].etag,
      scope: "following",
      sendUpdates: "none",
    })
    expect(await occurrences("Série de teste")).toHaveLength(4)
  })

  it("refuses a stale copy", async () => {
    const series = await createSeries()
    await expect(
      agendaService.remove(ctx, session(), {
        calendarId: ME,
        eventId: series[0].id,
        etag: '"velho"',
        scope: "this",
        sendUpdates: "none",
      })
    ).rejects.toMatchObject({ code: "CONFLICT" })
  })
})

describe("client link", () => {
  it("takes the identifier from Google and enforces the user's client access", async () => {
    const series = await createSeries()
    const ref = { calendarId: ME, eventId: series[0].id }
    await expect(agendaService.setClient(ctx, session(), { ...ref, clientId: "outro" })).rejects.toThrow(
      "fora do seu escopo"
    )
    clientFindFirst.mockResolvedValue({ id: "c1" })
    await agendaService.setClient(ctx, session(), { ...ref, clientId: "c1" })
    expect(links.upsert).toHaveBeenCalledWith(
      expect.objectContaining({ create: expect.objectContaining({ icalUid: series[0].icalUid, clientId: "c1" }) })
    )
  })

  it("never removes a link to a client the user can't see", async () => {
    const series = await createSeries()
    links.findUnique.mockResolvedValue({ id: "l1", clientId: "c9", client: { id: "c9", name: "X", deletedAt: null } })
    const detail = await agendaService.getDetail(ctx, session(), ME, series[0].id)
    expect(detail).toMatchObject({ client: null, clientHidden: true })
    await expect(
      agendaService.setClient(ctx, session(), { calendarId: ME, eventId: series[0].id, clientId: null })
    ).rejects.toThrow()
    expect(links.delete).not.toHaveBeenCalled()
  })

  it("returns no detail for a meeting the user can't read in Google", async () => {
    clientFindFirst.mockResolvedValue({ id: "c1" })
    links.findMany.mockResolvedValue([
      { id: "l1", icalUid: "nao-existe", calendarId: "alheio@exemplo.test", createdAt: new Date() },
    ])
    const { items } = await agendaService.clientMeetings(ctx, session(), "c1")
    expect(items[0]).toMatchObject({ accessible: false, title: "", organizer: "" })
  })
})

describe("respond", () => {
  it("answers without touching the other guests", async () => {
    const { events } = await agendaService.listEvents(session(), [ME], today, today)
    const invite = events.find((e) => e.myResponse === "needsAction")!
    await agendaService.respond(session(), { calendarId: ME, eventId: invite.id, scope: "this", response: "accepted" })
    const after = (await agendaService.getDetail(ctx, session(), ME, invite.id)).event
    expect(after.myResponse).toBe("accepted")
    expect(after.attendees).toHaveLength(invite.attendees.length)
  })
})

describe("oauth", () => {
  const result: OAuthResult = {
    refreshToken: "t",
    scopes: REQUIRED_SCOPES,
    identity: { sub: "s", email: "a@exemplo.test", emailVerified: true, hostedDomain: "exemplo.test", nonce: "n" },
  }
  const expected = { nonce: "n", allowedDomains: ["exemplo.test"] }

  it("accepts only an organization account with the calendar scopes", () => {
    expect(rejectionOf(result, expected)).toBeNull()
    expect(rejectionOf(result, { ...expected, nonce: "x" })).toBe("identidade")
    expect(rejectionOf({ ...result, identity: { ...result.identity, hostedDomain: undefined } }, expected)).toBe(
      "dominio"
    )
    expect(rejectionOf(result, { ...expected, allowedDomains: ["outra.test"] })).toBe("dominio")
    expect(rejectionOf({ ...result, scopes: REQUIRED_SCOPES.slice(1) }, expected)).toBe("escopos")
    expect(rejectionOf({ ...result, refreshToken: undefined }, expected)).toBe("token")
  })

  it("opens only an encrypted, unexpired flow cookie", () => {
    process.env.CREDENTIALS_ENCRYPTION_KEY = Buffer.alloc(32, 1).toString("base64")
    const flow = { state: "s", nonce: "n", verifier: "v", userId: "u", expiresAt: Date.now() + 1000 }
    expect(openFlow(sealFlow(flow))).toEqual(flow)
    expect(openFlow(JSON.stringify(flow))).toBeNull()
    expect(openFlow(sealFlow(flow), flow.expiresAt + 1)).toBeNull()
  })
})
