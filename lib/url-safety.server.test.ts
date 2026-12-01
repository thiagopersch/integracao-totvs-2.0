import { beforeEach, describe, expect, it, vi } from "vitest"

const lookupMock = vi.hoisted(() => vi.fn())
vi.mock("node:dns/promises", () => ({ lookup: lookupMock }))

import { assertPublicHttpUrl } from "./url-safety.server"

beforeEach(() => {
  lookupMock.mockReset()
})

describe("assertPublicHttpUrl", () => {
  it("accepts a public host and a public IP literal", async () => {
    lookupMock.mockResolvedValue([{ address: "203.0.113.10", family: 4 }])
    await expect(assertPublicHttpUrl("https://portal.apprbs.com.br/senai?idPs=1")).resolves.toBeInstanceOf(URL)
    await expect(assertPublicHttpUrl("http://8.8.8.8/")).resolves.toBeInstanceOf(URL)
  })

  it.each([
    "http://127.0.0.1/",
    "http://localhost/",
    "http://10.0.0.5/",
    "http://169.254.169.254/latest/meta-data/",
    "http://[::1]/",
    "http://2130706433/", // decimal 127.0.0.1
    "http://intranet/",
  ])("refuses internal literal %s without touching DNS", async (url) => {
    await expect(assertPublicHttpUrl(url)).rejects.toThrow(/internos/)
    expect(lookupMock).not.toHaveBeenCalled()
  })

  it("refuses a public-looking name that resolves to an internal address (or to any internal one)", async () => {
    lookupMock.mockResolvedValue([{ address: "203.0.113.10", family: 4 }, { address: "10.1.2.3", family: 4 }])
    await expect(assertPublicHttpUrl("https://evil.example.com/")).rejects.toThrow(/internos/)
    lookupMock.mockResolvedValue([{ address: "169.254.169.254", family: 4 }])
    await expect(assertPublicHttpUrl("https://metadata-alias.example.com/")).rejects.toThrow(/internos/)
  })

  it("refuses unresolvable hosts, other schemes, credentials and odd ports", async () => {
    lookupMock.mockRejectedValue(new Error("ENOTFOUND"))
    await expect(assertPublicHttpUrl("https://nao-existe.example.com/")).rejects.toThrow(/resolver/)
    await expect(assertPublicHttpUrl("file:///etc/passwd")).rejects.toThrow(/http/)
    await expect(assertPublicHttpUrl("ftp://example.com/")).rejects.toThrow(/http/)
    await expect(assertPublicHttpUrl("https://user:pass@example.com/")).rejects.toThrow(/usuário/)
    await expect(assertPublicHttpUrl("http://example.com:5432/")).rejects.toThrow(/Porta/)
    await expect(assertPublicHttpUrl("não é url")).rejects.toThrow(/inválido/)
  })
})
