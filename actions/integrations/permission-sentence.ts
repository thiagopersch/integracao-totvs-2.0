"use server"

// The permissions Consulta SQL of a client's RM: generate it with AI, find it, save it and run it.

import { PERMISSION_SENTENCE } from "@/config/tbc-permission-sentence"
import type { WsName } from "@/lib/ws-names"
import { requirePermission } from "@/lib/rbac"
import { permissionSqlProblem, sameSql } from "@/lib/tbc-permission/permission-sql"
import { buildPermissionTree, toProfileLinks } from "@/lib/tbc-permission/permission-tree"
import { sentenceCodeProblem } from "@/lib/tbc-permission/sentence-code"
import { stripCommentsAndStrings } from "@/lib/sql-docs/extract-tables"
import { auditService } from "@/services/audit.service"
import { getPermissionTables, permissionSqlService } from "@/services/permission-sql.service"
import { restoreSentenceToTbc } from "@/services/rm-sentence.service"
import { soapEndpointService } from "@/services/soap-endpoint.service"
import { soapService } from "@/services/soap.service"
import { tbcService } from "@/services/tbc.service"
import { escapeXml } from "@/utils/soap-envelope"
import { parseReadViewResult } from "@/utils/soap-schema"
import { extractSentenceParameters } from "@/utils/sql-sentence-params"

export type RmPermissionSentence = { code: string; title: string; content: string }

const MAX_PARAMETER_LENGTH = 200

const fail = (error: unknown) => ({ success: false as const, error: (error as Error).message })

async function context(tbcId: string) {
  const { organizationId, allowedClientIds, userId } = await requirePermission("tbc_permissions", "read")
  const tbc = await tbcService.getCredentialsForRequest(tbcId, organizationId, allowedClientIds)
  return { organizationId, userId, tbc }
}

/** ReadView of the consultas of the Educacional application, coligada 0, matching `condition`. */
async function readSentences(
  { organizationId, userId, tbc }: Awaited<ReturnType<typeof context>>,
  condition: string
): Promise<RmPermissionSentence[]> {
  const wsName = (await soapEndpointService.getActiveTypeByKey("dataserver")).suffix as WsName
  const filtro = `GCONSSQL.CODCOLIGADA=${PERMISSION_SENTENCE.codColigada} AND GCONSSQL.APLICACAO='${PERMISSION_SENTENCE.codSistema}' AND ${condition}`
  const res = await soapService.execute(
    {
      tbc,
      wsName,
      method: "READVIEW",
      xml: `<ReadView>\n  <DataServerName>GlbConsSqlData</DataServerName>\n  <Filtro>${escapeXml(filtro)}</Filtro>\n</ReadView>`,
      context: { user: tbc.user },
    },
    organizationId,
    userId
  )
  return parseReadViewResult(res.xmlResponse)
    .flatMap((t) => t.rows)
    .filter((r) => r.CODSENTENCA)
    .map((r) => ({ code: r.CODSENTENCA, title: r.TITULO ?? "", content: r.SENTENCA ?? "" }))
}

const readByCode = async (ctx: Awaited<ReturnType<typeof context>>, code: string) =>
  (await readSentences(ctx, `GCONSSQL.CODSENTENCA='${code.replace(/'/g, "''")}'`))[0] ?? null

export async function generatePermissionSql() {
  try {
    const { organizationId } = await requirePermission("tbc_permissions", "read")
    return { success: true as const, ...(await permissionSqlService.generate(organizationId)) }
  } catch (error) {
    return fail(error)
  }
}

/** Consultas of the client's RM that read the user's profiles — the screen compares them with its SQL. */
export async function findPermissionSentences(input: { tbcId: string }) {
  try {
    const sentences = await readSentences(await context(input.tbcId), "GCONSSQL.SENTENCA LIKE '%GUSRPERFIL%'")
    return { success: true as const, sentences }
  } catch (error) {
    return fail(error)
  }
}

