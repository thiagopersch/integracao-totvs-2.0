import { randomBytes, randomUUID } from "node:crypto"
import { afterAll, beforeAll, describe, expect, it } from "vitest"
import { CookieJar } from "./cookie-jar"
import { crmHost, matchClients } from "./match"
import { openTicket, sealTicket } from "./ticket"
import { encryptSecret } from "@/lib/secret-box"

describe("CookieJar", () => {
  it("sends host cookies only to their host and domain cookies to subdomains", () => {
    const jar = new CookieJar()
    jar.absorb("https://admin.portal.apprbs.com.br/api/auth", ["a=1; path=/", "b=2; Domain=.portal.apprbs.com.br"])
    expect(jar.header("https://admin.portal.apprbs.com.br/x")).toBe("a=1; b=2")
    expect(jar.header("https://other.portal.apprbs.com.br/x")).toBe("b=2")
    expect(jar.header("https://login.rubeus.com.br/")).toBe("")
  })

  it("ignores cookies for foreign domains or public suffixes", () => {
    const jar = new CookieJar()
    jar.absorb("https://crmx.apprubeus.com.br/", ["a=1; Domain=rubeus.com.br", "b=2; Domain=com.br"])
    expect(jar.forUrl("https://login.rubeus.com.br/")).toEqual([])
  })

  it("replaces and expires cookies", () => {
    const jar = new CookieJar()
    const url = "https://login.rubeus.com.br/"
    jar.absorb(url, ["a=1", "b=2"])
    jar.absorb(url, ["a=3", "b=2; Max-Age=0"])
    expect(jar.header(url)).toBe("a=3")
    jar.absorb(url, "a=x; Expires=Thu, 01 Jan 1970 00:00:00 GMT")
    expect(jar.header(url)).toBe("")
  })

  it("keeps = inside values and reads names case-insensitively", () => {
    const jar = new CookieJar()
    jar.absorb("https://admin.portal.apprbs.com.br/", "XSRF-TOKEN=abc==; Path=/")
    expect(jar.get("https://admin.portal.apprbs.com.br/", "xsrf-token")).toBe("abc==")
  })
})

describe("client matching", () => {
  const environments = [
    { id: 1, name: "A", url: "https://crma.apprubeus.com.br/", blocked: false },
    { id: 2, name: "B", url: "https://crmb.apprubeus.com.br/", blocked: true },
  ]

  it("compares CRM links by host", () => {
    expect(crmHost(" CRMA.apprubeus.com.br/home ")).toBe("crma.apprubeus.com.br")
    expect(crmHost("")).toBeNull()
    expect(crmHost(null)).toBeNull()
  })

  it("returns only clients the account can access", () => {
    const clients = [
      { id: "1", linkCrm: "https://crma.apprubeus.com.br", hasBranches: false, branches: [] },
      { id: "2", linkCrm: "crmb.apprubeus.com.br/", hasBranches: false, branches: [] },
      { id: "3", linkCrm: "https://crmc.apprubeus.com.br/", hasBranches: false, branches: [] },
      { id: "4", linkCrm: null, hasBranches: false, branches: [] },
    ]
    expect(matchClients(clients, environments)).toEqual([
      { clientId: "1", blocked: false },
      { clientId: "2", blocked: true },
    ])
  })
})

describe("ticket", () => {
  const previous = process.env.CREDENTIALS_ENCRYPTION_KEY
  beforeAll(() => {
    process.env.CREDENTIALS_ENCRYPTION_KEY = randomBytes(32).toString("base64")
  })
  afterAll(() => {
    if (previous === undefined) delete process.env.CREDENTIALS_ENCRYPTION_KEY
    else process.env.CREDENTIALS_ENCRYPTION_KEY = previous
  })

  const cookies = [{ name: "rb_session", value: randomUUID(), domain: "login.rubeus.com.br", hostOnly: true }]

  it("round-trips for the same user without exposing the cookies", () => {
    const ticket = sealTicket("user-1", cookies)
    expect(ticket).not.toContain(cookies[0].value)
    expect(openTicket(ticket, "user-1").cookies).toEqual(cookies)
  })

  it.each([
    ["another user", () => sealTicket("user-2", cookies)],
    ["expired", () => sealTicket("user-1", cookies, Date.now() - 1)],
    ["tampered", () => `${sealTicket("user-1", cookies).slice(0, -4)}AAAA`],
    ["plain JSON", () => JSON.stringify({ kind: "rubeus-ticket", userId: "user-1", expiresAt: Date.now() + 60_000, cookies })],
    ["another encrypted value", () => encryptSecret("senha-qualquer")],
  ])("refuses a ticket: %s", (_name, build) => {
    expect(() => openTicket(build(), "user-1")).toThrow(/expirou/)
  })
})
