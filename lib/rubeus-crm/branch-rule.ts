/**
 * Which branch a channel is tied to. A client WITH branches must say which one the token/origem
 * belongs to; a client without branches keeps channels at client level (branch always null).
 */
export function resolveChannelBranch(args: { hasBranches: boolean; branchId?: string | null; branchBelongs: boolean }): { ok: true; branchId: string | null } | { ok: false; error: string } {
  if (!args.hasBranches) return { ok: true, branchId: null }
  if (!args.branchId) return { ok: false, error: "Selecione a filial a que este token/origem pertence" }
  if (!args.branchBelongs) return { ok: false, error: "Filial inválida para este cliente" }
  return { ok: true, branchId: args.branchId }
}
