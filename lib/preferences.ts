import { z } from "zod"
import { RECENT_LIMIT, SENSITIVE_FIELD } from "@/lib/recent-tests"

/**
 * What each user keeps for their own screens (`user_preferences`, one row per key). Nothing here
 * grants or restricts access: it only changes how the screens look to that user.
 */
export const HOME_DEFAULT = "/dashboard"

const href = z.string().max(200).regex(/^\/(?!\/)[\w\-/:]*$/, "Caminho inválido")

const tableSchema = z.object({
  hidden: z.array(z.string().max(80)).max(80).default([]),
  pageSize: z.number().int().min(10).max(100).optional(),
})

const viewsSchema = z.object({
  items: z.array(z.object({ name: z.string().trim().min(1).max(60), query: z.string().max(2000) })).max(30),
  defaultName: z.string().max(60).optional(),
})

const ids = z.array(z.string().max(60)).max(40).optional()

const templatesSchema = z.object({
  items: z
    .array(
      z.object({
        name: z.string().trim().min(1).max(60),
        values: z.object({
          name: z.string().max(200),
          description: z.string().max(5000),
          clientId: z.string().max(60).optional(),
          priority: z.string().max(20).optional(),
          analystIds: ids,
          departmentIds: ids,
          demandTypeIds: ids,
          tagIds: ids,
        }),
      })
    )
    .max(20),
})

const recentSchema = z.object({
  items: z
    .array(
      z.object({
        at: z.string().max(40),
        values: z.record(
          z.string().max(40).refine((key) => !SENSITIVE_FIELD.test(key), "Campo não permitido"),
          z.union([z.string().max(300), z.boolean()])
        ),
      })
    )
    .max(RECENT_LIMIT),
})

const SCHEMAS = {
  recent: recentSchema,
  demandTemplates: templatesSchema,
  table: tableSchema,
  views: viewsSchema,
  favorites: z.array(href).max(15),
  home: href,
  email: z.object({ muted: z.array(z.string().max(40)).max(40), digest: z.boolean() }),
  // Ids only: the client, the saved Rubeus account (never its password) and the process of the form test.
  "rubeus:client": z.object({
    clientId: z.string().max(60),
    accountId: z.string().max(60).optional(),
    idPortal: z.string().max(60).optional(),
    idPs: z.string().max(60).optional(),
  }),
  "demands:view": z.enum(["list", "board", "calendar"]),
  dashboard: z.object({
    order: z.array(z.string().max(60)).max(60).default([]),
    hidden: z.array(z.string().max(60)).max(60).default([]),
  }),
}

export type TablePreference = z.infer<typeof tableSchema>
export type ViewsPreference = z.infer<typeof viewsSchema>
export type DemandTemplate = z.infer<typeof templatesSchema>["items"][number]
export type Preferences = Record<string, unknown>

/** `table:<path>` and `views:<path>` are per screen; the other keys are single. */
export function preferenceSchema(key: string) {
  if (/^(table|views):\/[\w\-/:]{0,160}$/.test(key)) return SCHEMAS[key.startsWith("table:") ? "table" : "views"]
  if (/^recent:(tpi|tpc|cielo)$/.test(key)) return SCHEMAS.recent
  return key === "favorites" || key === "home" || key === "dashboard" || key === "demandTemplates" || key === "demands:view" || key === "email" || key === "rubeus:client" ? SCHEMAS[key] : null
}

/** One preference per screen, not per record: ids in the path are collapsed. */
export function screenPath(pathname: string): string {
  return pathname.replace(/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/gi, ":id")
}
