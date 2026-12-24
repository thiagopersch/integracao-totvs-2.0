import { describe, expect, it } from "vitest"
import { deviceLabel } from "./device-label"

describe("deviceLabel", () => {
  it("names browser and system", () => {
    expect(deviceLabel("Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 Chrome/131.0 Safari/537.36", "web")).toBe("Chrome no macOS")
    expect(deviceLabel("Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) Version/18.0 Safari/604.1", "web")).toBe("Safari no iOS")
    expect(deviceLabel(null, "web")).toBe("Aparelho não identificado")
    expect(deviceLabel("okhttp", "mobile")).toBe("Aplicativo do celular")
  })
})
