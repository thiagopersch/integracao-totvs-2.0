import { randomBytes, randomUUID } from "node:crypto"
import { beforeAll, describe, expect, it } from "vitest"
import { MAX_PAYLOAD_BYTES, openPayload, sealPayload } from "./payload-box"

beforeAll(() => {
  process.env.CREDENTIALS_ENCRYPTION_KEY = randomBytes(32).toString("base64")
})

describe("stored log content", () => {
  it("is encrypted and comes back as it was", () => {
    const text = JSON.stringify({ token: randomUUID(), nome: "ação" })
    const sealed = sealPayload(text)
    expect(sealed.enc.startsWith("enc:v1:")).toBe(true)
    expect(sealed.enc).not.toContain("token")
    expect(sealed.truncated).toBe(false)
    expect(openPayload(sealed.enc)).toBe(text)
  })

  it("doesn't mistake content that looks encrypted for an encrypted value", () => {
    expect(openPayload(sealPayload("enc:v1:abc").enc)).toBe("enc:v1:abc")
  })

  it("keeps at most the size limit", () => {
    const sealed = sealPayload("a".repeat(MAX_PAYLOAD_BYTES + 10))
    expect(sealed).toMatchObject({ size: MAX_PAYLOAD_BYTES, truncated: true })
    expect(openPayload(sealed.enc)).toHaveLength(MAX_PAYLOAD_BYTES)
  })
})
