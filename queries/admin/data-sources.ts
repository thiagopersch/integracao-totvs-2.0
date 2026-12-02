// Cached reads used by Server Components. Deliberately NOT a "use server" module (see queries/admin/sentences.ts).

import { cacheTag } from "next/cache";
import { dataSourceService } from "@/services/data-source.service";
import type { ListParams } from "@/types/common";

export async function listDataSources(params: ListParams, organizationId: string) {
  "use cache";
  cacheTag("dataSources");
  return dataSourceService.list(params, organizationId);
}
