export type RubeusRemembered = { clientId: string; accountId?: string; idPortal?: string; idPs?: string }

/** The account follows the person; portal and process belong to one client and are dropped with it. */
export function rememberClient(current: RubeusRemembered | undefined, clientId: string): RubeusRemembered {
  return current?.clientId === clientId ? current : { clientId, accountId: current?.accountId }
}
