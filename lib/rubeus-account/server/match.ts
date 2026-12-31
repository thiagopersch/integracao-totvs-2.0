import type { RubeusEnvironment } from "@/lib/rubeus-account/server/account"
import type { RubeusClientAccess } from "@/lib/rubeus-account/types"
import { crmLinks, type ClientCrmLinks } from "@/lib/rubeus-crm/link"
import { crmHost } from "@/lib/rubeus-account/url"

export { crmHost }

export function findEnvironment(linkCrm: string | null | undefined, environments: RubeusEnvironment[]): RubeusEnvironment | undefined {
  const host = crmHost(linkCrm)
  return host ? environments.find((e) => crmHost(e.url) === host) : undefined
}

/** Of the app clients the user may see, those the Rubeus account can also access. */
export function matchClients(clients: ({ id: string } & ClientCrmLinks)[], environments: RubeusEnvironment[]): RubeusClientAccess[] {
  return clients.flatMap((client) => {
    const found = crmLinks(client).flatMap((link) => findEnvironment(link, environments) ?? [])
    // Blocked only when none of the client's CRMs can be opened; "Acessar" checks the chosen one.
    return found.length ? [{ clientId: client.id, blocked: found.every((e) => e.blocked) }] : []
  })
}
