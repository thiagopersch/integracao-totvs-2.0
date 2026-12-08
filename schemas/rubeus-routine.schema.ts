import { z } from "zod"

const int = (min: number, max: number, label: string) =>
  z.coerce
    .number({ error: `${label}: informe um número` })
    .int(`${label}: use um número inteiro`)
    .min(min, `${label}: mínimo ${min}`)
    .max(max, `${label}: máximo ${max}`)

export const routineSettingsSchema = z.object({
  credentialId: z.string().uuid().nullable(),
  enabled: z.boolean(),
  runTime: z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, "Horário inválido (use HH:mm)"),
  backfillDays: int(1, 30, "Dias da primeira busca"),
  maxDetailsPerClient: int(0, 200, "Retornos por cliente"),
  retentionDays: int(1, 365, "Dias guardando o retorno"),
  spikeMinErrors: int(1, 10_000, "Mínimo de erros para alertar"),
  spikeFactor: z.coerce.number().min(1.1, "Fator de pico: mínimo 1,1").max(20, "Fator de pico: máximo 20"),
})

export const routineRunSchema = z.object({
  /** Without it, every client the person may see. */
  clientId: z.string().uuid().optional(),
  maxDetails: int(0, 200, "Retornos por cliente").optional(),
})

export const routineClientsSchema = z.object({
  clientIds: z.array(z.string().uuid()).min(1, "Nenhum cliente selecionado").max(1000),
  enabled: z.boolean(),
})

export type RoutineSettingsValues = z.output<typeof routineSettingsSchema>
