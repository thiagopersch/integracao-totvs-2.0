"use server"

import { env } from "@/config/app.config"
import { prisma } from "@/lib/prisma"
import { requirePermission } from "@/lib/rbac"
import { auditService } from "@/services/audit.service"
import { lookupSentenceContent, restoreSentenceToTbc } from "@/services/rm-sentence.service"

const MAX_TARGETS = 20

export type PublishKey = { sentenceId: string; codColigada: string; codSystem: string }

/** The RM stores line breaks its own way: they alone are not a difference. */
const normalize = (text: string) => text.replace(/\r\n/g, "\n").trim()

async function load(key: PublishKey) {
  // Writes into the clients' RM: the strict permission, whatever the security setting says.
  const ctx = await requirePermission("soap", "write")
  const sentence = await prisma.sentence.findFirst({ where: { id: key.sentenceId, organizationId: ctx.organizationId, deletedAt: null }, omit: { content: false } })
  if (!sentence) throw new Error("Sentença não encontrada")
  if (!sentence.content?.trim()) throw new Error("A sentença não tem conteúdo para publicar")
  if (!/^\d+$/.test(key.codColigada.trim()) || !key.codSystem.trim()) throw new Error("Informe a coligada (número) e o sistema")
  return { ctx, sentence, content: sentence.content }
}

function targets(organizationId: string, allowedClientIds: string[], tbcIds?: string[]) {
  return prisma.tbc.findMany({
    where: { organizationId, clientId: { in: allowedClientIds }, status: true, deletedAt: null, ...(tbcIds ? { id: { in: tbcIds } } : {}) },
    orderBy: { name: "asc" },
    include: { client: { select: { name: true } } },
  })
}

type Target = Awaited<ReturnType<typeof targets>>[number]

function current(tbc: Target, key: PublishKey, codSentenca: string, organizationId: string) {
  return lookupSentenceContent(
    { codColigada: Number(key.codColigada), codSistema: key.codSystem.trim(), codSentenca },
    tbc,
    organizationId,
    { user: tbc.user }
  )
}

export async function listPublishTargets() {
  const { organizationId, allowedClientIds } = await requirePermission("soap", "write")
  const list = await targets(organizationId, allowedClientIds)
  return list.map((t) => ({ id: t.id, name: t.name, client: t.client?.name ?? "" }))
}

/** Reads the sentence on one TBC. One call per TBC, so a slow one doesn't hold the others. */
export async function compareSentenceOnTbc(key: PublishKey, tbcId: string) {
  try {
    const { ctx, sentence, content } = await load(key)
    const [tbc] = await targets(ctx.organizationId, ctx.allowedClientIds, [tbcId])
    if (!tbc) return { status: "error" as const, error: "TBC não encontrado" }
    const found = await current(tbc, key, sentence.code, ctx.organizationId)
    if (found === null) return { status: "missing" as const, local: content, remote: "" }
    const status = normalize(found) === normalize(content) ? ("same" as const) : ("different" as const)
    return { status, local: content, remote: found }
  } catch (error) {
    return { status: "error" as const, error: (error as Error).message }
  }
}

export async function publishSentence(key: PublishKey, tbcIds: string[]) {
  const { ctx, sentence, content } = await load(key)
  if (tbcIds.length === 0 || tbcIds.length > MAX_TARGETS) throw new Error(`Escolha de 1 a ${MAX_TARGETS} TBCs`)
  const list = await targets(ctx.organizationId, ctx.allowedClientIds, tbcIds)
  const results: { tbcId: string; name: string; ok: boolean; error?: string }[] = []

  // One at a time: a failure is seen before the next client's RM is touched.
  for (const tbc of list) {
    try {
      // Read again right before writing: what gets replaced is kept in the audit log.
      const previous = await current(tbc, key, sentence.code, ctx.organizationId)
      await restoreSentenceToTbc(
        tbc,
        { codeSentence: sentence.code, codColigada: key.codColigada.trim(), codSystem: key.codSystem.trim(), nameSentence: sentence.name, contentSentence: content },
        ctx.organizationId
      )
      await auditService.log({
        action: "UPDATE",
        entity: "SentencePublish",
        entityId: sentence.id,
        oldData: { tbc: tbc.name, content: previous },
        newData: { tbc: tbc.name, codColigada: key.codColigada, codSystem: key.codSystem, content },
      })
      results.push({ tbcId: tbc.id, name: tbc.name, ok: true })
    } catch (error) {
      results.push({ tbcId: tbc.id, name: tbc.name, ok: false, error: (error as Error).message })
    }
  }
  return { results, simulated: env.RM_SENTENCE_SERVICE_MODE === "mock" }
}
