/**
 * TOTVS RM › TBCs › Validação de permissões (web components/tbc-permissions). The comparison with the
 * reference models runs here, with the web's own pure helpers.
 */
import {
  fetchTbcUserProfiles,
  getProfilesSentence,
  readPermissionReports,
  suggestPermissionSentenceCode,
  validateTbcDataserver,
} from "@/actions/integrations/tbc-permissions"
import {
  findPermissionSentences,
  generatePermissionSql,
  runPermissionSentence,
  savePermissionSentence,
} from "@/actions/integrations/permission-sentence"
import { PERMISSION_MODELS, RM_SYSTEM_NAMES } from "@/config/tbc-permission-models"
import { PERMISSION_SENTENCE } from "@/config/tbc-permission-sentence"
import { getTbcById } from "@/queries/admin/tbcs"
import { MobileApiError } from "@/lib/mobile-api"
import { diffProfile, matchReportProfiles } from "@/lib/tbc-permission-compare"
import type { ParsedReportProfile } from "@/lib/tbc-permission-report"
import { normalizeSql } from "@/lib/tbc-permission/permission-sql"
import { sentenceCodeProblem } from "@/lib/tbc-permission/sentence-code"
import { stripCommentsAndStrings } from "@/lib/sql-docs/extract-tables"
import type { ChecklistContext } from "@/actions/integrations/tbc-checklist"
import { extractSentenceParameters } from "@/utils/sql-sentence-params"
import { rpc, str, type RpcModule } from "../define"

const READ = ["tbc_permissions", "read"] as const

type Uploaded = ParsedReportProfile & { fileName: string }

function modelOf(key: unknown) {
  const model = PERMISSION_MODELS.find((m) => m.key === key)
  if (!model) throw new MobileApiError(404, "NOT_FOUND", "Modelo de permissão não encontrado.")
  return model
}

/** Comparison of every reference profile of the model with every report profile sent so far. */
function compare(modelKey: unknown, profiles: Uploaded[]) {
  const model = modelOf(modelKey)
  return {
    profiles,
    assignment: matchReportProfiles(model.profiles, profiles),
    diffs: Object.fromEntries(model.profiles.map((ref) => [ref.key, profiles.map((p) => diffProfile(ref, p))])),
  }
}

const describe = (sql: string) => ({
  normalized: normalizeSql(sql),
  parameters: extractSentenceParameters(stripCommentsAndStrings(sql)),
})

export const permissions: RpcModule = {
  "permissions.screen": rpc(READ, async (ctx, tbcId: unknown) => {
    const tbc = await getTbcById(str(tbcId), ctx.organizationId, ctx.allowedClientIds)
    if (!tbc) throw new MobileApiError(404, "NOT_FOUND", "TBC não encontrado.")
    return {
      tbc: { id: tbc.id, name: tbc.name, user: tbc.user },
      models: PERMISSION_MODELS,
      systemNames: RM_SYSTEM_NAMES,
      sentence: PERMISSION_SENTENCE,
    }
  }),
  "permissions.validateDataserver": rpc(READ, (_ctx, input: unknown) =>
    validateTbcDataserver(input as { tbcId: string; dataserverCode: string; context?: ChecklistContext })
  ),
  // No `success` key in the answers below: the screen needs the flags of a failed read.
  "permissions.userProfiles": rpc(READ, async (_ctx, tbcId: unknown, codSentenca: unknown) => {
    const problem = sentenceCodeProblem(str(codSentenca))
    if (problem) throw new MobileApiError(422, "VALIDATION", problem)
    const result = await fetchTbcUserProfiles({ tbcId: str(tbcId), codSentenca: str(codSentenca) })
    return result.success
      ? { links: result.links }
      : { error: result.error, sentenceMissing: result.sentenceMissing }
  }),
  "permissions.systemSentence": rpc(READ, async () => {
    const built = await getProfilesSentence()
    return built.success
      ? { sql: built.sql, missingColumns: built.missingColumns, ...describe(built.sql) }
      : { missingLinks: built.missingLinks, error: "error" in built ? built.error : undefined }
  }),
  "permissions.rmSentences": rpc(READ, async (_ctx, tbcId: unknown) => {
    const found = await findPermissionSentences({ tbcId: str(tbcId) })
    if (!found.success) return { error: found.error, sentences: [] }
    return { sentences: found.sentences.map((s) => ({ ...s, ...describe(s.content) })) }
  }),
  "permissions.suggestCode": rpc(READ, (_ctx, tbcId: unknown) => suggestPermissionSentenceCode({ tbcId: str(tbcId) })),
  "permissions.generateSql": rpc(READ, async () => {
    const result = await generatePermissionSql()
    return result.success ? { ...result, ...describe(result.sql) } : result
  }),
  "permissions.save": rpc(["tbcs", "update"], async (_ctx, input: unknown) => {
    const result = await savePermissionSentence(input as Parameters<typeof savePermissionSentence>[0])
    if (result.success) return { sentence: { ...result.sentence, ...describe(result.sentence.content) } }
    if ("needsOverwrite" in result) return { needsOverwrite: true, error: result.error }
    throw new MobileApiError(422, "VALIDATION", result.error)
  }),
  "permissions.run": rpc(READ, (_ctx, input: unknown) =>
    runPermissionSentence(input as Parameters<typeof runPermissionSentence>[0])
  ),
  // One PDF per call ({ files: { __file } }); the app sends back what was read before.
  "permissions.report": rpc(
    READ,
    async (_ctx, form: unknown, modelKey: unknown, previous: unknown) => {
      modelOf(modelKey)
      const result = await readPermissionReports(form as FormData)
      if (!result.success) throw new MobileApiError(422, "VALIDATION", result.error)
      const before = Array.isArray(previous) ? (previous as Uploaded[]) : []
      return { ...compare(modelKey, [...before, ...result.profiles]), read: result.profiles.length, skipped: result.skipped }
    },
    { form: [0] }
  ),
}
