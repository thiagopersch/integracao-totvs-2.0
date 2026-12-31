import { prisma } from "@/lib/prisma"
import { channelCrmLink, crmKeyOf, noCrmLinkMessage, resolveCrmLink, type ClientCrmLinks } from "@/lib/rubeus-crm/link"
import { CrmError } from "@/lib/rubeus-crm/server/errors"
import type { RequestContext } from "@/lib/tenant"

type Scope = Pick<RequestContext, "organizationId" | "unrestrictedBranchClientIds" | "allowedBranchIds">

/** Adds each client's branches (those the user may use) and their active CRMs. */
export async function withCrmBranches<T extends { id: string; linkCrm: string | null }>(clients: T[], scope: Scope): Promise<(T & ClientCrmLinks)[]> {
  const rows = await prisma.branch.findMany({
    where: { organizationId: scope.organizationId, clientId: { in: clients.map((c) => c.id) }, deletedAt: null, status: true },
    orderBy: { name: "asc" },
    select: { id: true, clientId: true, name: true, crms: { where: { status: true }, orderBy: { name: "asc" }, select: { id: true, name: true, link: true } } },
  })
  const unrestricted = new Set(scope.unrestrictedBranchClientIds)
  const allowed = new Set(scope.allowedBranchIds)
  return clients.map((client) => {
    const own = rows.filter((b) => b.clientId === client.id)
    const branches = own
      .filter((b) => b.crms.length && (unrestricted.has(client.id) || allowed.has(b.id)))
      .map(({ id, name, crms }) => ({ id, name, crms }))
    return { ...client, hasBranches: own.length > 0, branches }
  })
}

/** One client of the organization with its CRM links; the caller has already checked the client scope. */
export async function loadClientCrm(clientId: string, scope: Scope) {
  const client = await prisma.client.findFirst({ where: { id: clientId, organizationId: scope.organizationId }, select: { id: true, name: true, linkCrm: true } })
  if (!client) throw new CrmError("config", "Cliente não encontrado")
  return (await withCrmBranches([client], scope))[0]
}

/** CRM link of a channel of this client, or of the only one there is when no channel was picked. */
export async function crmLinkFor(client: ClientCrmLinks & { id: string }, channelId: string | null | undefined): Promise<string> {
  let link = resolveCrmLink(client)
  if (channelId) {
    const channel = await prisma.rubeusCrmChannel.findFirst({
      where: { id: channelId, clientId: client.id, deletedAt: null },
      select: { crm: { select: { link: true, status: true } }, branch: { select: { crms: { where: { status: true }, select: { link: true } } } } },
    })
    if (!channel) throw new CrmError("config", "O canal não pertence a este cliente")
    link = channelCrmLink(client, channel)
  }
  if (!link) throw new CrmError("config", noCrmLinkMessage(client))
  return link
}

/** Key the logs of the chosen CRM are stored under (see `crmKeyOf`). */
export async function logCrmKey(clientId: string, crmId: string | null | undefined, scope: Scope) {
  const client = await loadClientCrm(clientId, scope)
  const link = resolveCrmLink(client, crmId)
  if (client.hasBranches && !link) throw new Error(noCrmLinkMessage(client))
  return crmKeyOf(client, link)
}
