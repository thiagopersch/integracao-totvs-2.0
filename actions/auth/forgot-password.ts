"use server"

import { after } from "next/server"
import { headers } from "next/headers"
import { z } from "zod"
import { getClientIp } from "@/lib/client-ip"
import { rateLimit } from "@/lib/rate-limiter"
import { logger } from "@/lib/logger"
import { resetPasswordSchema } from "@/schemas/auth.schema"
import { INVALID_LINK_MESSAGE, passwordResetService } from "@/services/password-reset.service"
import { securitySettingsService } from "@/services/security-settings.service"

// Public endpoints (no session): every one of them is rate limited and reveals nothing about accounts.

const TOO_MANY = "Muitas tentativas. Tente novamente mais tarde."

const runAfter = (label: string, task: () => Promise<unknown>) =>
  after(() => task().catch((error) => logger.error(label, { error: (error as Error).message })))

export async function requestPasswordReset(email: string) {
  const parsed = z.string().trim().email().max(254).safeParse(email)
  if (!parsed.success) return { success: false as const, error: "Informe um e-mail válido" }

  const { forgotPasswordEnabled } = await securitySettingsService.get()
  if (!forgotPasswordEnabled) return { success: false as const, error: "Redefinição de senha desativada" }

  const ip = getClientIp(await headers())
  if (!(await passwordResetService.allowRequestFromIp(ip))) return { success: false as const, error: TOO_MANY }

  runAfter("Password reset e-mail failed", () => passwordResetService.sendLink(parsed.data))
  return { success: true as const }
}

/** Attempts per IP on the token itself: guessing is hopeless (256 bits), this only bounds the load. */
async function allowTokenAttempt() {
  const ip = getClientIp(await headers())
  return (await rateLimit(`password-reset-token:${ip}`, 15 * 60_000, 30)).allowed
}

export async function checkResetToken(token: string) {
  if (typeof token !== "string" || !(await allowTokenAttempt())) return { valid: false as const }
  return { valid: await passwordResetService.isTokenValid(token) }
}

export async function resetPasswordWithToken(input: { token: string; newPassword: string; confirmPassword: string }) {
  if (typeof input?.token !== "string") return { success: false as const, error: INVALID_LINK_MESSAGE }
  if (!(await allowTokenAttempt())) return { success: false as const, error: TOO_MANY }

  const parsed = resetPasswordSchema.safeParse({
    newPassword: input.newPassword,
    confirmPassword: input.confirmPassword,
  })
  if (!parsed.success) return { success: false as const, error: parsed.error.issues[0]?.message ?? "Senha inválida" }

  const result = await passwordResetService.complete(input.token, parsed.data.newPassword)
  if (!result.success) return result

  runAfter("Password changed e-mail failed", () => passwordResetService.sendChangedNotice(result.userId))
  return { success: true as const }
}
