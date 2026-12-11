import { z } from "zod"
import { missingCookieNames } from "@/lib/ps-docs/credential"
import { NO_PORTAL_SESSION_MESSAGE } from "@/lib/rubeus-account/messages"
import { PORTAL_REQUIRED_MESSAGE } from "@/lib/ps-docs/portal-process"
import { PROCESS_KEY_PATTERN } from "@/lib/ps-docs/process-selection"

const required = (label: string) => z.string().trim().min(1, `${label} é obrigatório`)
const integerId = (requiredMessage: string, label: string) =>
  z
    .string({ error: requiredMessage })
    .trim()
    .min(1, requiredMessage)
    .regex(/^\d+$/, `${label}: informe apenas números inteiros`)
const urlLink = z
  .string()
  .trim()
  .min(1, "Link do CRM é obrigatório")
  .refine((v) => {
    try {
      const u = new URL(v)
      return u.protocol === "http:" || u.protocol === "https:"
    } catch {
      return false
    }
  }, "Informe um link válido (ex: https://crm.exemplo.com.br/)")

/** The whole `Cookie` header of the portal admin, pasted as-is (see `parseCookieString`). */
const credentials = {
  cookie: z
    .string()
    .trim()
    .min(1, NO_PORTAL_SESSION_MESSAGE)
    .superRefine((v, ctx) => {
      if (!v) return
      const missing = missingCookieNames(v)
      if (missing.length) ctx.addIssue({ code: "custom", message: `Faltando no cookie: ${missing.join(", ")}` })
    }),
}

const portalIds = z
  .array(z.string().regex(/^\d+$/, "Portal: informe apenas números inteiros"), { error: PORTAL_REQUIRED_MESSAGE })
  .min(1, PORTAL_REQUIRED_MESSAGE)

/** `idPortal:idPs` per picked process; empty = every active process of the picked portals. */
export const psDocsProcessoSchema = z.object({
  docMode: z.literal("processo"),
  ...credentials,
  idPortals: portalIds,
  processos: z.array(z.string().regex(PROCESS_KEY_PATTERN, "Processo seletivo inválido")),
  crmDomain: urlLink,
  localId: z.string(),
})

export const psDocsPortalSchema = z.object({
  docMode: z.literal("portal"),
  ...credentials,
  idPortals: portalIds,
  crmDomain: urlLink,
  localId: integerId("Local ID é obrigatório", "Local ID"),
  processos: z.array(z.string()),
})

/** "Buscar elementos" only: the whole environment (every portal, active process, page and pop-up
 *  the session can see) — just the cookies, no CRM link or local id. */
export const psDocsAmbienteSchema = z.object({
  docMode: z.literal("ambiente"),
  ...credentials,
  processos: z.array(z.string()),
  idPortals: z.array(z.string()),
  /** Optional: with it the "Eventos Rubeus" catalog is read; empty is fine. */
  crmDomain: z
    .string()
    .trim()
    .refine((v) => {
      if (!v) return true
      try {
        const u = new URL(v)
        return u.protocol === "http:" || u.protocol === "https:"
      } catch {
        return false
      }
    }, "Informe um link válido (ex: https://crm.exemplo.com.br/)"),
  localId: z.string(),
})

export const psDocsSchema = z.discriminatedUnion("docMode", [
  psDocsProcessoSchema,
  psDocsPortalSchema,
  psDocsAmbienteSchema,
])

/** "Integração TOTVS dos campos": the field registry is environment-wide — just the cookies, sent
 *  by the client already parsed into `PsCredentials`. */
export const psCredentialsSchema = z.object({
  branch: required("Branch"),
  clientId: required("client_id"),
  session: required("inscricoes_session"),
  xsrf: required("XSRF-TOKEN"),
})

export type PsDocsFormInput = z.infer<typeof psDocsSchema>
