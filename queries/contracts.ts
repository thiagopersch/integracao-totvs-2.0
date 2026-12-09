// Cached reads used by Server Components. Deliberately NOT a "use server" module: every export of a
// "use server" file is a public POST endpoint, and these take organizationId/allowedClientIds as
// trusted arguments (a requirement of "use cache", which can't read the session) — exposing them
// would let a caller read another tenant's data. Callers resolve the request context first.

import { cacheTag } from "next/cache";
import { contractService } from "@/services/contract.service";
import type { ListParams } from "@/types/common";

export async function listContracts(
  params: ListParams,
  organizationId: string,
  allowedClientIds: string[],
  month: { year: number; month: number }
) {
  "use cache";
  cacheTag("contracts");
  return contractService.list(params, organizationId, allowedClientIds, month);
}


export async function listClientIdsMissingContractType(organizationId: string, allowedClientIds: string[]) {
  "use cache";
  cacheTag("contracts");
  return contractService.clientIdsMissingType(organizationId, allowedClientIds);
}
