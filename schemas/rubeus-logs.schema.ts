import { z } from "zod"
import { psCredentialsSchema } from "@/schemas/ps-docs.schema"
import { PORTAL_REQUIRED_MESSAGE } from "@/lib/ps-docs/portal-process"
import { PROCESS_KEY_PATTERN } from "@/lib/ps-docs/process-selection"

const isoDate = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Data inválida (use AAAA-MM-DD)")

const portalIds = z
  .array(z.coerce.number().int().positive(PORTAL_REQUIRED_MESSAGE), { error: PORTAL_REQUIRED_MESSAGE })
  .min(1, PORTAL_REQUIRED_MESSAGE)

export const logFilterSchema = z
  .object({
    credentials: psCredentialsSchema,
    type: z.enum(["error", "info", "all"]),
    /** Optional period — without it Rubeus returns the most recent logs. */
    from: isoDate.optional(),
    to: isoDate.optional(),
    portalIds,
    /** `idPortal:idPs` per picked process; empty = every process of the picked portals. */
    processos: z.array(z.string().regex(PROCESS_KEY_PATTERN, "Processo seletivo inválido")).default([]),
    /** Rubeus' `duration` filter: only logs that took at least this long (ms). */
    minDurationMs: z.coerce.number().int().min(0).max(30_000).optional(),
    /** Rubeus category ids to keep; empty = every category. */
    categoriesIds: z.array(z.string().trim().min(1).max(20)).max(100).default([]),
  })
  .refine((d) => !d.from === !d.to, { message: "Informe a data inicial e a final do período", path: ["to"] })
  .refine((d) => !d.from || !d.to || d.from <= d.to, {
    message: "A data inicial deve ser anterior ou igual à final",
    path: ["to"],
  })

export const logProcessesSchema = z.object({
  credentials: psCredentialsSchema,
  portalIds,
})

export const logShowSchema = z.object({
  credentials: psCredentialsSchema,
  categoriesId: z.string().trim().min(1, "Categoria do log ausente"),
  id: z.coerce.number().int().positive(),
})

/** The only files the server ever fetches for a log: Rubeus' own log bucket on Google Cloud Storage. */
export function isRubeusFileUrl(value: string): boolean {
  try {
    const parsed = new URL(value)
    return (
      parsed.protocol === "https:" &&
      parsed.hostname === "storage.googleapis.com" &&
      parsed.pathname.startsWith("/rb-arquivos/")
    )
  } catch {
    return false
  }
}

/** Body of `POST /api/rubeus-logs/file`: only Rubeus' own log bucket on Google Cloud Storage is proxied. */
export const logFileSchema = z.object({
  url: z.string().url().refine(isRubeusFileUrl, "Link de arquivo não permitido"),
  fileName: z
    .string()
    .trim()
    .min(1)
    .max(120)
    .regex(/^[\w.-]+$/, "Nome de arquivo inválido"),
})

export type LogFilterInput = z.input<typeof logFilterSchema>
export type LogProcessesInput = z.input<typeof logProcessesSchema>
export type LogShowInput = z.input<typeof logShowSchema>

/** Body of `POST /api/rubeus-logs/details`: the logs whose `log-show` the export needs. */
export const logDetailsSchema = z.object({
  credentials: psCredentialsSchema,
  items: z
    .array(z.object({ id: z.coerce.number().int().positive(), categoriesId: z.string().trim().min(1) }))
    .min(1, "Nenhum log para carregar")
    .max(2000, "Exporte no máximo 2000 logs com detalhes por vez"),
})

export type LogDetailsInput = z.input<typeof logDetailsSchema>
