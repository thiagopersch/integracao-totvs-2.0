import { z } from "zod"
import { updateClientSchema } from "@/schemas/client.schema"
import { documentSchema, emailSchema, nameSchema, phoneSchema } from "@/lib/validators"

const contactShape = {
  legalName: z.string().trim().max(155).default(""),
  email: emailSchema(false),
  phone: phoneSchema(false),
  responsible: z.string().trim().max(155).default(""),
  site: z.string().trim().url("URL inválida").optional().or(z.literal("")),
  address: z.string().trim().max(255).default(""),
}

export const updateOrganizationSchema = z.object({
  name: nameSchema("Nome"),
  slug: z
    .string()
    .trim()
    .max(60, "Identificador deve ter no máximo 60 caracteres")
    .regex(/^[a-z0-9]+(-[a-z0-9]+)*$/, "Identificador: só letras minúsculas, números e hífen"),
  document: documentSchema(false),
  plan: z.string().trim().min(1, "Plano é obrigatório").max(30),
  status: z.boolean(),
  ...contactShape,
})

export type UpdateOrganizationInput = z.input<typeof updateOrganizationSchema>

/** Client registration data the general administrator may correct. No file, color or CRM link. */
export const organizationClientSchema = updateClientSchema
  .pick({ name: true, legalName: true, document: true, email: true, phone: true, responsible: true, site: true, status: true })
  .required({ name: true, status: true })

export type OrganizationClientInput = z.input<typeof organizationClientSchema>

const CONTACT_KEYS = Object.keys(contactShape) as (keyof typeof contactShape)[]
export type OrganizationContact = Record<(typeof CONTACT_KEYS)[number], string>

/** Contact data kept in `organizations.configs.contact`. */
export function organizationContact(configs: unknown): OrganizationContact {
  const stored = (configs as { contact?: Record<string, unknown> } | null)?.contact ?? {}
  return Object.fromEntries(CONTACT_KEYS.map((key) => [key, typeof stored[key] === "string" ? stored[key] : ""])) as OrganizationContact
}
