"use server"

import { auth } from "@/auth"
import { PasswordChangeRequiredError } from "@/lib/tenant"
import { rateLimit } from "@/lib/rate-limiter"
import { auditService } from "@/services/audit.service"
import { authService } from "@/services/auth.service"
import { twoFactorService } from "@/services/two-factor.service"

/** Always the session's own account: no user id comes from the client. */
async function me() {
  const session = await auth()
  if (!session?.user) throw new Error("Sessão inválida")
  if (session.user.changePassword) throw new PasswordChangeRequiredError()
  return session.user
}

const tooMany = async (userId: string) => !(await rateLimit(`two-factor-setup:${userId}`, 10 * 60_000, 10)).allowed
const TOO_MANY = "Muitas tentativas. Aguarde alguns minutos."

export async function getMyTwoFactor() {
  return twoFactorService.status((await me()).id)
}

export async function startTwoFactorSetup() {
  const user = await me()
  try {
    if (!(await twoFactorService.status(user.id)).available) return { success: false as const, error: "Recurso desativado" }
    return { success: true as const, ...(await twoFactorService.startSetup(user.id, user.email!)) }
  } catch (error) {
    return { success: false as const, error: (error as Error).message }
  }
}

export async function confirmTwoFactorSetup(code: string) {
  const user = await me()
  if (await tooMany(user.id)) return { success: false as const, error: TOO_MANY }
  if (!(await twoFactorService.confirmSetup(user.id, String(code).trim()))) {
    return { success: false as const, error: "Código inválido. Confira o relógio do celular e tente o próximo." }
  }
  await auditService.log({ action: "UPDATE", entity: "User", entityId: user.id, newData: { twoFactor: "enabled" } })
  return { success: true as const }
}

export async function disableTwoFactor(password: string) {
  const user = await me()
  if (await tooMany(user.id)) return { success: false as const, error: TOO_MANY }
  if (!(await authService.verifyPassword(user.id, String(password)))) {
    return { success: false as const, error: "Senha incorreta" }
  }
  await twoFactorService.remove(user.id)
  await auditService.log({ action: "UPDATE", entity: "User", entityId: user.id, newData: { twoFactor: "disabled" } })
  return { success: true as const }
}
