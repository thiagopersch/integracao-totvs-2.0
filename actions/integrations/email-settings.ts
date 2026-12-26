"use server";

import { emailSettingsService } from "@/services/email-settings.service";
import { requirePermission } from "@/lib/rbac";
import { auditService } from "@/services/audit.service";
import { z } from "zod";
import { normalizeSender } from "@/lib/mail-sender";

export async function getEmailSettings() {
  const { organizationId } = await requirePermission("email_settings", "manage");
  const settings = await emailSettingsService.get(organizationId);
  if (!settings) return null;
  // Password is write-only from the client's perspective — never round-tripped back, same
  // convention as the Tbc edit form (empty field on load, only updated if the user types a new one).
  return {
    id: settings.id,
    host: settings.host,
    port: settings.port,
    user: settings.user,
    from: settings.from,
    enabled: settings.enabled,
    contractAlertEmail: settings.contractAlertEmail,
  };
}

export async function saveEmailSettings(formData: FormData) {
  const { organizationId, userId } = await requirePermission("email_settings", "manage");

  const host = (formData.get("host") as string) || "";
  const port = Number(formData.get("port"));
  const user = (formData.get("user") as string) || "";
  const password = (formData.get("password") as string) || "";
  const from = normalizeSender((formData.get("from") as string) || "");
  const enabled = formData.get("enabled") === "true";
  const contractAlertEmail = ((formData.get("contractAlertEmail") as string) || "").trim() || null;

  if (!host || !port || !user || !from) {
    return { success: false, error: "Preencha todos os campos obrigatórios" };
  }
  if (contractAlertEmail && !z.string().email().safeParse(contractAlertEmail).success) {
    return { success: false, error: "E-mail para alertas de contrato inválido" };
  }

  try {
    await emailSettingsService.save(organizationId, {
      host,
      port,
      user,
      password: password || undefined,
      from,
      enabled,
      contractAlertEmail,
    });
    // password is intentionally never included, even redacted — matches getEmailSettings never
    // round-tripping it either.
    await auditService.log({
      action: "UPDATE",
      entity: "EmailSettings",
      entityId: organizationId,
      organizationId,
      userId,
      newData: { host, port, user, from, enabled, contractAlertEmail },
    });
    return { success: true };
  } catch (error) {
    return { success: false, error: (error as Error).message };
  }
}
