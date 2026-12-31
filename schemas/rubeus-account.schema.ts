import { z } from "zod"

export const rubeusLoginSchema = z.object({
  email: z.string().trim().min(1, "Informe o e-mail da Rubeus").email("Informe um e-mail válido").max(254),
  // Not trimmed: spaces can be part of a password.
  password: z.string().min(1, "Informe a senha da Rubeus").max(200),
})

export const rubeusAccessSchema = z.object({
  ticket: z.string().min(1, "Entre na Rubeus novamente").max(20_000),
  clientId: z.string().uuid("Selecione o cliente"),
  /** CRM of a branch, for clients with branches. */
  crmId: z.string().uuid().optional(),
  /** Which app of the CRM "Acessar" opens. */
  app: z.enum(["enrollment", "integrator"]).default("enrollment"),
})
