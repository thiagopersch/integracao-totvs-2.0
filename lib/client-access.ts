import type { RequestContext } from "@/lib/tenant"

/**
 * Enforces per-user client access (see UserClient) on top of organization-level tenancy.
 * An empty `allowedClientIds` means the user sees nothing client-scoped. ADMINs are the one
 * exception: `getRequestContext` fills their `allowedClientIds` with every active client of the
 * organization (lib/user-scope.ts), so the checks below keep working unchanged.
 */

export class ClientAccessDeniedError extends Error {
  constructor() {
    super("Cliente fora do seu escopo de acesso")
    this.name = "ClientAccessDeniedError"
  }
}

export function assertClientAllowed(clientId: string, allowedClientIds: string[]) {
  if (!allowedClientIds.includes(clientId)) {
    throw new ClientAccessDeniedError()
  }
}

type BranchScopeCtx = Pick<RequestContext, "unrestrictedBranchClientIds" | "allowedBranchIds">

/**
 * Prisma `where` for Branch rows: every branch of the clients where the user has no branch
 * restriction, plus the specific branches they were restricted to. Combine it with the client scope
 * (`clientId in allowedClientIds`), which this does not repeat.
 */
export function branchScopeWhere(ctx: BranchScopeCtx) {
  return {
    OR: [{ clientId: { in: ctx.unrestrictedBranchClientIds } }, { id: { in: ctx.allowedBranchIds } }],
  }
}

/** Same rule for a column that points at a branch (`Demand.branchId`): null stays visible. */
export function branchIdScopeWhere(ctx: BranchScopeCtx) {
  return {
    OR: [
      { branchId: null },
      { branchId: { in: ctx.allowedBranchIds } },
      { branch: { clientId: { in: ctx.unrestrictedBranchClientIds } } },
    ],
  }
}

/** True when some released client of the user is limited to specific branches (otherwise branch scoping can be skipped). */
export function hasBranchRestriction(ctx: Pick<RequestContext, "allowedClientIds" | "unrestrictedBranchClientIds">) {
  return ctx.allowedClientIds.some((id) => !ctx.unrestrictedBranchClientIds.includes(id))
}

type OwnerCtx = Pick<RequestContext, "userId" | "isAdmin">

/** `where` for rows with an owner column: admins see all, anyone else only what they created. */
export function ownerOrAdminWhere(ctx: OwnerCtx, column: string = "createdByUserId") {
  return ctx.isAdmin ? {} : { [column]: ctx.userId }
}

/** Throws unless the row belongs to the user (or the user is an admin). Rows without an owner are admin-only. */
export function assertOwnerOrAdmin(ctx: OwnerCtx, ownerUserId: string | null | undefined) {
  if (ctx.isAdmin) return
  if (!ownerUserId || ownerUserId !== ctx.userId) throw new ClientAccessDeniedError()
}
