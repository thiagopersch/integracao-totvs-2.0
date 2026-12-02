import { z } from "zod";
import { SHARE_DURATION_KEYS } from "@/lib/share/durations";
import { SHARE_FEATURES, shareConfigSchema } from "@/lib/share/features";
import { SHARE_PIN_MAX_LENGTH, SHARE_PIN_MIN_LENGTH } from "@/lib/share/token";

const pinSchema = z
  .string()
  .min(SHARE_PIN_MIN_LENGTH, `O código de acesso precisa de ao menos ${SHARE_PIN_MIN_LENGTH} caracteres`)
  .max(SHARE_PIN_MAX_LENGTH, `O código de acesso aceita no máximo ${SHARE_PIN_MAX_LENGTH} caracteres`);

const baseFields = {
  name: z.string().trim().min(1, "Nome é obrigatório").max(120, "Nome muito longo"),
  features: z.array(z.enum(SHARE_FEATURES)).min(1, "Selecione ao menos um módulo"),
  config: shareConfigSchema,
};

/** The checklist module reads TOTVS through a TBC — a link that turns it on must name which ones. */
function needsTbc(value: { features: string[]; config: { tbcIds: string[] } }, ctx: z.RefinementCtx) {
  if (value.features.includes("CHECKLIST") && value.config.tbcIds.length === 0) {
    ctx.addIssue({ code: "custom", path: ["config", "tbcIds"], message: "Selecione ao menos um TBC para o checklist" });
  }
}

export const createShareLinkSchema = z
  .object({
    ...baseFields,
    clientId: z.string().uuid("Cliente inválido"),
    duration: z.enum(SHARE_DURATION_KEYS),
    /** Empty string (an untouched form field) means "no access code". */
    pin: z.preprocess((v) => (v === "" ? undefined : v), pinSchema.optional()),
  })
  .superRefine(needsTbc);
export type CreateShareLinkInput = z.output<typeof createShareLinkSchema>;

export const updateShareLinkSchema = z
  .object({
    ...baseFields,
    /** New access code; omitted keeps the current one. */
    pin: z.preprocess((v) => (v === "" ? undefined : v), pinSchema.optional()),
    removePin: z.boolean().default(false),
  })
  .superRefine(needsTbc);
export type UpdateShareLinkInput = z.output<typeof updateShareLinkSchema>;

export const renewShareLinkSchema = z.object({ duration: z.enum(SHARE_DURATION_KEYS) });
export type RenewShareLinkInput = z.output<typeof renewShareLinkSchema>;

/** What the public entry page posts: the token from the URL fragment (and the code, when asked). */
export const shareExchangeSchema = z.object({
  token: z.string().min(1).max(200),
  pin: z.string().max(SHARE_PIN_MAX_LENGTH).optional(),
});
