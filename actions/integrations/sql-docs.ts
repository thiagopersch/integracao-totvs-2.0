"use server"

import { z } from "zod"
import { formatBackupFilterLabel } from "@/lib/backup-filter-label"
import { prisma } from "@/lib/prisma"
import { hasPermission } from "@/lib/permissions"
import { requirePermission } from "@/lib/rbac"
import { countDictionaryRows, listSentencesForDocs } from "@/queries/sql-docs"
import { MAX_SENTENCES_PER_IMPORT } from "@/lib/sql-docs/types"

const idsSchema = z.array(z.string().min(1)).min(1).max(MAX_SENTENCES_PER_IMPORT)

/** Keeps the order the user picked and drops rows without SQL. */
function toImport(ids: string[], rows: { id: string; code: string; name: string; sql: string | null }[]) {
  const byId = new Map(rows.map((row) => [row.id, row]))
  const items = ids.flatMap((id) => {
    const row = byId.get(id)
    return row?.sql?.trim() ? [{ id, code: row.code, name: row.name, sql: row.sql }] : []
  })
  return { success: true as const, items, skipped: ids.length - items.length }
}

/** Data the page needs on load: sentences to pick from and whether the dictionary was imported. */
export async function getSqlDocsPageData() {
  try {
    const { organizationId, permissions } = await requirePermission("sql_docs", "execute")
    const canReadSentences = hasPermission(permissions, "sentences", "read")
    const [sentences, dictionaryRows] = await Promise.all([canReadSentences ? listSentencesForDocs(organizationId) : Promise.resolve([]), countDictionaryRows()])
    return {
      success: true as const,
      sentences: sentences.map((s) => ({ id: s.id, code: s.code, name: s.name, category: s.category?.name ?? null })),
      dictionaryRows,
      canReadBackups: hasPermission(permissions, "backups", "read"),
    }
  } catch (error) {
    return { success: false as const, error: (error as Error).message }
  }
}

/** SQL of one sentence, loaded when the user picks it. */
export async function getSentenceSql(id: string) {
  try {
    const { organizationId } = await requirePermission("sentences", "read")
    const sentence = await prisma.sentence.findFirst({
      where: { id: String(id), organizationId, deletedAt: null },
      select: { code: true, name: true, content: true },
    })
    if (!sentence) return { success: false as const, error: "Sentença não encontrada" }
    if (!sentence.content?.trim()) return { success: false as const, error: "A sentença não possui SQL cadastrado" }
    return { success: true as const, ...sentence, content: sentence.content }
  } catch (error) {
    return { success: false as const, error: (error as Error).message }
  }
}

/** SQL of the picked sentences, in one call (server actions run one at a time on the client). */
export async function getSentenceSqls(ids: string[]) {
  try {
    const { organizationId } = await requirePermission("sentences", "read")
    const picked = idsSchema.parse(ids)
    const rows = await prisma.sentence.findMany({
      where: { id: { in: picked }, organizationId, deletedAt: null },
      select: { id: true, code: true, name: true, content: true },
    })
    return toImport(picked, rows.map((r) => ({ id: r.id, code: r.code, name: r.name, sql: r.content })))
  } catch (error) {
    return { success: false as const, error: (error as Error).message }
  }
}

/** Active backup filters of one client that have at least one sentence saved. */
export async function listBackupFiltersForDocs(clientId: string) {
  try {
    const { organizationId, allowedClientIds } = await requirePermission("backups", "read")
    if (!allowedClientIds.includes(clientId)) return { success: false as const, error: "Cliente fora do seu escopo de acesso" }
    const filters = await prisma.filter.findMany({
      where: { organizationId, clientId, status: true, deletedAt: null, backups: { some: { isLatest: true, deletedAt: null } } },
      select: { id: true, filter: true, client: { select: { name: true } }, tbc: { select: { name: true } } },
      orderBy: [{ tbc: { name: "asc" } }, { filter: "asc" }],
    })
    return {
      success: true as const,
      filters: filters.map((f) => ({ id: f.id, label: formatBackupFilterLabel({ clientName: f.client.name, tbcName: f.tbc.name, filter: f.filter }) })),
    }
  } catch (error) {
    return { success: false as const, error: (error as Error).message }
  }
}

/** Current version of each sentence saved by one filter (without the SQL). */
export async function listBackupSentencesForDocs(filterId: string) {
  try {
    const { organizationId, allowedClientIds } = await requirePermission("backups", "read")
    const sentences = await prisma.backup.findMany({
      where: {
        filterId: String(filterId),
        organizationId,
        isLatest: true,
        deletedAt: null,
        filter: { clientId: { in: allowedClientIds }, deletedAt: null },
      },
      select: { id: true, codColigada: true, codSystem: true, codeSentence: true, nameSentence: true },
      orderBy: [{ codeSentence: "asc" }, { codColigada: "asc" }, { codSystem: "asc" }],
    })
    return {
      success: true as const,
      sentences: sentences.map((s) => ({ id: s.id, code: s.codeSentence ?? "", label: `${s.codColigada ?? "-"}/${s.codSystem ?? "-"} · ${s.codeSentence ?? ""} - ${s.nameSentence ?? ""}` })),
    }
  } catch (error) {
    return { success: false as const, error: (error as Error).message }
  }
}

export async function getBackupSqls(ids: string[]) {
  try {
    const { organizationId, allowedClientIds } = await requirePermission("backups", "read")
    const picked = idsSchema.parse(ids)
    const rows = await prisma.backup.findMany({
      where: { id: { in: picked }, organizationId, deletedAt: null, filter: { clientId: { in: allowedClientIds }, deletedAt: null } },
      select: { id: true, codeSentence: true, nameSentence: true, contentSentence: true },
    })
    return toImport(picked, rows.map((r) => ({ id: r.id, code: r.codeSentence ?? "", name: r.nameSentence ?? "", sql: r.contentSentence })))
  } catch (error) {
    return { success: false as const, error: (error as Error).message }
  }
}
