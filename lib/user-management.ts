// Who may manage which user account, shared by every action in actions/admin/users.ts. Not a
// "use server" module: these take the caller's identity as an argument.

import { prisma } from "@/lib/prisma";
import { ROLE_HIERARCHY } from "@/constants/roles";
import type { UserRoleLevel } from "@/generated/prisma/client";

const deny = (error: string) => ({ success: false as const, error });

/**
 * The `users:*` permissions alone must not reach a higher profile: resetting an admin's password
 * hands the caller the temporary password (account takeover), and each profile carries its own
 * permissions, so assigning one above the caller's is privilege escalation.
 */
export async function denyUserManagement(callerRole: string, targetUserIds: string[], nextRole?: UserRoleLevel) {
  const callerLevel = ROLE_HIERARCHY[callerRole as UserRoleLevel] ?? 0;
  if (callerLevel >= ROLE_HIERARCHY.ADMIN) return null;
  if (nextRole && ROLE_HIERARCHY[nextRole] > callerLevel) return deny("Você não pode atribuir um perfil acima do seu");
  if (targetUserIds.length) {
    const targets = await prisma.user.findMany({ where: { id: { in: targetUserIds } }, select: { role: true } });
    if (targets.some((t) => ROLE_HIERARCHY[t.role] > callerLevel)) {
      return deny("Você não pode alterar um usuário com perfil acima do seu");
    }
  }
  return null;
}

/** Nobody locks themselves out: no deactivating/deleting your own account or changing your own profile. */
export async function denySelfLockout(
  callerId: string,
  targetUserIds: string[],
  change: { deactivating?: boolean; nextRole?: UserRoleLevel }
) {
  if (!targetUserIds.includes(callerId)) return null;
  if (change.deactivating) return deny("Você não pode desativar ou excluir o próprio usuário");
  if (change.nextRole) {
    const self = await prisma.user.findUnique({ where: { id: callerId }, select: { role: true } });
    if (self && self.role !== change.nextRole) return deny("Você não pode alterar o próprio perfil");
  }
  return null;
}
