// Cached reads used by Server Components. Deliberately NOT a "use server" module: every export of a
// "use server" file is a public POST endpoint, and these take organizationId/allowedClientIds as
// trusted arguments (a requirement of "use cache", which can't read the session) — exposing them
// would let a caller read another tenant's data. Callers resolve the request context first.

import { cacheTag } from "next/cache";
import { demandService } from "@/services/demand.service";
import type { ListParams } from "@/types/common";
import type { RegistryScope } from "@/lib/registry-scope";
import type { Period } from "@/lib/period";
import { periodToDateRange } from "@/lib/period";

export async function listDemands(
  params: ListParams,
  organizationId: string,
  allowedClientIds: string[],
  analystScope?: string,
  period?: Period | null,
  branchScope?: RegistryScope
) {
  "use cache";
  cacheTag("demands", "branches");
  return demandService.list(params, organizationId, allowedClientIds, analystScope, periodToDateRange(period ?? null), branchScope);
}
