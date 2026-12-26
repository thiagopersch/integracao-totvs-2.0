import { activeFirst } from "@/lib/list-order"
import { prisma } from "@/lib/prisma";
import { findBlockingReferences, formatBlockingReferences, type BlockingReference } from "@/lib/entity-relations";
import { DEFAULT_EMAIL_WIDTH, renderBlockTree } from "@/lib/message-templates/render-email";
import type { BlockTree } from "@/lib/message-templates/block-types";
import type { MessageChannel, MessageTemplateEvent, Prisma } from "@/generated/prisma/client";
import type { MessageTemplateInput } from "@/schemas/message-template.schema";
import type { ListParams } from "@/types/common";
import type { BulkDeleteResult } from "@/repositories/base.repository";
import { safeOrderBy } from "@/lib/sort";
import { normalizeUsageThresholds } from "@/lib/contract-usage";
import { isAccountEvent, supportsCc, supportsUsageThresholds } from "@/lib/message-templates/events";
import { hasPermission } from "@/lib/permissions";
import { isAdminScope, listRecordUsers, visibleWhere } from "@/lib/record-access";
import type { RequestContext } from "@/lib/tenant";

/** Who is asking: admins see every template; others the ones they created or were released (lib/record-access.ts). */
export type MessageTemplateScope = Pick<RequestContext, "organizationId" | "userId" | "role"> & { permissions?: string[] };

/**
 * A password e-mail carries the reset link: whoever could rewrite it could send that link elsewhere and
 * take over any account, so it takes the security permission.
 */
function assertMayWrite(scope: MessageTemplateScope, ...events: MessageTemplateEvent[]) {
  if (events.some(isAccountEvent) && !hasPermission(scope.permissions ?? [], "security_settings", "manage")) {
    throw new Error("Modelos de e-mail de conta exigem a permissão de Segurança");
  }
}

const ownedWhere = async (scope: MessageTemplateScope): Promise<Prisma.MessageTemplateWhereInput> => ({
  organizationId: scope.organizationId,
  ...(await visibleWhere<Prisma.MessageTemplateWhereInput>(scope, "MESSAGE_TEMPLATE")),
});

const SORTABLE_FIELDS = new Set(["name", "channel", "event", "scope", "isActive", "updatedAt", "createdAt"]);

/** Only the fields of the template's own channel are kept (an email template has no bodyText, etc.). */
function toData(input: MessageTemplateInput) {
  const isEmail = input.channel === "EMAIL";
  return {
    name: input.name,
    channel: input.channel,
    event: input.event,
    scope: isEmail ? input.scope : ("PER_CLIENT" as const),
    isActive: input.isActive,
    subject: isEmail ? input.subject : "",
    content: isEmail ? (input.content as Prisma.InputJsonValue) : ([] as Prisma.InputJsonValue),
    attachments: (isEmail ? input.attachments : []) as unknown as Prisma.InputJsonValue,
    emailWidth: isEmail ? input.emailWidth : DEFAULT_EMAIL_WIDTH,
    ccEmails: supportsCc(input.event, input.channel) ? [...new Set(input.ccEmails)] : [],
    usageThresholds: supportsUsageThresholds(input.event, input.scope, input.channel) ? normalizeUsageThresholds(input.usageThresholds) : [],
    bodyHtml: isEmail ? renderBlockTree(input.content as BlockTree, { emailWidth: input.emailWidth }) : "",
    bodyText: isEmail ? "" : input.bodyText,
  };
}

