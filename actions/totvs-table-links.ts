"use server"

import { prisma } from "@/lib/prisma"
import { updateTag } from "@/lib/cache-invalidate"
import { requirePermission } from "@/lib/rbac"
import { parseTableLinkKey, type TableLinkRow } from "@/lib/totvs-table-links"
import { tableLinkEntrySchema } from "@/schemas/totvs-table-links.schema"
import { auditService } from "@/services/audit.service"
import { totvsTableLinksService } from "@/services/totvs-table-links.service"

const ENTITY = "TotvsTableLink"
const RESOURCE = "totvs_table_links"

const label = (r: TableLinkRow) => `${r.masterTable}>${r.childTable}(${r.masterField}>${r.childField})`

function entryFrom(formData: FormData) {
  return tableLinkEntrySchema.safeParse({
    masterTable: formData.get("masterTable"),
    childTable: formData.get("childTable"),
    masterField: formData.get("masterField"),
    childField: formData.get("childField"),
  })
}

export async function createTableLink(formData: FormData) {
  try {
    await requirePermission(RESOURCE, "create")
    const parsed = entryFrom(formData)
    if (!parsed.success) return { success: false as const, error: parsed.error.issues[0]?.message ?? "Dados inválidos" }
    const entity = await totvsTableLinksService.create(parsed.data)
    await auditService.log({
      action: "CREATE",
      entity: ENTITY,
      entityId: label(entity).slice(0, 200),
      newData: { ...entity },
      notify: false,
    })
    updateTag("totvs-table-links")
    return { success: true as const }
  } catch (error) {
    return { success: false as const, error: (error as Error).message }
  }
}

export async function updateTableLink(key: string, formData: FormData) {
  try {
    await requirePermission(RESOURCE, "update")
    const current = parseTableLinkKey(String(key))
    if (!current) return { success: false as const, error: "Registro inválido" }
    const parsed = entryFrom(formData)
    if (!parsed.success) return { success: false as const, error: parsed.error.issues[0]?.message ?? "Dados inválidos" }
    const { before, after } = await totvsTableLinksService.update(current, parsed.data)
    await auditService.log({
      action: "UPDATE",
      entity: ENTITY,
      entityId: label(after).slice(0, 200),
      oldData: { ...before },
      newData: { ...after },
      notify: false,
    })
    updateTag("totvs-table-links")
    return { success: true as const }
  } catch (error) {
    return { success: false as const, error: (error as Error).message }
  }
}

export async function deleteTableLink(key: string) {
  return bulkDeleteTableLinks([key])
}

export async function bulkDeleteTableLinks(keys: string[]) {
  try {
    await requirePermission(RESOURCE, "delete")
    const parsed = (Array.isArray(keys) ? keys : [])
      .slice(0, 5000)
      .map((k) => parseTableLinkKey(String(k)))
      .filter((k): k is TableLinkRow => !!k)
    if (parsed.length === 0) return { success: false, error: "Nenhum registro selecionado" }
    const deletedCount = await totvsTableLinksService.remove(parsed)
    await auditService.log({
      action: parsed.length > 1 ? "BULK_DELETE" : "DELETE",
      entity: ENTITY,
      entityId: parsed.map(label).join(",").slice(0, 1000),
      newData: { count: deletedCount },
      notify: false,
    })
    updateTag("totvs-table-links")
    return { success: true, deletedCount, blocked: [] }
  } catch (error) {
    return { success: false, error: (error as Error).message }
  }
}

/** Table names for the "Tabela mestre / filha" filters (and the form). */
export async function searchTableLinkTables(search: string) {
  try {
    await requirePermission(RESOURCE, "read")
    return {
      success: true as const,
      tables: await totvsTableLinksService.searchTables(String(search ?? "").slice(0, 128)),
    }
  } catch (error) {
    return { success: false as const, error: (error as Error).message, tables: [] }
  }
}

/** The direct neighbours of one table, for the diagram. */
export async function getTableNeighbours(table: string) {
  await requirePermission(RESOURCE, "read")
  const name = String(table ?? "").trim().toUpperCase().slice(0, 128)
  return prisma.totvsTableLink.findMany({
    where: { OR: [{ masterTable: name }, { childTable: name }] },
    orderBy: [{ masterTable: "asc" }, { childTable: "asc" }],
    take: 60,
  })
}
