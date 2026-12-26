"use server"

import { getRequestContext } from "@/lib/tenant"
import { preferenceService } from "@/services/preference.service"

/** Every signed-in user writes only their own preferences. */
export async function savePreferenceAction(key: string, value: unknown) {
  const { userId, organizationId } = await getRequestContext()
  try {
    await preferenceService.set(userId, organizationId, key, value)
    return { success: true as const }
  } catch {
    return { success: false as const, error: "Não foi possível salvar a preferência" }
  }
}
