import { describe, expect, it } from "vitest"
import { isMetadataHost, isPrivateHost, parseLink, tbcLinkProblem, tbcLinkWarning } from "./url-safety"

const host = (link: string) => parseLink(link)!.hostname

describe("isMetadataHost", () => {
  it.each([
    "http://169.254.169.254/latest/meta-data/",
    "http://169.254.0.1",
    "http://metadata.google.internal/computeMetadata/v1/",
    "http://[fd00:ec2::254]/",
    "http://[fe80::1]/",
    "http://[::ffff:169.254.169.254]/",
    "http://2852039166/", // decimal form of 169.254.169.254
    "http://0xa9fea9fe/", // hex form
    "http://0.0.0.0:8080/",
    "http://169.254.169.254.:80/", // trailing dot
  ])("blocks %s", (link) => {
    expect(isMetadataHost(host(link))).toBe(true)
  })

  it.each([
    "https://totvs.cliente.com.br:8051/",
    "http://10.0.0.5:8051/", // on-premise TBCs live on private networks (accepted)
    "http://192.168.1.20/",
    "http://localhost:8051/",
    "scheme-less.cliente.com.br:8051/dataserver",
  ])("keeps allowing %s", (link) => {
    expect(isMetadataHost(host(link))).toBe(false)
  })
})

describe("isPrivateHost", () => {
  it.each([
    "http://127.0.0.1/",
    "http://localhost/",
    "http://10.1.2.3/",
    "http://172.16.0.9/",
    "http://172.31.255.1/",
    "http://192.168.0.10/",
    "http://100.64.0.1/",
    "http://[::1]/",
    "http://[fd12:3456::1]/",
    "http://intranet/",
    "http://api.internal/",
    "http://printer.local/",
    "http://169.254.169.254/",
  ])("treats %s as internal", (link) => {
    expect(isPrivateHost(host(link))).toBe(true)
  })

  it.each(["https://portal.apprbs.com.br/", "http://8.8.8.8/", "http://172.32.0.1/", "https://example.com:8443/"])(
    "treats %s as public",
    (link) => {
      expect(isPrivateHost(host(link))).toBe(false)
    }
  )
})

describe("tbcLinkProblem", () => {
  it("rejects metadata links and accepts normal ones", () => {
    expect(tbcLinkProblem("http://169.254.169.254/")).toMatch(/metadados/)
    expect(tbcLinkProblem("https://rm.cliente.com.br:8051")).toBeNull()
    expect(tbcLinkProblem("   ")).toBe("Link inválido")
  })
})

describe("tbcLinkWarning", () => {
  it("flags plain HTTP on a public address, with or without the scheme", () => {
    expect(tbcLinkWarning("http://203.0.113.10:8051")?.label).toBe("Sem HTTPS")
    expect(tbcLinkWarning("rm.exemplo.com.br:8051/")?.label).toBe("Sem HTTPS")
  })

  it("flags internal addresses first, whatever the scheme", () => {
    expect(tbcLinkWarning("http://10.9.30.241:8051")?.label).toBe("Rede interna")
    expect(tbcLinkWarning("https://192.168.0.10")?.label).toBe("Rede interna")
    expect(tbcLinkWarning("http://servidor-rm:8051")?.label).toBe("Rede interna")
  })

  it("says nothing about public HTTPS links or unparseable values", () => {
    expect(tbcLinkWarning("https://rm.exemplo.com.br:8051")).toBeNull()
    expect(tbcLinkWarning("")).toBeNull()
  })
})
