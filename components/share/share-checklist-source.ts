import type { ChecklistDataSource, ChecklistTarget } from "@/lib/tbc-checklist-source"

type Op = "view" | "records" | "related"

/**
 * The share link's checklist source: every read goes to the link's own route, which re-checks it
 * against the saved checklist. ReadRecord keys come back from the server with a proof — remembered
 * here and sent back with the key, so only keys the server issued can be read.
 */
export function createShareChecklistSource(publicId: string): ChecklistDataSource {
  const proofs = new Map<string, string>()
  const proofKey = (target: ChecklistTarget, code: string, primaryKey: string) => `${target.checklistId}|${target.processoId}|${code}|${primaryKey}`

  async function call<T>(op: Op, target: ChecklistTarget, dataserverCode: string, body: Record<string, unknown>): Promise<T> {
    const response = await fetch(`/api/share/${publicId}/checklist`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      cache: "no-store",
      body: JSON.stringify({ op, ...target, dataserverCode, ...body }),
    })
    if (response.status === 401) {
      return { success: false, error: "Sua sessão expirou. Abra o link novamente.", permissionDenied: false } as T
    }
    if (response.status === 429) {
      return { success: false, error: "Muitas consultas em pouco tempo. Aguarde um instante e tente de novo.", permissionDenied: false } as T
    }
    if (!response.ok) return { success: false, error: "Não foi possível consultar o checklist.", permissionDenied: false } as T
    return (await response.json()) as T
  }

  const proofOf = (target: ChecklistTarget, code: string, primaryKey: string) => proofs.get(proofKey(target, code, primaryKey)) ?? ""

  return {
    async mainView(input, target) {
      const result = await call<Awaited<ReturnType<ChecklistDataSource["mainView"]>> & { proofs?: string[] }>("view", target, input.dataserverCode, {
        links: input.links,
      })
      if (result.success && result.proofs) {
        result.primaryKeys.forEach((primaryKey, index) => proofs.set(proofKey(target, input.dataserverCode, primaryKey), result.proofs![index]))
      }
      return result
    },
    mainRecords(input, target) {
      return call("records", target, input.dataserverCode, {
        primaryKeys: input.primaryKeys.map((primaryKey) => ({ primaryKey, proof: proofOf(target, input.dataserverCode, primaryKey) })),
      })
    },
    relatedTable(input, target) {
      return call("related", target, input.dataserverCode, {
        tableNames: input.tables.map((table) => table.name),
        parents: input.parents.map((parent) => ({
          key: parent.key,
          primaryKey: parent.primaryKey,
          proof: proofOf(target, input.dataserverCode, parent.primaryKey),
        })),
      })
    },
  }
}
