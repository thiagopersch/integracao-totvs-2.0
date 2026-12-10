// Cached reads of the TOTVS table relationships (GLINKSREL). Deliberately NOT a "use server" module —
// callers check the permission first.

import { cacheTag } from "next/cache"
import { totvsTableLinksService } from "@/services/totvs-table-links.service"
import type { ListParams } from "@/types/common"

/** Links among the given tables (global data, refreshed by the links CRUD through the same tag). */
export async function getTableLinksAmong(tables: string[]) {
  "use cache"
  cacheTag("totvs-table-links")
  return totvsTableLinksService.linksAmong(tables)
}

export async function getTableLinksTouching(tables: string[]) {
  "use cache"
  cacheTag("totvs-table-links")
  return totvsTableLinksService.linksTouching(tables)
}

export async function listTotvsTableLinks(params: ListParams) {
  "use cache"
  cacheTag("totvs-table-links")
  return totvsTableLinksService.list(params)
}
