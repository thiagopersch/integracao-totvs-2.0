// Cached reads used by Server Components. Deliberately NOT a "use server" module — see queries/tags.ts.

import { cacheTag } from "next/cache";
import { branchService } from "@/services/branch.service";
import type { RegistryScope } from "@/lib/registry-scope";
import type { ListParams } from "@/types/common";

export async function listBranches(params: ListParams, organizationId: string, scope: RegistryScope, clientIds: string[] = []) {
  "use cache";
  cacheTag("branches", "clients");
  return branchService.list(params, organizationId, scope, clientIds);
}
