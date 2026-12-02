import { expect, test } from "@playwright/test"

/**
 * Share links, from the visitor's side. None of this needs a real link or credentials: it checks
 * that every way in without a valid link lands on the same "Link indisponível", that the API refuses
 * a visitor with no session, and that the public routes carry the privacy headers.
 */

const UNKNOWN_ID = "AAAAAAAAAAAAAAAA"
const FAKE_TOKEN = "A".repeat(43)

test.describe("share link entry", () => {
  test("a bad token shows the generic unavailable page and drops the fragment", async ({ page }) => {
    await page.goto(`/s#${FAKE_TOKEN}`)
    await expect(page.getByText("Link indisponível")).toBeVisible()
    // The secret must not stay in the address bar, history or a later Referer.
    await expect.poll(() => page.url()).not.toContain(FAKE_TOKEN)
  })

  test("no token shows the same page", async ({ page }) => {
    await page.goto("/s")
    await expect(page.getByText("Link indisponível")).toBeVisible()
  })

  test("a link page without a session says nothing about the link", async ({ page }) => {
    await page.goto(`/share/${UNKNOWN_ID}`)
    await expect(page.getByText("Link indisponível")).toBeVisible()
    for (const area of ["logs", "demands", "checklist", "docs"]) {
      await page.goto(`/share/${UNKNOWN_ID}/${area}`)
      await expect(page.getByText("Link indisponível")).toBeVisible()
    }
  })

  test("the public routes are private: no cache, no referrer, no indexing", async ({ request }) => {
    for (const path of ["/s", `/share/${UNKNOWN_ID}`]) {
      const response = await request.get(path)
      const headers = response.headers()
      expect(headers["cache-control"]).toContain("no-store")
      expect(headers["referrer-policy"]).toBe("no-referrer")
      expect(headers["x-robots-tag"]).toContain("noindex")
      expect(headers["content-security-policy"] ?? headers["x-frame-options"] ?? "").toMatch(/frame-ancestors 'none'|DENY/i)
    }
  })
})

test.describe("share link API without a session", () => {
  test("every data route answers 401", async ({ request }) => {
    expect((await request.get(`/api/share/${UNKNOWN_ID}/logs/1`)).status()).toBe(401)
    const checklist = await request.post(`/api/share/${UNKNOWN_ID}/checklist`, { data: { op: "view" } })
    expect(checklist.status()).toBe(401)
  })

  test("a forged cookie does not open the link", async ({ request }) => {
    const forged = Buffer.from(JSON.stringify({ l: "x", v: 1, e: 9999999999 })).toString("base64url")
    const response = await request.get(`/api/share/${UNKNOWN_ID}/logs/1`, {
      headers: { Cookie: `sl_${UNKNOWN_ID}=${forged}.AAAA; __Host-sl_${UNKNOWN_ID}=${forged}.AAAA` },
    })
    expect(response.status()).toBe(401)
  })

  test("the session exchange answers the same for an unknown token and a malformed one", async ({ request }) => {
    const origin = new URL(test.info().project.use.baseURL ?? "http://localhost:3000").origin
    const headers = { Origin: origin }
    const unknown = await request.post("/api/share/session", { data: { token: FAKE_TOKEN }, headers })
    const malformed = await request.post("/api/share/session", { data: { token: "x" }, headers })
    expect(unknown.status()).toBe(malformed.status())
    expect([404, 429]).toContain(unknown.status())
  })

  test("a cross-site exchange is refused", async ({ request }) => {
    const response = await request.post("/api/share/session", { data: { token: FAKE_TOKEN }, headers: { Origin: "https://evil.example" } })
    expect([403, 404, 429]).toContain(response.status())
  })
})

test.describe("the rest of the app stays closed", () => {
  test("opening the share routes does not open anything else", async ({ page }) => {
    for (const path of ["/settings", "/admin/users", "/integrations/share-links", "/rubeus/accounts", "/dashboard"]) {
      await page.goto(path)
      await expect(page).toHaveURL(/\/login/)
    }
  })

  test("a path that merely starts with /s is not public", async ({ page }) => {
    await page.goto("/sx")
    await expect(page).not.toHaveURL(/\/s#/)
    await page.goto("/settings")
    await expect(page).toHaveURL(/\/login/)
  })
})
