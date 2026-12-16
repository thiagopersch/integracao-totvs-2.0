import { createShareLink, deleteShareLink, getShareLinksPageData, listShareLinkAccesses, renewShareLink, revokeShareLink, rotateShareLink, setShareLinkActive, updateShareLink } from "@/actions/admin/share-links"
import { createReportSchedule, deleteReportSchedule, getReportScheduleHistory, getReportSchedulesPageData, previewReportSchedule, runReportScheduleNow, setReportScheduleActive, updateReportSchedule } from "@/actions/demand-report-schedules"
import { createSheetSync, deleteSheetSync, getSheetSyncsPageData, runSheetSyncNow, setSheetSyncActive, updateSheetSync } from "@/actions/demand-sheet-syncs"
import { testGoogleSheetAccess, saveGoogleSettings } from "@/actions/integrations/google-settings"
import { testCieloPayment, type CieloPaymentInput } from "@/actions/integrations/cielo"
import { getDemandPeriodOptions } from "@/actions/demands"
import { createMessageTemplate, deleteMessageTemplate, duplicateMessageTemplate, getMessageTemplate, sendTestMessageTemplate, setMessageTemplateActive, updateMessageTemplate, uploadMessageTemplateImage } from "@/actions/message-templates"
import { listMessageTemplates } from "@/queries/message-templates"
import { createDefaultBlock } from "@/lib/message-templates/block-tree-utils"
import { defaultTemplate } from "@/lib/message-templates/defaults"
import { renderBlockTree, wrapPreviewDocument } from "@/lib/message-templates/render-email"
import { fillTemplateHtml } from "@/lib/message-templates/interpolate"
import { exampleClients, exampleVariables, variableGroupsForEvent } from "@/lib/message-templates/variable-catalog"
import { whatsappToHtml } from "@/lib/message-templates/whatsapp"
import { interpolate } from "@/lib/message-templates/interpolate"
import type { BlockTree } from "@/lib/message-templates/block-types"
import type { MessageTemplateEvent, MessageTemplateScope } from "@/lib/message-templates/events"
import { listParams, rpc, str, type RpcModule } from "../define"

const flag = (value: unknown) => value === true

