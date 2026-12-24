import { z } from "zod"

export const REQUEST_STATUS_LABELS = {
  OPEN: "Aberta",
  IN_PROGRESS: "Em atendimento",
  DONE: "Concluída",
  DECLINED: "Não será feita",
} as const
export type RequestStatus = keyof typeof REQUEST_STATUS_LABELS
export const requestStatusSchema = z.enum(["OPEN", "IN_PROGRESS", "DONE", "DECLINED"])

const authorName = z.string().trim().min(2, "Informe o seu nome").max(80)
const body = z.string().trim().min(2, "Escreva a mensagem").max(4000, "Máximo de 4000 caracteres")

export const newRequestSchema = z.object({
  authorName,
  title: z.string().trim().min(3, "Informe o assunto").max(120),
  description: body,
})
export const clientMessageSchema = z.object({ requestId: z.string().uuid(), authorName, body })
export const teamMessageSchema = z.object({ requestId: z.string().uuid(), body })

export const closingDecisionSchema = z
  .object({
    period: z.string().regex(/^\d{4}-(0[1-9]|1[0-2])$/),
    approved: z.boolean(),
    authorName,
    note: z.string().trim().max(1000).optional(),
  })
  .refine((v) => v.approved || !!v.note, { path: ["note"], message: "Explique o que está errado" })
