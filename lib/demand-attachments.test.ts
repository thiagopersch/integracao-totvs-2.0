import { describe, expect, it } from "vitest"
import { ATTACHMENT_MAX_BYTES, attachmentError } from "./demand-attachments"

describe("attachmentError", () => {
  it("accepts a listed type within the limit", () => {
    expect(attachmentError({ name: "Tela.PNG", size: 10 })).toBeNull()
  })
  it("refuses executables, names without extension, empty and large files", () => {
    for (const file of [
      { name: "a.exe", size: 1 },
      { name: "a.html", size: 1 },
      { name: "pdf", size: 1 },
      { name: "a.pdf", size: 0 },
      { name: "a.pdf", size: ATTACHMENT_MAX_BYTES + 1 },
    ]) {
      expect(attachmentError(file)).not.toBeNull()
    }
  })
})
