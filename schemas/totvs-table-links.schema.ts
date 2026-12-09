import { z } from "zod"
import { normalizeFieldList, tableLinkFieldsProblem } from "@/lib/totvs-table-links"

const table = (label: string) =>
  z
    .string()
    .trim()
    .min(1, `${label} é obrigatória`)
    .max(128, `${label} muito longa`)
    .refine((v) => !v.includes("|"), `${label} não pode conter "|"`)
    .transform((v) => v.toUpperCase())

const fields = (label: string) =>
  z
    .string()
    .trim()
    .max(512, `${label} muito longo`)
    .refine((v) => !v.includes("|"), `${label} não pode conter "|"`)
    .transform(normalizeFieldList)
    .refine((v) => v.length > 0, `${label} é obrigatório`)

export const tableLinkEntrySchema = z
  .object({
    masterTable: table("Tabela mestre"),
    childTable: table("Tabela filha"),
    masterField: fields("Campo mestre"),
    childField: fields("Campo filho"),
  })
  .superRefine((v, ctx) => {
    const problem = tableLinkFieldsProblem(v)
    if (problem) ctx.addIssue({ code: "custom", path: ["childField"], message: problem })
  })

/** Rows per request of the import — keeps each JSON body far below the 4.5 MB serverless limit. */
export const TABLE_LINK_IMPORT_BATCH = 5000

export const tableLinkImportStepSchema = z.discriminatedUnion("step", [
  z.object({
    step: z.literal("start"),
    mode: z.enum(["merge", "replace"]),
    fileName: z.string().max(255),
    total: z.number().int().min(1),
  }),
  z.object({
    step: z.literal("batch"),
    rows: z
      .array(tableLinkEntrySchema)
      .min(1)
      .max(TABLE_LINK_IMPORT_BATCH * 2),
  }),
  z.object({
    step: z.literal("finish"),
    mode: z.enum(["merge", "replace"]),
    startedAt: z.iso.datetime(),
    fileName: z.string().max(255),
    read: z.number().int().min(0),
    skipped: z.number().int().min(0),
    inserted: z.number().int().min(0),
    updated: z.number().int().min(0),
  }),
])

export type TableLinkImportStep = z.infer<typeof tableLinkImportStepSchema>
export type TableLinkEntryInput = z.input<typeof tableLinkEntrySchema>
