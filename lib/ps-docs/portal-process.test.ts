import { describe, expect, it } from "vitest"
import {
  belongsToPortal,
  missingFieldsMessage,
  portalProcessError,
  PORTAL_REQUIRED_MESSAGE,
  PROCESS_REQUIRED_MESSAGE,
} from "./portal-process"

describe("portalProcessError", () => {
  it("asks for the portal first, then the process", () => {
    expect(portalProcessError("", "")).toBe(PORTAL_REQUIRED_MESSAGE)
    expect(portalProcessError(undefined, "10")).toBe(PORTAL_REQUIRED_MESSAGE)
    expect(portalProcessError("3", "")).toBe(PROCESS_REQUIRED_MESSAGE)
    expect(portalProcessError("3", "abc")).toBe(PROCESS_REQUIRED_MESSAGE)
    expect(portalProcessError(" 3 ", "5537")).toBeNull()
  })
})

describe("belongsToPortal", () => {
  it("refuses only a clear mismatch", () => {
    expect(belongsToPortal(undefined, "3")).toBe(true)
    expect(belongsToPortal("3", "3")).toBe(true)
    expect(belongsToPortal("4", "3")).toBe(false)
  })
})

describe("missingFieldsMessage", () => {
  it("lists what is missing", () => {
    expect(missingFieldsMessage([["Portal", true]])).toBeNull()
    expect(missingFieldsMessage([["Portal", false], ["CRM", true]])).toBe("Para continuar, informe: Portal.")
    expect(missingFieldsMessage([["Portal", false], ["Processo seletivo", false], ["Link", false]])).toBe(
      "Para continuar, informe: Portal, Processo seletivo e Link."
    )
  })
})
