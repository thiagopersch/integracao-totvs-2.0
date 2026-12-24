import { navGroups, type NavLeaf } from "@/lib/nav-items"
import { SETTINGS_TABS, tabGates } from "@/lib/settings-tabs"

/**
 * Where each permission shows up in the roles screen: module → subgroup → page, the same tree as the
 * sidebar. It is derived from `navGroups` (and the tabs of Configurações), so a page that moves in
 * the menu moves in the roles screen too — nothing here is a second list to keep in sync.
 */
export type PermissionPlacement = {
  /** Sidebar module label (e.g. "TOTVS RM"). */
  module: string
  /** Sidebar subgroup heading inside the module, when the page has one. */
  subgroup: string | null
  /** The page that the permission opens or acts on. */
  page: string
  /** Route of that page, `null` for permissions not tied to a page. */
  href: string | null
  /** Position in the sidebar (module and page order); equal for permissions of the same page. */
  order: number
}

/** Module for permissions that don't belong to one page (they are used across screens). */
export const TRANSVERSAL_MODULE = "Recursos transversais"

/**
 * Resources that are not the gate of any sidebar page but act inside one: they are listed on that
 * page. Everything else without a page ends up in `TRANSVERSAL_MODULE`.
 */
export const RESOURCE_PAGE: Record<string, string> = {
  // The page is gated by `filters`; the saved backups and the restore live on the same page.
  backups: "/totvs/backups",
  // Opened from the client registry.
  client_dashboard: "/registry/clients",
  // "Canais/API Rubeus" is an action of the client table.
  rubeus_crm_channels: "/registry/clients",
  mapeador_temas: "/operations/projects/mapper",
  // The "Gerar SQL" button of the data dictionary.
  sql_assistant: "/totvs/dictionary",
  project_tasks: "/operations/projects",
  tbc_permissions: "/totvs/tbcs",
  tbc_checklist: "/totvs/tbcs",
}

function buildPlacements(): Map<string, PermissionPlacement> {
  const byResource = new Map<string, PermissionPlacement>()
  const byHref = new Map<string, PermissionPlacement>()
  let order = 0

  for (const group of navGroups) {
    if (group.label === "Conta") continue
    for (const leaf of group.items) {
      order += 1
      const base = { module: group.label, subgroup: leaf.subgroup ?? null, order }
      const place = (leafItem: NavLeaf, resource: string, page: string, href: string) => {
        const placement: PermissionPlacement = { ...base, page, href }
        if (!byResource.has(resource)) byResource.set(resource, placement)
        if (!byHref.has(leafItem.href)) byHref.set(leafItem.href, placement)
      }

      if (leaf.anyOf) {
        // Configurações: one permission per tab, each listed as its own page. The sections a tab hosts with
        // their own permission (Assistentes IA, Contas Rubeus...) are listed on the tab's page too, unless
        // they already have a page of their own.
        for (const tab of SETTINGS_TABS) {
          for (const gate of tabGates(tab)) {
            if (!leaf.anyOf.some((p) => p.resource === gate.resource && p.action === gate.action)) continue
            place(leaf, gate.resource, `${leaf.label} › ${tab.label}`, `${leaf.href}?tab=${tab.value}`)
          }
        }
      } else if (leaf.resource) {
        place(leaf, leaf.resource, leaf.label, leaf.href)
      }
    }
  }

  for (const [resource, href] of Object.entries(RESOURCE_PAGE)) {
    const placement = byHref.get(href)
    if (placement && !byResource.has(resource)) byResource.set(resource, placement)
  }
  return byResource
}

const placements = buildPlacements()

/** Placement of a resource; permissions without a page go to `TRANSVERSAL_MODULE`, one page per resource. */
export function placementOf(resource: string, resourceLabel: string): PermissionPlacement {
  return (
    placements.get(resource) ?? {
      module: TRANSVERSAL_MODULE,
      subgroup: null,
      page: resourceLabel,
      href: null,
      order: Number.MAX_SAFE_INTEGER,
    }
  )
}

/**
 * Small roles meant to be combined on a user (Usuários › Papéis adicionais), each covering one slice of
 * the sidebar. They are plain custom roles (editable, deletable) created by `scripts/sync-permissions.ts`
 * only when missing, so an organization's own edits are never overwritten.
 */
export type RolePreset = {
  name: string
  description: string
  module: string
  subgroup?: string
  /** Several subgroups of the module, when the slice spans more than one heading. */
  subgroups?: string[]
  /** `read` = only the actions that open and list; `all` = every action of the pages. */
  actions: "all" | "read"
}

export const ROLE_PRESETS: RolePreset[] = [
  {
    name: "Rubeus – Documentação",
    description: "Gerar documentação, trilhas de lógica e documentar consultas",
    module: "Rubeus",
    subgroups: ["Documentação", "Sentenças"],
    actions: "all",
  },
  {
    name: "Rubeus – Análise",
    description: "Inscrições e matrículas, logs do Integrador e Plataforma Rubeus",
    module: "Rubeus",
    subgroups: ["Inscrições e matrículas", "Integrador", "Plataforma Rubeus"],
    actions: "all",
  },
  {
    name: "TOTVS RM – SOAP",
    description: "Construtor, favoritos, templates e endpoints SOAP",
    module: "TOTVS RM",
    subgroup: "SOAP",
    actions: "all",
  },
  {
    name: "TOTVS RM – Sentenças",
    description: "Sentenças padrões, categorias e backups de sentenças",
    module: "TOTVS RM",
    subgroup: "Sentenças",
    actions: "all",
  },
  {
    name: "Cadastros – Leitura",
    description: "Consultar os cadastros sem alterá-los",
    module: "Cadastros",
    actions: "read",
  },
  {
    name: "Base de conhecimento – Leitura",
    description: "Consultar catálogo RM e fontes de dados sem alterá-los",
    module: "Base de conhecimento",
    actions: "read",
  },
]

const READ_ACTIONS = new Set(["read", "view", "history"])

/** `resource:action` keys a preset grants, taken from the sidebar placement of every catalog permission. */
export function presetPermissionKeys(
  preset: RolePreset,
  permissions: { resource: string; action: string }[],
  resourceLabels: Record<string, string>
): string[] {
  return permissions
    .filter((p) => {
      const placement = placementOf(p.resource, resourceLabels[p.resource] ?? p.resource)
      if (placement.module !== preset.module) return false
      if (preset.subgroup && placement.subgroup !== preset.subgroup) return false
      if (preset.subgroups && !preset.subgroups.includes(placement.subgroup ?? "")) return false
      return preset.actions === "all" || READ_ACTIONS.has(p.action)
    })
    .map((p) => `${p.resource}:${p.action}`)
}

/** Resources that have a place in the sidebar tree (page gate or `RESOURCE_PAGE`). */
export function placedResources(): string[] {
  return [...placements.keys()]
}
