import { bulkDeleteUsers, createUser, deleteUser, resetUserPassword, restoreUser, setUserClients, setUserStatus, updateUser } from "@/actions/admin/users"
import { createRole, deleteRole, getRole, updateRole } from "@/actions/admin/roles"
import { listAllClientsForAssignment } from "@/actions/admin/clients"
import { getActivitySoapResponse, listActivityApiMethods, listActivityLog, listActivityStatusCodes, listActivityTipoOptions } from "@/actions/admin/activity-log"
import { deleteAiInstruction, previewAiPrompt, restoreAiInstruction, restoreAiInstructionDefault, saveAiInstruction, setAiInstructionStatus } from "@/actions/admin/ai-instructions"
import { deleteLegalDocument, restoreLegalDocument, saveLegalDocument, setLegalDocumentStatus } from "@/actions/admin/legal-documents"
import {
  createAiAssistant,
  deleteAiAssistant,
  getAiAssistants,
  moveAiAssistant,
  setAiAssistantActive,
  testAiAssistant,
  updateAiAssistant,
} from "@/actions/integrations/ai-assistants"
import { getEmailSettings, saveEmailSettings } from "@/actions/integrations/email-settings"
import { getGoogleAgendaSettings, saveGoogleAgendaSettings } from "@/actions/integrations/google-agenda"
import { getIntegrationSetting, resetIntegrationSettings, saveIntegrationSettings } from "@/actions/integrations/integration-settings"
import { reexecuteSoapLog } from "@/actions/soap"
import { listUsers } from "@/queries/admin/users"
import { listAllPermissions, listRoles } from "@/queries/admin/roles"
import { listAiInstructions } from "@/queries/ai-instructions"
import { listLegalDocuments } from "@/queries/legal-documents"
import { legalDocumentService } from "@/services/legal-document.service"
import { listAllDataservers } from "@/actions/admin/dataservers"
import { listAllProcesses } from "@/actions/admin/processes"
import { soapEndpointService } from "@/services/soap-endpoint.service"
import { ENTITY_LABELS } from "@/lib/entity-labels"
import { clientService } from "@/services/client.service"
import { tbcService } from "@/services/tbc.service"
import { INTEGRATION_LABELS, INTEGRATION_LIMITS, RETRYABLE_INTEGRATIONS } from "@/lib/integration-config-shared"
import { AI_DEFAULT_MODEL, AI_PROVIDER_LABELS, AI_RETRY_DEFAULT, AI_TIMEOUT_DEFAULT_SECONDS } from "@/lib/ai/types"
import { AI_INSTRUCTION_USAGE_LABELS, type AiInstructionUsageId } from "@/lib/ai/instruction-registry"
import { hasPermission } from "@/lib/permissions"
import type { ActivityFilters } from "@/services/activity-log.service"
import type { IntegrationKind } from "@/generated/prisma/client"
import { listParams, rpc, str, strList, type RpcModule } from "../define"

const flag = (value: unknown) => value === true
type Body = Record<string, unknown>
const object = (value: unknown): Body => (value && typeof value === "object" ? (value as Body) : {})

/** Administração: same reads and actions as app/(dashboard)/admin/*. */
/** The first assistant of the rotation — what the app's single-form AI screen edits. */
async function primaryAiAssistant() {
  const { data } = await getAiAssistants({ page: 1, pageSize: 1 })
  return data[0] ?? null
}

