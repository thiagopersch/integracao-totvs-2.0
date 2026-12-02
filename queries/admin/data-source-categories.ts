// Cached reads used by Server Components. Deliberately NOT a "use server" module (see queries/admin/sentences.ts).

import { cacheLife, cacheTag } from "next/cache";
import { dataSourceCategoryService } from "@/services/data-source-category.service";
import type { ListParams } from "@/types/common";

export async function listDataSourceCategories(params: ListParams, organizationId: string) {
  "use cache";
  cacheTag("dataSourceCategories");
  return dataSourceCategoryService.list(params, organizationId);
}

/** Active categories for the data source form and filter. Shared per organization. */
export async function getCachedActiveDataSourceCategories(organizationId: string) {
  "use cache: remote";
  cacheTag("dataSourceCategories");
  cacheLife("registries");
  return dataSourceCategoryService.listActive(organizationId);
}
