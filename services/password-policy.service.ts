import { prisma } from "@/lib/prisma"
import { comparePassword, hashPassword } from "@/lib/encryption"
import { securitySettingsService } from "@/services/security-settings.service"

const DAY_MS = 24 * 60 * 60 * 1000

/** Rules applied whenever a person chooses a new password (profile, forced reset, "esqueci a senha"). */
export const passwordPolicyService = {
  /** Why this password can't be used, or null when it can. */
  async problem(user: { id: string; password: string; organizationId: string }, newPassword: string): Promise<string | null> {
    const lengthProblem = await securitySettingsService.passwordLengthProblem(newPassword, user.organizationId)
    if (lengthProblem) return lengthProblem

    if (await comparePassword(newPassword, user.password)) return "A nova senha deve ser diferente da senha atual"

    const { passwordHistoryCount } = await securitySettingsService.get(user.organizationId)
    if (passwordHistoryCount === 0) return null
    // The current password counts as one of the N.
    const previous = await prisma.passwordHistory.findMany({
      where: { userId: user.id },
      orderBy: { createdAt: "desc" },
      take: passwordHistoryCount - 1,
      select: { hash: true },
    })
    for (const { hash } of previous) {
      if (await comparePassword(newPassword, hash)) {
        return `Não repita nenhuma das suas últimas ${passwordHistoryCount} senhas`
      }
    }
    return null
  },

  /**
   * Stores the new password: ends every session opened before now and clears the forced-change flag.
   * The replaced hash is remembered only while the history rule is on.
   */
  async apply(user: { id: string; password: string; organizationId: string }, newPassword: string): Promise<void> {
    const [hashed, { passwordHistoryCount }] = await Promise.all([
      hashPassword(newPassword, user.organizationId),
      securitySettingsService.get(user.organizationId),
    ])
    await prisma.$transaction([
      ...(passwordHistoryCount > 0
        ? [prisma.passwordHistory.create({ data: { userId: user.id, hash: user.password } })]
        : []),
      prisma.user.update({
        where: { id: user.id },
        data: { password: hashed, changePassword: false, passwordChangedAt: new Date() },
      }),
    ])
  },

  /** True when the admin set an expiry and this password is older than it. */
  async isExpired(user: { passwordChangedAt: Date | null; createdAt: Date; organizationId: string }, now = Date.now()): Promise<boolean> {
    const { passwordExpiryDays } = await securitySettingsService.get(user.organizationId)
    if (passwordExpiryDays === 0) return false
    return now - (user.passwordChangedAt ?? user.createdAt).getTime() > passwordExpiryDays * DAY_MS
  },
}
