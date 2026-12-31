import { crmHost } from "@/lib/rubeus-account/url"

/** A client's CRM links: its own one, or — when it has branches — the ones registered in each branch. */
export interface ClientCrmLinks {
  linkCrm: string | null
  hasBranches: boolean
  /** Branches the user may use that have at least one active CRM. */
  branches: { id: string; name: string; crms: { id: string; name: string; link: string }[] }[]
}

export const NO_CRM_LINK = "Não existe link de CRM Rubeus parametrizado"

export const NO_BRANCH_CRM_LINK =
  "Este cliente tem filiais, mas nenhuma delas tem link de CRM Rubeus parametrizado. Cadastre em Cadastros › Filiais."

/** Why there is no link to use: none registered, or one of the branch CRMs still has to be picked. */
export function noCrmLinkMessage(client: Pick<ClientCrmLinks, "hasBranches" | "branches"> | null | undefined): string {
  if (!client?.hasBranches) return NO_CRM_LINK
  return client.branches.length ? "Selecione a filial e o CRM" : NO_BRANCH_CRM_LINK
}

/** Every link the client can be reached by. */
export function crmLinks(client: ClientCrmLinks): string[] {
  if (client.hasBranches) return client.branches.flatMap((b) => b.crms.map((c) => c.link))
  return client.linkCrm?.trim() ? [client.linkCrm] : []
}

/** The link to use. With branches it is the chosen CRM, or the only one there is. */
export function resolveCrmLink(client: ClientCrmLinks, crmId?: string | null): string | null {
  if (!client.hasBranches) return client.linkCrm?.trim() || null
  const all = client.branches.flatMap((b) => b.crms)
  if (crmId) return all.find((c) => c.id === crmId)?.link ?? null
  return all.length === 1 ? all[0].link : null
}

/** Tells stored logs of different CRMs apart; "" for the client's own link. */
export function crmKeyOf(client: Pick<ClientCrmLinks, "linkCrm">, link: string | null): string {
  const host = crmHost(link)
  return !host || host === crmHost(client.linkCrm) ? "" : host
}

/** The link a channel's token/origem belongs to; null = not parametrized. */
export function channelCrmLink(
  client: Pick<ClientCrmLinks, "linkCrm" | "hasBranches">,
  channel: { crm: { link: string; status: boolean } | null; branch: { crms: { link: string }[] } | null }
): string | null {
  if (!client.hasBranches) return client.linkCrm?.trim() || null
  if (channel.crm) return channel.crm.status ? channel.crm.link : null
  return channel.branch?.crms.length === 1 ? channel.branch.crms[0].link : null
}

/** A channel serves a CRM when tied to it, or when its branch (or no branch) leaves no doubt. */
export function channelServesCrm(
  channel: { branchId: string | null; crmId: string | null },
  crm: { branchId: string; crmId: string; crmsInBranch: number }
): boolean {
  if (channel.crmId) return channel.crmId === crm.crmId
  return channel.branchId === crm.branchId && crm.crmsInBranch === 1
}
