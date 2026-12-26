import { describe, expect, it } from "vitest"
import { SCHEMA_MODELS } from "@/generated/prisma-models"
import { BY_PARENT_ID, organizationScopes } from "./scope"

/** Catalogs shared by every organization: they hold no organization's data. */
const GLOBAL = ["SoapEndpointType", "SoapEndpointMethod", "Permission", "FeatureFlag", "AppConfig", "UploadedFile", "TotvsDictionaryColumn", "TotvsTableLink", "CronRun"]

describe("dados de organização: alcance", () => {
  const scopes = organizationScopes("org-1")

  it("alcança todo modelo que não é catálogo global (modelo novo falha aqui)", () => {
    const missed = SCHEMA_MODELS.map((m) => m.name).filter((name) => !scopes.has(name) && !BY_PARENT_ID[name] && !GLOBAL.includes(name))
    expect(missed).toEqual([])
  })

  it("todo filtro termina na organização pedida", () => {
    for (const [name, where] of scopes) expect(JSON.stringify(where), name).toContain("org-1")
  })
})