export const admin: RpcModule = {
  "users.page": rpc(["users", "read"], async (ctx, params: unknown) => ({
    ...(await listUsers(listParams(params), ctx.organizationId, ctx)),
    clients: hasPermission(ctx.permissions, "users", "update") ? await listAllClientsForAssignment() : [],
  })),
  "users.create": rpc(["users", "create"], (_ctx, form: FormData) => createUser(form), { form: [0] }),
  "users.update": rpc(["users", "update"], (_ctx, id: unknown, form: FormData) => updateUser(str(id), form), { form: [1] }),
  "users.delete": rpc(["users", "delete"], (_ctx, id: unknown) => deleteUser(str(id))),
  "users.bulkDelete": rpc(["users", "delete"], (_ctx, ids: unknown) => bulkDeleteUsers(strList(ids))),
  "users.restore": rpc(["users", "update"], (_ctx, id: unknown) => restoreUser(str(id))),
  "users.setStatus": rpc(["users", "update"], (_ctx, id: unknown, active: unknown) => setUserStatus(str(id), flag(active))),
  "users.setClients": rpc(["users", "update"], (_ctx, id: unknown, ids: unknown) => setUserClients(str(id), strList(ids))),
  "users.resetPassword": rpc(["users", "update"], (_ctx, id: unknown) => resetUserPassword(str(id))),

  "roles.list": rpc(["roles", "read"], (ctx) => listRoles(ctx.organizationId)),
  "roles.get": rpc(["roles", "read"], (_ctx, id: unknown) => getRole(str(id))),
  "roles.permissions": rpc(["roles", "read"], () => listAllPermissions()),
  "roles.create": rpc(["roles", "create"], (_ctx, form: FormData) => createRole(form), { form: [0] }),
  "roles.update": rpc(["roles", "update"], (_ctx, id: unknown, form: FormData) => updateRole(str(id), form), { form: [1] }),
  "roles.delete": rpc(["roles", "delete"], (_ctx, id: unknown) => deleteRole(str(id))),

  // Integration tabs: the actions check the tab's own permission.
  "settings.integration": rpc("session", async (_ctx, kind: unknown) => {
    const integration = str(kind) as IntegrationKind
    return {
      row: await getIntegrationSetting(integration),
      info: INTEGRATION_LABELS[integration],
      retryable: RETRYABLE_INTEGRATIONS.includes(integration),
      limits: INTEGRATION_LIMITS,
    }
  }),
  "settings.saveIntegration": rpc("session", (_ctx, input: unknown) =>
    saveIntegrationSettings(object(input) as Parameters<typeof saveIntegrationSettings>[0])
  ),
  "settings.resetIntegration": rpc("session", (_ctx, kind: unknown) => resetIntegrationSettings(str(kind))),
  "settings.email": rpc(["email_settings", "manage"], async () => ({ settings: await getEmailSettings() })),
  "settings.saveEmail": rpc(["email_settings", "manage"], (_ctx, form: FormData) => saveEmailSettings(form), { form: [0] }),
  "settings.agenda": rpc(["google_agenda_settings", "manage"], () => getGoogleAgendaSettings()),
  "settings.saveAgenda": rpc(["google_agenda_settings", "manage"], (_ctx, input: unknown) => saveGoogleAgendaSettings(input)),
  // Single-form screen of the app, kept working on top of the assistants: it edits the principal one.
  "settings.ai": rpc({ anyOf: [["ai_settings", "manage"], ["ai_assistants", "read"]] }, async (ctx) => {
    const primary = hasPermission(ctx.permissions, "ai_assistants", "read") ? await primaryAiAssistant() : null
    return {
      settings: primary
        ? { provider: primary.provider, model: primary.model, enabled: primary.isActive, timeoutSeconds: primary.timeoutSeconds }
        : null,
      providers: AI_PROVIDER_LABELS,
      models: AI_DEFAULT_MODEL,
      usages: AI_INSTRUCTION_USAGE_LABELS,
    }
  }),
  "settings.saveAi": rpc(["ai_assistants", "update"], async (_ctx, input: unknown) => {
    const form = object(input)
    const primary = await primaryAiAssistant()
    const body = {
      provider: form.provider,
      model: form.model,
      apiKey: form.apiKey,
      isActive: form.enabled !== false,
      timeoutSeconds: form.timeoutSeconds ?? primary?.timeoutSeconds ?? AI_TIMEOUT_DEFAULT_SECONDS,
      retryAttempts: primary?.retryAttempts ?? AI_RETRY_DEFAULT,
    }
    return primary ? updateAiAssistant(primary.id, body) : createAiAssistant(body)
  }),
  "settings.testAi": rpc(["ai_assistants", "update"], async () => {
    const primary = await primaryAiAssistant()
    return primary ? testAiAssistant(primary.id) : { success: false, error: "Nenhum assistente cadastrado" }
  }),

  "aiAssistants.list": rpc(["ai_assistants", "read"], (_ctx, params: unknown) => getAiAssistants(listParams(params))),
  "aiAssistants.create": rpc(["ai_assistants", "create"], (_ctx, body: unknown) => createAiAssistant(body)),
  "aiAssistants.update": rpc(["ai_assistants", "update"], (_ctx, id: unknown, body: unknown) => updateAiAssistant(str(id), body)),
  "aiAssistants.setStatus": rpc(["ai_assistants", "update"], (_ctx, id: unknown, active: unknown) => setAiAssistantActive(str(id), flag(active))),
  "aiAssistants.move": rpc(["ai_assistants", "update"], (_ctx, id: unknown, direction: unknown) =>
    moveAiAssistant(str(id), str(direction) === "down" ? "down" : "up")
  ),
  "aiAssistants.test": rpc(["ai_assistants", "update"], (_ctx, id: unknown) => testAiAssistant(str(id))),
  "aiAssistants.delete": rpc(["ai_assistants", "delete"], (_ctx, id: unknown) => deleteAiAssistant(str(id))),

  "aiInstructions.list": rpc(["ai_settings", "manage"], (ctx, params: unknown) => listAiInstructions(listParams(params), ctx.organizationId)),
  "aiInstructions.save": rpc(["ai_settings", "manage"], (_ctx, input: unknown, id: unknown) => saveAiInstruction(input, str(id) || undefined)),
  "aiInstructions.delete": rpc(["ai_settings", "manage"], (_ctx, id: unknown) => deleteAiInstruction(str(id))),
  "aiInstructions.restore": rpc(["ai_settings", "manage"], (_ctx, id: unknown) => restoreAiInstruction(str(id))),
  "aiInstructions.restoreDefault": rpc(["ai_settings", "manage"], (_ctx, id: unknown) => restoreAiInstructionDefault(str(id))),
  "aiInstructions.setStatus": rpc(["ai_settings", "manage"], (_ctx, id: unknown, active: unknown) => setAiInstructionStatus(str(id), flag(active))),
  "aiInstructions.preview": rpc(["ai_settings", "manage"], async (_ctx, usage: unknown) => ({
    preview: await previewAiPrompt(str(usage) as AiInstructionUsageId),
  })),

  "legal.list": rpc(["settings", "manage"], async (ctx, params: unknown) => {
    await legalDocumentService.ensurePinned(ctx.organizationId)
    return listLegalDocuments(listParams(params), ctx.organizationId)
  }),
  "legal.save": rpc(["settings", "manage"], (_ctx, input: unknown, id: unknown) => saveLegalDocument(input, str(id) || undefined)),
  "legal.delete": rpc(["settings", "manage"], (_ctx, id: unknown) => deleteLegalDocument(str(id))),
  "legal.restore": rpc(["settings", "manage"], (_ctx, id: unknown) => restoreLegalDocument(str(id))),
  "legal.setStatus": rpc(["settings", "manage"], (_ctx, id: unknown, active: unknown) => setLegalDocumentStatus(str(id), flag(active))),

  "activity.list": rpc(["activity_logs", "read"], (_ctx, page: unknown, filters: unknown, direction: unknown) => {
    const { dateFrom, dateTo, ...rest } = object(filters)
    return listActivityLog(
      Math.max(1, Number(page) || 1),
      20,
      {
        ...(rest as ActivityFilters),
        dateFrom: str(dateFrom) ? new Date(`${str(dateFrom)}T00:00:00`) : undefined,
        dateTo: str(dateTo) ? new Date(`${str(dateTo)}T23:59:59.999`) : undefined,
      },
      { field: "createdAt", direction: direction === "asc" ? "asc" : "desc" }
    )
  }),
  "activity.options": rpc(["activity_logs", "read"], async (ctx) => {
    const [clients, tbcs, tipos, methods, statusCodes, endpointTypes, dataservers, processes] = await Promise.all([
      clientService.listActiveWithTbc(ctx.organizationId, ctx.allowedClientIds),
      tbcService.listAll(ctx.organizationId, ctx.allowedClientIds),
      listActivityTipoOptions(),
      listActivityApiMethods(),
      listActivityStatusCodes(),
      soapEndpointService.listAllTypes(),
      listAllDataservers(),
      listAllProcesses(),
    ])
    return {
      clients: clients.map((c) => ({ id: c.id, name: c.name })),
      tbcs: tbcs.map((t) => ({ id: t.id, name: t.name, clientId: t.clientId })),
      tipos: [...tipos.crud, ...tipos.deletion, ...tipos.api, ...endpointTypes.map((t) => ({ value: `soap:${t.id}`, label: `SOAP — ${t.label}` }))],
      methods,
      dataserverProcesses: [
        ...dataservers.map((d) => ({ value: `dataserver:${d.id}`, label: `${d.name} (${d.code})` })),
        ...processes.map((p) => ({ value: `process:${p.id}`, label: `${p.name} (${p.code})` })),
      ],
      entities: ENTITY_LABELS,
      statusCodes,
    }
  }),
  "activity.soapResponse": rpc(["activity_logs", "read"], async (_ctx, id: unknown) => ({ response: await getActivitySoapResponse(str(id)) })),
  "activity.reexecute": rpc(["soap", "execute"], (_ctx, id: unknown) => reexecuteSoapLog(str(id))),
}
