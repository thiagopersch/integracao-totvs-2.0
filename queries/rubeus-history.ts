// Cached reads for Server Components (not "use server": callers resolve the request context first
// and pass organizationId as a trusted argument).

import { cacheTag } from "next/cache"
import { rubeusHistoryService } from "@/services/rubeus-history.service"

export async function listClientRubeusGenerations(clientId: string, organizationId: string) {
  "use cache"
  cacheTag(`rubeus-history-${clientId}`)
  return rubeusHistoryService.listByClient(clientId, organizationId)
}