export const messageTemplateService = {
  async list(params: ListParams, scope: MessageTemplateScope) {
    const page = params.page || 1;
    const pageSize = params.pageSize || 10;
    const filters = params.filters ?? {};
    const where: Prisma.MessageTemplateWhereInput = {
      ...(await ownedWhere(scope)),
      deletedAt: null,
      ...(params.search ? { name: { contains: params.search, mode: "insensitive" } } : {}),
      ...(filters.channel ? { channel: filters.channel as MessageChannel } : {}),
      ...(filters.event ? { event: filters.event as MessageTemplateEvent } : {}),
      ...(filters.status ? { isActive: filters.status === "active" } : {}),
    };
    const orderBy =
      params.sort && SORTABLE_FIELDS.has(params.sort.field)
        ? safeOrderBy(params.sort)
        : { name: "asc" as const };

    const [data, total] = await Promise.all([
      prisma.messageTemplate.findMany({
        where,
        orderBy: activeFirst("isActive", orderBy, params.sort),
        skip: (page - 1) * pageSize,
        take: pageSize,
        select: { id: true, name: true, channel: true, event: true, scope: true, subject: true, isActive: true, updatedAt: true, createdByUserId: true },
      }),
      prisma.messageTemplate.count({ where }),
    ]);
    // Admins see every template, so they also get who each one belongs to (owner + users it was released to).
    const users = isAdminScope(scope)
      ? await listRecordUsers(scope.organizationId, "MESSAGE_TEMPLATE", data.map((row) => ({ id: row.id, ownerId: row.createdByUserId })))
      : new Map();
    // eslint-disable-next-line @typescript-eslint/no-unused-vars -- the owner id is dropped from the response
    const rows = data.map(({ createdByUserId: _owner, ...row }) => ({ ...row, users: users.get(row.id) ?? [] }));
    return { data: rows, meta: { page, pageSize, total, totalPages: Math.ceil(total / pageSize) } };
  },

  /** Unscoped (organization-wide): for the unattended jobs that send on behalf of a stored schedule. Users go through `getOwned`. */
  async getById(id: string, organizationId: string) {
    return prisma.messageTemplate.findFirst({ where: { id, organizationId, deletedAt: null } });
  },

  /** The template, only if the user owns it (admins: any of the organization). */
  async getOwned(id: string, scope: MessageTemplateScope) {
    return prisma.messageTemplate.findFirst({ where: { id, ...(await ownedWhere(scope)), deletedAt: null } });
  },

  /**
   * Active EMAIL templates offered by the report schedules: every DEMAND_REPORT template plus the
   * ALL_CLIENTS CONTRACT_USAGE ones (per-client consumption emails are sent automatically).
   */
  async listReportScheduleTemplates(scope: MessageTemplateScope) {
    return prisma.messageTemplate.findMany({
      where: {
        ...(await ownedWhere(scope)),
        channel: "EMAIL",
        isActive: true,
        deletedAt: null,
        OR: [{ event: "DEMAND_REPORT" }, { event: "CONTRACT_USAGE", scope: "ALL_CLIENTS" }],
      },
      orderBy: { name: "asc" },
      select: { id: true, name: true, event: true, scope: true },
    });
  },

  /**
   * Active PER_CLIENT consumption e-mails that choose their own thresholds (newest first). When there
   * are any, they drive the automatic client e-mails instead of the legacy "80%+ on every demand".
   */
  async listUsageThresholdTemplates(organizationId: string) {
    return prisma.messageTemplate.findMany({
      where: {
        organizationId,
        event: "CONTRACT_USAGE",
        channel: "EMAIL",
        scope: "PER_CLIENT",
        isActive: true,
        deletedAt: null,
        NOT: { usageThresholds: { isEmpty: true } },
      },
      orderBy: { updatedAt: "desc" },
    });
  },

  /**
   * Newest active PER_CLIENT template for an (event, channel) pair — the one used by the automatic
   * sends. ALL_CLIENTS templates are only sent by the report schedules that reference them.
   */
  async findActive(organizationId: string, event: MessageTemplateEvent, channel: MessageChannel) {
    return prisma.messageTemplate.findFirst({
      where: { organizationId, event, channel, scope: "PER_CLIENT", isActive: true, deletedAt: null },
      orderBy: { updatedAt: "desc" },
    });
  },

  async create(input: MessageTemplateInput, scope: MessageTemplateScope) {
    assertMayWrite(scope, input.event);
    return prisma.messageTemplate.create({
      data: { ...toData(input), organizationId: scope.organizationId, createdByUserId: scope.userId },
    });
  },

  async update(id: string, input: MessageTemplateInput, scope: MessageTemplateScope) {
    const existing = await this.getOwned(id, scope);
    if (!existing) throw new Error("Template não encontrado");
    assertMayWrite(scope, existing.event, input.event);
    return prisma.messageTemplate.update({ where: { id }, data: toData(input) });
  },

  async setActive(id: string, isActive: boolean, scope: MessageTemplateScope) {
    const existing = await this.getOwned(id, scope);
    if (!existing) throw new Error("Template não encontrado");
    assertMayWrite(scope, existing.event);
    if (!isActive && isAccountEvent(existing.event)) {
      const linked = await prisma.securitySettings.count({ where: { OR: [{ resetTemplateId: id }, { changedTemplateId: id }] } });
      if (linked) throw new Error("Não é possível desativar: o modelo está vinculado em Segurança > Recuperação de conta.");
    }
    return prisma.messageTemplate.update({ where: { id }, data: { isActive } });
  },

  async duplicate(id: string, scope: MessageTemplateScope) {
    const existing = await this.getOwned(id, scope);
    if (!existing) throw new Error("Template não encontrado");
    assertMayWrite(scope, existing.event);
    return prisma.messageTemplate.create({
      data: {
        organizationId: scope.organizationId,
        createdByUserId: scope.userId,
        name: `${existing.name} (cópia)`.slice(0, 120),
        event: existing.event,
        channel: existing.channel,
        scope: existing.scope,
        subject: existing.subject,
        content: (existing.content ?? []) as Prisma.InputJsonValue,
        attachments: (existing.attachments ?? []) as Prisma.InputJsonValue,
        bodyHtml: existing.bodyHtml,
        bodyText: existing.bodyText,
        emailWidth: existing.emailWidth,
        ccEmails: existing.ccEmails,
        usageThresholds: existing.usageThresholds,
        // A copy starts inactive so it never silently replaces the template in use.
        isActive: false,
      },
    });
  },

  async remove(id: string, scope: MessageTemplateScope) {
    const existing = await this.getOwned(id, scope);
    if (!existing) throw new Error("Template não encontrado");
    const reasons = await findBlockingReferences("MessageTemplate", id);
    if (reasons.length > 0) {
      throw new Error(`Não é possível excluir: registro em uso em ${formatBlockingReferences(reasons)}.`);
    }
    await prisma.messageTemplate.update({ where: { id }, data: { deletedAt: new Date() } });
  },

  async bulkDelete(ids: string[], scope: MessageTemplateScope): Promise<BulkDeleteResult> {
    const owned = await prisma.messageTemplate.findMany({
      where: { id: { in: ids }, ...(await ownedWhere(scope)), deletedAt: null },
      select: { id: true },
    });
    const blocked: { id: string; reasons: BlockingReference[] }[] = [];
    const deletableIds: string[] = [];
    for (const template of owned) {
      const reasons = await findBlockingReferences("MessageTemplate", template.id);
      if (reasons.length > 0) blocked.push({ id: template.id, reasons });
      else deletableIds.push(template.id);
    }
    if (deletableIds.length > 0) {
      await prisma.messageTemplate.updateMany({ where: { id: { in: deletableIds } }, data: { deletedAt: new Date() } });
    }
    return { deletedCount: deletableIds.length, deletedIds: deletableIds, blocked };
  },
};
