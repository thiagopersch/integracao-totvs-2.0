import { z } from "zod"
import { AI_INSTRUCTION_USAGES } from "@/lib/ai/instruction-registry"

export const aiInstructionSchema = z.object({
  title: z.string().trim().min(3, "Título deve ter no mínimo 3 caracteres").max(120, "Título deve ter no máximo 120 caracteres"),
  usage: z.enum(AI_INSTRUCTION_USAGES, { message: "Escolha onde a instrução vale" }),
  position: z
    .number({ message: "Informe a ordem" })
    .int("A ordem deve ser um número inteiro")
    .min(0, "A ordem não pode ser negativa")
    .max(9999, "A ordem deve ser no máximo 9999"),
  content: z.string().trim().min(1, "Escreva o texto da instrução").max(20_000, "Texto muito longo (máximo de 20.000 caracteres)"),
  status: z.boolean(),
})

export type AiInstructionInput = z.output<typeof aiInstructionSchema>
