import { SCHEMA_MODELS, type SchemaModel } from "@/generated/prisma-models"

type Where = Record<string, unknown>

/** Tables linked by a bare id (no relation in the schema): reached through their parent's rows. */
export const BY_PARENT_ID: Record<string, { field: string; parent: string }> = {
  ProjectTaskAttachment: { field: "taskId", parent: "ProjectTask" },
  MapeadorVersao: { field: "projetoId", parent: "MapeadorProjeto" },
}

/** Where clause of each model that keeps only one organization's rows. Global catalogs get none. */
export function organizationScopes(organizationId: string): Map<string, Where> {
  const scopes = new Map<string, Where>([["Organization", { id: organizationId }]])
  for (const model of SCHEMA_MODELS) {
    if (model.fields.some((f) => f.name === "organizationId")) scopes.set(model.name, { organizationId })
  }
  // Children without the column are reached through their parent (required relations first).
  for (const required of [true, false]) {
    let grew = true
    while (grew) {
      grew = false
      for (const model of SCHEMA_MODELS) {
        if (scopes.has(model.name)) continue
        const link = model.parents.find((p) => (!required || p.required) && p.target !== "Organization" && scopes.has(p.target))
        if (!link) continue
        scopes.set(model.name, { [link.relation]: scopes.get(link.target)! })
        grew = true
      }
    }
  }
  // Accounts linked from another organization are members too. Set last: tables hanging from the
  // user (preferences, login history) stay with the account's home organization.
  scopes.set("User", { memberships: { some: { organizationId } } })
  return scopes
}

export const schemaModel = (name: string): SchemaModel | undefined => SCHEMA_MODELS.find((m) => m.name === name)
