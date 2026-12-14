import { z } from "zod"

const session = z.string().min(1, "Acesse o cliente na Rubeus novamente").max(20_000)
const isoDate = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Data inválida (use AAAA-MM-DD)")

/** Rubeus places the method values inside quotes in its query: only its own URL shape goes through. */
export const METHOD_PATTERN = /^(totvs|https:\/\/[\w.-]+\/[\w./-]+)$/

export const integratorFilterSchema = z
  .object({
    sentenceIds: z.array(z.number().int().positive()).max(500).default([]),
    methods: z.array(z.string().max(300).regex(METHOD_PATTERN, "Método inválido")).max(100).default([]),
    from: isoDate.optional(),
    to: isoDate.optional(),
    success: z.array(z.boolean()).max(2).default([]),
  })
  .refine((d) => !d.from === !d.to, { message: "Informe a data inicial e a final do período", path: ["to"] })
  .refine((d) => !d.from || !d.to || d.from <= d.to, { message: "A data inicial deve ser anterior ou igual à final", path: ["to"] })

export const integratorLogsSchema = z.object({ session, filter: integratorFilterSchema.optional() })
export const integratorOptionsSchema = z.object({ session })
