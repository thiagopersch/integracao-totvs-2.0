import type { SortParams } from "@/types/common"

/**
 * Lists of records that can be switched off show the active ones first, whatever column is sorted —
 * except when the person sorts by that column itself.
 */
// `any`: the result goes into the `orderBy` of many different Prisma models.
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export function activeFirst(field: string, orderBy: object | object[], sort?: SortParams | null): any[] {
  const list = Array.isArray(orderBy) ? orderBy : [orderBy]
  return sort?.field === field ? list : [{ [field]: "desc" }, ...list]
}

/** Entities of BaseRepository with an on/off column, and the column used for the alphabetical order. */
export const ACTIVATABLE: Record<string, { active: string; alphabetical?: string }> = {
  User: { active: "status", alphabetical: "name" },
  Client: { active: "status" },
  Tbc: { active: "status" },
  Filter: { active: "status" },
  SentenceCategory: { active: "status", alphabetical: "name" },
  Sentence: { active: "status" },
  DataSourceCategory: { active: "status" },
  DataSource: { active: "status" },
  Analyst: { active: "status", alphabetical: "name" },
  Branch: { active: "status" },
  Requester: { active: "status" },
  AiInstruction: { active: "status" },
  LegalDocument: { active: "status", alphabetical: "title" },
  CustomFieldDefinition: { active: "status" },
}
