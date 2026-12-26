import { encryptUserSecret } from "@/lib/secret-box";
import { prisma } from "@/lib/prisma";

export interface EmailSettingsInput {
  host: string;
  port: number;
  user: string;
  /** Omit/empty to keep the currently stored password unchanged (same convention as Tbc's edit form). */
  password?: string;
  from: string;
  enabled: boolean;
  /** Receives every contract usage alert and is CC'd on the ones sent to clients. */
  contractAlertEmail: string | null;
}

export const emailSettingsService = {
  async get(organizationId: string) {
    return prisma.emailSettings.findUnique({ where: { organizationId } });
  },

  async save(organizationId: string, input: EmailSettingsInput) {
    const existing = await prisma.emailSettings.findUnique({ where: { organizationId } });
    if (!existing && !input.password) {
      throw new Error("Senha é obrigatória");
    }

    const { password, ...data } = input;
    // Two branches, not an upsert: its `create` is built even on update, and there is no password to encrypt then.
    if (existing) {
      return prisma.emailSettings.update({
        where: { organizationId },
        data: { ...data, ...(password ? { password: encryptUserSecret(password) } : {}) },
      });
    }
    return prisma.emailSettings.create({ data: { ...data, password: encryptUserSecret(password!), organizationId } });
  },
};
