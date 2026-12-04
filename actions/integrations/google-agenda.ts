"use server";

import { z } from "zod";
import { requirePermission } from "@/lib/rbac";
import { redirectUri } from "@/lib/google-calendar/oauth";
import { auditService } from "@/services/audit.service";
import { googleCalendarService } from "@/services/google-calendar.service";

const DOMAIN = /^(?:[a-z0-9](?:[a-z0-9-]*[a-z0-9])?\.)+[a-z]{2,}$/;

const settingsSchema = z.object({
  clientId: z.string().trim().min(10, "Informe o client ID").max(300),
  clientSecret: z.string().trim().max(300).optional(),
  allowedDomains: z
    .array(z.string().trim().toLowerCase().regex(DOMAIN, "Domínio inválido (ex.: empresa.com.br)"))
    .min(1, "Informe ao menos um domínio permitido")
    .max(20),
  enabled: z.boolean(),
});

function safeRedirectUri() {
  try {
    return redirectUri();
  } catch {
    return "";
  }
}

export async function getGoogleAgendaSettings() {
  const { organizationId } = await requirePermission("google_agenda_settings", "manage");
  const settings = await googleCalendarService.getSettings(organizationId);
  // The secret is write-only: it never goes back to the browser.
  return {
    redirectUri: safeRedirectUri(),
    settings: settings
      ? { clientId: settings.clientId, allowedDomains: settings.allowedDomains, enabled: settings.enabled }
      : null,
  };
}

export async function saveGoogleAgendaSettings(input: unknown) {
  const { organizationId, userId } = await requirePermission("google_agenda_settings", "manage");
  const parsed = settingsSchema.safeParse(input);
  if (!parsed.success) return { success: false as const, error: parsed.error.issues[0]?.message ?? "Dados inválidos" };
  try {
    const { clientSecret, ...data } = parsed.data;
    await googleCalendarService.saveSettings(organizationId, { ...data, clientSecret: clientSecret || undefined });
    await auditService.log({
      action: "UPDATE",
      entity: "GoogleCalendarSettings",
      entityId: organizationId,
      organizationId,
      userId,
      newData: { enabled: data.enabled, allowedDomains: data.allowedDomains, secretChanged: !!clientSecret },
    });
    return { success: true as const };
  } catch (error) {
    return { success: false as const, error: (error as Error).message };
  }
}
