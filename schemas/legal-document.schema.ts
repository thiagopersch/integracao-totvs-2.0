import { z } from "zod"

export const legalDocumentSchema = z.object({
  title: z.string().trim().min(2, "Título deve ter no mínimo 2 caracteres").max(160),
  slug: z
    .string()
    .trim()
    .max(80)
    .regex(/^[a-z0-9]+(-[a-z0-9]+)*$/, "Use letras minúsculas sem acento, números e hífens"),
  content: z.string().trim().min(1, "Escreva o texto").max(100_000, "Texto muito longo"),
  status: z.boolean(),
})

export type LegalDocumentInput = z.output<typeof legalDocumentSchema>
