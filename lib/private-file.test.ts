import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"

const put = vi.fn()
const get = vi.fn()
vi.mock("@vercel/blob", () => ({ put: (...args: unknown[]) => put(...args), get: (...args: unknown[]) => get(...args) }))

const { readPrivateFile, storePrivateFile } = await import("./private-file")

const file = () => new File(["conteúdo"], "a.txt")

describe("private files", () => {
  beforeEach(() => {
    vi.stubEnv("NODE_ENV", "production")
    put.mockReset().mockResolvedValue({ url: "https://x.blob" })
    get.mockReset()
  })
  afterEach(() => {
    vi.unstubAllEnvs()
    vi.unstubAllGlobals()
  })

  it("uploads to the private store when its token is set", async () => {
    vi.stubEnv("BLOB_PRIVATE_READ_WRITE_TOKEN", "private-token")
    await storePrivateFile(file(), "demands/1")
    expect(put.mock.calls[0][2]).toMatchObject({ access: "private", token: "private-token" })
  })

  it("keeps the previous behaviour without a private store", async () => {
    vi.stubEnv("BLOB_PRIVATE_READ_WRITE_TOKEN", "")
    await storePrivateFile(file(), "demands/1")
    expect(put.mock.calls[0][2]).toMatchObject({ access: "public" })
    expect(put.mock.calls[0][2]).not.toHaveProperty("token")
  })

  it("reads a private blob with the token, never by plain fetch", async () => {
    vi.stubEnv("BLOB_PRIVATE_READ_WRITE_TOKEN", "private-token")
    const fetch = vi.fn()
    vi.stubGlobal("fetch", fetch)
    get.mockResolvedValue({ stream: new Response("abc").body })
    const bytes = await readPrivateFile("https://st0re.private.blob.vercel-storage.com/private/a")
    expect(new TextDecoder().decode(bytes)).toBe("abc")
    expect(get.mock.calls[0][1]).toMatchObject({ access: "private", token: "private-token" })
    expect(fetch).not.toHaveBeenCalled()
  })

  it("still reads files stored before the private store existed", async () => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(new Response("old")))
    const bytes = await readPrivateFile("https://st0re.public.blob.vercel-storage.com/private/a")
    expect(new TextDecoder().decode(bytes)).toBe("old")
    expect(get).not.toHaveBeenCalled()
  })
})
