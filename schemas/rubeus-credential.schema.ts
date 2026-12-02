import { z } from "zod";

const name = z.string().trim().min(1, "Informe um nome para a conta").max(120);
const email = z.string().trim().min(1, "Informe o e-mail da Rubeus").email("Informe um e-mail válido").max(254);
// Not trimmed: spaces can be part of a password.
const password = z.string().min(1, "Informe a senha da Rubeus").max(200);

export const createRubeusCredentialSchema = z.object({
  name,
  email,
  password,
  isActive: z.boolean().default(true),
});

/** Editing keeps the saved password unless a new one is typed. */
export const updateRubeusCredentialSchema = z.object({
  name,
  email,
  password: z.string().max(200).optional(),
  isActive: z.boolean().default(true),
});

export type CreateRubeusCredentialInput = z.output<typeof createRubeusCredentialSchema>;
export type UpdateRubeusCredentialInput = z.output<typeof updateRubeusCredentialSchema>;

export const useRubeusCredentialSchema = z.object({ credentialId: z.string().uuid("Selecione a conta") });
