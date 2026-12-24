import { z } from "zod"

export const CONTACT_ROLES = ["Direção", "Financeiro", "TI", "Secretaria", "Pedagógico", "Outro"] as const

const optional = (max: number) => z.string().trim().max(max).transform((v) => v || null)

export const contactSchema = z.object({
  name: z.string().trim().min(1, "Informe o nome").max(150, "Nome muito longo"),
  role: z.enum(CONTACT_ROLES, { message: "Escolha o papel" }),
  email: z.union([z.literal(""), z.string().trim().email("E-mail inválido").max(200)]).transform((v) => v || null),
  phone: optional(40),
  notes: optional(1000),
})

export type ContactInput = z.input<typeof contactSchema>
