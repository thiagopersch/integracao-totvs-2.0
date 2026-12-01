import type { RubeusEnvironment } from "@/lib/rubeus-account/server/account"
import type { RubeusClientAccess } from "@/lib/rubeus-account/types"

/** Hostname of a CRM link as typed in the client registry (scheme, path and case don't matter). */
export function crmHost(link: string | null | undefined): string | null {
  const value = link?.trim()
  if (!value) return null
  try {
    return new URL(/^[a-z][a-z0-9+.-]*:\/\//i.test(value) ? value : `https://${value}`).hostname.toLowerCase()
  } catch {
    return null
  }
}

export function findEnvironment(linkCrm: string | null | undefined, environments: RubeusEnvironment[]): RubeusEnvironment | undefined {
  const host = crmHost(linkCrm)
  return host ? environments.find((e) => crmHost(e.url) === host) : undefined
}

/** Of the app clients the user may see, those the Rubeus account can also access. */
export function matchClients(clients: { id: string; linkCrm: string | null }[], environments: RubeusEnvironment[]): RubeusClientAccess[] {
  return clients.flatMap((client) => {
    const environment = findEnvironment(client.linkCrm, environments)
    return environment ? [{ clientId: client.id, blocked: environment.blocked }] : []
  })
}