/** Integrações: same actions as app/(dashboard)/integrations/*. */
export const integrations: RpcModule = {
  "shareLinks.page": rpc(["share_links", "read"], (_ctx, params: unknown) => getShareLinksPageData(listParams(params))),
  "shareLinks.create": rpc(["share_links", "create"], (_ctx, input: unknown) => createShareLink(input)),
  "shareLinks.update": rpc(["share_links", "update"], (_ctx, id: unknown, input: unknown) => updateShareLink(str(id), input)),
  "shareLinks.renew": rpc(["share_links", "update"], (_ctx, id: unknown, input: unknown) => renewShareLink(str(id), input)),
  "shareLinks.setActive": rpc(["share_links", "update"], (_ctx, id: unknown, active: unknown) => setShareLinkActive(str(id), flag(active))),
  "shareLinks.revoke": rpc(["share_links", "revoke"], (_ctx, id: unknown) => revokeShareLink(str(id))),
  "shareLinks.rotate": rpc(["share_links", "revoke"], (_ctx, id: unknown) => rotateShareLink(str(id))),
  "shareLinks.delete": rpc(["share_links", "delete"], (_ctx, id: unknown) => deleteShareLink(str(id))),
  "shareLinks.accesses": rpc(["share_links", "read"], (_ctx, id: unknown) => listShareLinkAccesses(str(id))),

  "reportSchedules.page": rpc(["report_schedules", "read"], () => getReportSchedulesPageData()),
  "reportSchedules.create": rpc(["report_schedules", "create"], (_ctx, input: unknown) => createReportSchedule(input)),
  "reportSchedules.update": rpc(["report_schedules", "update"], (_ctx, id: unknown, input: unknown) => updateReportSchedule(str(id), input)),
  "reportSchedules.setActive": rpc(["report_schedules", "update"], (_ctx, id: unknown, active: unknown) => setReportScheduleActive(str(id), flag(active))),
  "reportSchedules.delete": rpc(["report_schedules", "delete"], (_ctx, id: unknown) => deleteReportSchedule(str(id))),
  "reportSchedules.preview": rpc(["report_schedules", "read"], (_ctx, id: unknown) => previewReportSchedule(str(id))),
  // The outcome of a send (also a failed one) goes back whole, with its message.
  "reportSchedules.run": rpc(["report_schedules", "execute"], async (_ctx, id: unknown) => ({ run: await runReportScheduleNow(str(id)) })),
  "reportSchedules.history": rpc(["report_schedules", "read"], (_ctx, id: unknown) => getReportScheduleHistory(str(id))),

  "sheetSyncs.page": rpc(["sheet_syncs", "read"], (_ctx, params: unknown) => getSheetSyncsPageData(listParams(params))),
  "sheetSyncs.years": rpc(["sheet_syncs", "read"], () => getDemandPeriodOptions()),
  "sheetSyncs.create": rpc(["sheet_syncs", "create"], (_ctx, input: unknown) => createSheetSync(input)),
  "sheetSyncs.update": rpc(["sheet_syncs", "update"], (_ctx, id: unknown, input: unknown) => updateSheetSync(str(id), input)),
  "sheetSyncs.setActive": rpc(["sheet_syncs", "update"], (_ctx, id: unknown, active: unknown) => setSheetSyncActive(str(id), flag(active))),
  "sheetSyncs.delete": rpc(["sheet_syncs", "delete"], (_ctx, id: unknown) => deleteSheetSync(str(id))),
  "sheetSyncs.run": rpc(["sheet_syncs", "execute"], async (_ctx, id: unknown, reference: unknown) => ({
    run: await runSheetSyncNow(str(id), reference as { year: number; month: number }),
  })),
  "sheetSyncs.testAccess": rpc(["sheet_syncs", "read"], (_ctx, url: unknown) => testGoogleSheetAccess(str(url))),
  "sheetSyncs.saveGoogle": rpc(["integrations", "execute"], (_ctx, input: unknown) => saveGoogleSettings(input)),

  "messageTemplates.list": rpc(["message_templates", "read"], (ctx, params: unknown) =>
    listMessageTemplates(listParams(params), { organizationId: ctx.organizationId, userId: ctx.userId, isAdmin: ctx.isAdmin })
  ),
  "messageTemplates.get": rpc(["message_templates", "read"], (_ctx, id: unknown) => getMessageTemplate(str(id))),
  "messageTemplates.create": rpc(["message_templates", "create"], (_ctx, input: unknown) => createMessageTemplate(input)),
  "messageTemplates.update": rpc(["message_templates", "update"], (_ctx, id: unknown, input: unknown) => updateMessageTemplate(str(id), input)),
  "messageTemplates.setActive": rpc(["message_templates", "update"], (_ctx, id: unknown, active: unknown) => setMessageTemplateActive(str(id), flag(active))),
  "messageTemplates.duplicate": rpc(["message_templates", "create"], (_ctx, id: unknown) => duplicateMessageTemplate(str(id))),
  "messageTemplates.delete": rpc(["message_templates", "delete"], (_ctx, id: unknown) => deleteMessageTemplate(str(id))),
  "messageTemplates.sendTest": rpc(["message_templates", "read"], (_ctx, id: unknown) => sendTestMessageTemplate(str(id))),
  "messageTemplates.variables": rpc(["message_templates", "read"], (_ctx, event: unknown, scope: unknown) =>
    variableGroupsForEvent(str(event) as MessageTemplateEvent, str(scope) as MessageTemplateScope)
  ),
  "messageTemplates.defaults": rpc(["message_templates", "read"], (_ctx, event: unknown, scope: unknown) =>
    defaultTemplate(str(event) as MessageTemplateEvent, str(scope) as MessageTemplateScope)
  ),
  "messageTemplates.newBlock": rpc(["message_templates", "read"], (_ctx, type: unknown, tree: unknown) =>
    createDefaultBlock(str(type) as Parameters<typeof createDefaultBlock>[0], Array.isArray(tree) ? (tree as BlockTree) : [])
  ),
  "messageTemplates.uploadImage": rpc(["message_templates", "update"], (_ctx, input: unknown) => {
    const { name, mimeType, base64 } = (input ?? {}) as Record<string, unknown>
    const form = new FormData()
    form.set("file", new File([Buffer.from(str(base64), "base64")], str(name) || "imagem.png", { type: str(mimeType) }))
    return uploadMessageTemplateImage(form)
  }),
  // Same rendering as the web's preview dialog.
  "messageTemplates.preview": rpc(["message_templates", "read"], (_ctx, input: unknown) => {
    const data = (input ?? {}) as {
      channel?: string
      content?: BlockTree
      bodyText?: string
      scope?: MessageTemplateScope
      emailWidth?: number
      withExamples?: boolean
    }
    const examples = exampleVariables()
    if (data.channel === "WHATSAPP") {
      const text = data.withExamples ? interpolate(data.bodyText ?? "", examples, { escape: false }) : (data.bodyText ?? "")
      return { html: wrapPreviewDocument(whatsappToHtml(text)) }
    }
    const html = renderBlockTree(Array.isArray(data.content) ? data.content : [], { baseUrl: "", emailWidth: data.emailWidth })
    const clients = data.scope === "ALL_CLIENTS" ? exampleClients() : undefined
    return { html: wrapPreviewDocument(data.withExamples ? fillTemplateHtml(html, examples, clients) : html, data.emailWidth) }
  }),

  "cielo.test": rpc(["cielo", "execute"], async (_ctx, input: unknown) => ({
    response: await testCieloPayment(input as CieloPaymentInput),
  })),
}
