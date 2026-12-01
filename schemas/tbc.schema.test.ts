import { describe, expect, it } from "vitest"
import { createTbcSchema, updateTbcSchema } from "./tbc.schema"

const base = { clientId: "c1", name: "TBC Teste", user: "mestre", password: "totvs@123" }

describe("tbc schema", () => {
  it("accepts ordinary links, including on-premise private addresses", () => {
    for (const link of ["https://rm.cliente.com.br:8051", "http://10.0.0.5:8051", "http://192.168.1.20", "rm.cliente.com.br:8051/dataserver"]) {
      expect(createTbcSchema.safeParse({ ...base, link }).success, link).toBe(true)
    }
  })

  it("rejects cloud-metadata / link-local links", () => {
    for (const link of ["http://169.254.169.254/latest", "http://metadata.google.internal", "http://[fd00:ec2::254]", "http://2852039166"]) {
      expect(createTbcSchema.safeParse({ ...base, link }).success, link).toBe(false)
    }
  })

  it("rejects non-http schemes", () => {
    expect(createTbcSchema.safeParse({ ...base, link: "file:///etc/passwd" }).success).toBe(false)
    expect(createTbcSchema.safeParse({ ...base, link: "ftp://host" }).success).toBe(false)
  })

  it("rejects a typed password that is an encrypted value", () => {
    const encrypted = "enc:v1:AAAA:BBBB:CCCC"
    expect(createTbcSchema.safeParse({ ...base, link: "https://rm.cliente.com.br", password: encrypted }).success).toBe(false)
    expect(updateTbcSchema.safeParse({ password: encrypted }).success).toBe(false)
    expect(updateTbcSchema.safeParse({ password: "enc:outra" }).success).toBe(true)
    expect(updateTbcSchema.safeParse({}).success).toBe(true)
  })
})
