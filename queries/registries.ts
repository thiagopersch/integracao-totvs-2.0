// Shared, Redis-backed caches ("use cache: remote") of the small registries every form and filter
// loads (analysts, clients, requesters, setores, tipos, tags, TBCs). Not a "use server" module — see
// queries/tags.ts. Each is keyed by organization only (the per-user client scope is applied by the
// caller, outside the cache, so all users of an organization share one entry) and invalidated by the
// tag its registry's actions already update.

import { cacheLife, cacheTag } from "next/cache"
import { analystService } from "@/services/analyst.service"
import { clientService } from "@/services/client.service"
import { requesterService } from "@/services/requester.service"
import { departmentService } from "@/services/department.service"
import { demandTypeService } from "@/services/demand-type.service"
import { tagService } from "@/services/tag.service"
import { tbcService } from "@/services/tbc.service"
import { branchService } from "@/services/branch.service"
import type { RegistryScope } from "@/lib/registry-scope"
import { fingerprintFromRows, type RegistryFingerprint } from "@/lib/registry-fingerprint"

export async function getCachedAnalysts(organizationId: string) {
  "use cache: remote"
  cacheTag("analysts")
  cacheLife("registries")
  return analystService.listAll(organizationId)
}

export async function getCachedClients(organizationId: string) {
  "use cache: remote"
  cacheTag("clients")
  cacheLife("registries")
  return clientService.listAllUnrestricted(organizationId)
}

/**
 * The organization's clients the user may see — the one list behind every client picker (demands,
 * expenses, mapeador, temas, Rubeus). Served from the shared cache; the scope is applied here,
 * outside it, so all users of an organization share one entry.
 */
export async function listScopedClients(organizationId: string, allowedClientIds: string[], fresh = false) {
  const allowed = new Set(allowedClientIds)
  const all = fresh ? await clientService.listAllUnrestricted(organizationId) : await getCachedClients(organizationId)
  return all.filter((c) => allowed.has(c.id))
}

export async function getCachedRequesters(organizationId: string) {
  "use cache: remote"
  cacheTag("requesters", "branches")
  cacheLife("registries")
  return requesterService.listAll(organizationId)
}

export async function getCachedDepartments(organizationId: string) {
  "use cache: remote"
  cacheTag("departments", "branches")
  cacheLife("registries")
  return departmentService.listAll(organizationId)
}

export async function getCachedBranches(organizationId: string) {
  "use cache: remote"
  cacheTag("branches")
  cacheLife("registries")
  return branchService.listAll(organizationId)
}

/** Branches the user may see: of their clients, and only the released ones where they were restricted (scope applied outside the shared cache). */
export async function listScopedBranches(organizationId: string, scope: RegistryScope, fresh = false) {
  const clients = new Set(scope.allowedClientIds)
  const unrestricted = new Set(scope.unrestrictedBranchClientIds)
  const branches = new Set(scope.allowedBranchIds)
  return (fresh ? await branchService.listAll(organizationId) : await getCachedBranches(organizationId)).filter(
    (b) => clients.has(b.clientId) && (unrestricted.has(b.clientId) || branches.has(b.id))
  )
}

export async function getCachedDemandTypes(organizationId: string) {
  "use cache: remote"
  cacheTag("demandTypes")
  cacheLife("registries")
  return demandTypeService.listAll(organizationId)
}

export async function getCachedTags(organizationId: string) {
  "use cache: remote"
  cacheTag("tags")
  cacheLife("registries")
  return tagService.listAll(organizationId)
}

/** TBCs are cached with the client scope in the key (passwords are stripped by tbcService.listAll). */
export async function getCachedTbcs(organizationId: string, allowedClientIds: string[]) {
  "use cache: remote"
  cacheTag("tbcs", "clients")
  cacheLife("registries")
  return tbcService.listAll(organizationId, allowedClientIds)
}

/**
 * Signature of what the shared caches above hold right now (whole organization, so it says nothing about
 * what any user may see). The demand screen hands it to the browser, which asks
 * /api/registries/fingerprint whether the database has moved on.
 */
export async function getCachedRegistryFingerprint(organizationId: string): Promise<RegistryFingerprint> {
  const [clients, analysts, branches, requesters, departments, demandTypes, tags] = await Promise.all([
    getCachedClients(organizationId),
    getCachedAnalysts(organizationId),
    getCachedBranches(organizationId),
    getCachedRequesters(organizationId),
    getCachedDepartments(organizationId),
    getCachedDemandTypes(organizationId),
    getCachedTags(organizationId),
  ])
  return fingerprintFromRows({ clients, analysts, branches, requesters, departments, demandTypes, tags })
}
