// Cached reads used by Server Components. Deliberately NOT a "use server" module: every export of a
// "use server" file is a public POST endpoint, and these take organizationId/allowedClientIds as
// trusted arguments (a requirement of "use cache", which can't read the session) — exposing them
// would let a caller read another tenant's data. Callers resolve the request context first.

import { cacheTag } from "next/cache";
import { departmentService } from "@/services/department.service";
import type { RegistryScope } from "@/lib/registry-scope";
import type { ListParams } from "@/types/common";

// `scope` is part of the cache key, so each combination of released clients/branches has its own entry.
export async function listDepartments(params: ListParams, organizationId: string, scope: RegistryScope, clientIds: string[] = [], branchIds: string[] = [], requesterIds: string[] = []) {
  "use cache";
  cacheTag("departments", "branches", "requesters", "clients");
  return departmentService.list(params, organizationId, scope, clientIds, branchIds, requesterIds);
}