/** Registers the consulta in the client's RM (SaveRecord) and reads it back to confirm. */
export async function savePermissionSentence(input: { tbcId: string; code: string; sql: string; overwrite?: boolean }) {
  try {
    await requirePermission("tbcs", "update")
    const ctx = await context(input.tbcId)
    const code = input.code.trim().toUpperCase()
    const problem = sentenceCodeProblem(code) ?? permissionSqlProblem(input.sql, await getPermissionTables())
    if (problem) throw new Error(problem)

    const current = await readByCode(ctx, code)
    if (current && current.title !== PERMISSION_SENTENCE.title) {
      throw new Error(`O código ${code} já é usado pela consulta "${current.title}". Escolha outro.`)
    }
    if (current && !sameSql(current.content, input.sql) && !input.overwrite) {
      return {
        success: false as const,
        error: `A consulta ${code} já existe com outro conteúdo.`,
        needsOverwrite: true,
      }
    }

    await restoreSentenceToTbc(
      { ...ctx.tbc, id: input.tbcId },
      {
        codeSentence: code,
        codColigada: String(PERMISSION_SENTENCE.codColigada),
        codSystem: PERMISSION_SENTENCE.codSistema,
        nameSentence: PERMISSION_SENTENCE.title,
        contentSentence: input.sql,
      },
      ctx.organizationId
    )
    const saved = await readByCode(ctx, code)
    if (!saved || !sameSql(saved.content, input.sql)) {
      throw new Error("O RM não confirmou a gravação da consulta. Confira em Gestão › Consultas SQL.")
    }
    await auditService.log({
      action: current ? "UPDATE" : "CREATE",
      entity: "RmSentence",
      entityId: code,
      organizationId: ctx.organizationId,
      userId: ctx.userId,
      newData: { tbc: ctx.tbc.name, client: ctx.tbc.clientName, title: PERMISSION_SENTENCE.title },
    })
    return { success: true as const, sentence: saved }
  } catch (error) {
    return fail(error)
  }
}

/** Runs the consulta registered in the RM. The SQL is read from the RM, never taken from the browser. */
export async function runPermissionSentence(input: {
  tbcId: string
  code: string
  parameters: Record<string, string>
}) {
  try {
    const ctx = await context(input.tbcId)
    const code = input.code.trim().toUpperCase()
    const codeProblem = sentenceCodeProblem(code)
    if (codeProblem) throw new Error(codeProblem)

    const sentence = await readByCode(ctx, code)
    if (!sentence) throw new Error(`A consulta ${code} não existe no RM. Salve antes de executar.`)
    const problem = permissionSqlProblem(sentence.content, await getPermissionTables())
    if (problem) throw new Error(`A consulta ${code} do RM não pode ser executada por aqui: ${problem}`)

    // A value is required for every parameter; a blank space counts as a value.
    const parameters = extractSentenceParameters(stripCommentsAndStrings(sentence.content)).map((name) => {
      const value = input.parameters[name]
      if (typeof value !== "string" || value === "") throw new Error(`Informe o valor do parâmetro ${name}`)
      if (/[;=]/.test(value) || value.length > MAX_PARAMETER_LENGTH)
        throw new Error(`Valor inválido no parâmetro ${name}`)
      return `${name}=${value}`
    })

    const wsName = (await soapEndpointService.getActiveTypeByKey("consulta")).suffix as WsName
    const res = await soapService.execute(
      {
        tbc: ctx.tbc,
        wsName,
        method: "REALIZARCONSULTASQL",
        xml: `<RealizarConsultaSQL>\n  <codSentenca>${escapeXml(code)}</codSentenca>\n  <codColigada>${PERMISSION_SENTENCE.codColigada}</codColigada>\n  <codSistema>${PERMISSION_SENTENCE.codSistema}</codSistema>\n  <parameters>${escapeXml(parameters.join(";"))}</parameters>\n</RealizarConsultaSQL>`,
        context: { user: ctx.tbc.user },
      },
      ctx.organizationId,
      ctx.userId
    )
    const rows = parseReadViewResult(res.xmlResponse).flatMap((t) => t.rows)
    return { success: true as const, links: toProfileLinks(rows), tree: buildPermissionTree(rows), rows: rows.length }
  } catch (error) {
    return fail(error)
  }
}
