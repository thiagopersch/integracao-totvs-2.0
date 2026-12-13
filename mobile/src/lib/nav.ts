/**
 * The web sidebar (GET /me → nav, from lib/nav-items.ts) mapped to the app: each web href → the
 * screen that implements it here, and each lucide icon name → an Ionicons glyph. A web page with no
 * screen yet stays listed (disabled) so the menu always mirrors the web.
 */
import type { Href } from "expo-router"

import type { IconName } from "@/components/ui"
import { CRUD_BY_HREF } from "@/crud/configs"

/** Dedicated screens (everything else that is a plain registry goes through the generic CRUD). */
const SCREENS: Record<string, Href> = {
  "/dashboard": "/",
  "/operations/demands": "/demands",
  "/operations/agenda": "/agenda",
  "/operations/expenses": "/expenses",
  "/operations/projects": "/projects",
  "/operations/projects/properties": "/projects/properties",
  "/operations/projects/mapper": "/projects/mapper",
  "/notifications": "/notifications",
  "/profile": "/profile",
  "/totvs/reports": "/totvs/reports",
  "/integrations/tpi": "/integrations/tpi",
  "/integrations/tpc": "/integrations/tpc",
  "/integrations/report-schedules": "/integrations/report-schedules",
  "/integrations/sheet-syncs": "/integrations/sheet-syncs",
  "/integrations/share-links": "/integrations/share-links",
  "/integrations/message-templates": "/integrations/message-templates",
  "/integrations/cielo": "/integrations/cielo",
  "/admin/users": "/admin/users",
  "/admin/roles": "/admin/roles",
  "/totvs/soap/builder": "/totvs/soap/builder",
  "/totvs/soap/favorites": "/totvs/soap/favorites",
  "/totvs/soap/templates": "/totvs/soap/templates",
  "/rubeus/docs": "/rubeus/docs",
  "/rubeus/sql-docs": "/rubeus/sql-docs",
  "/rubeus/logic-docs": "/rubeus/logic-docs",
  "/rubeus/compare": "/rubeus/compare",
  "/rubeus/field-search": "/rubeus/field-search",
  "/rubeus/log-analysis": "/rubeus/log-analysis",
  "/rubeus/routine": "/rubeus/routine",
  "/rubeus/form-tests": "/rubeus/form-tests",
}

/** Web detail pages with an id (timeline links, notifications…) → app screens. */
const PATTERNS: [RegExp, (m: RegExpMatchArray, query: URLSearchParams) => Href][] = [
  [/^\/admin\/settings$/, (_m, q) => ({ pathname: "/admin/settings", params: { tab: q.get("tab") ?? "", source: q.get("source") ?? "" } })],
  [/^\/admin\/deletion-logs$/, () => ({ pathname: "/admin/settings", params: { tab: "audit", source: "DELETION" } })],
  [/^\/registry\/clients\/([^/]+)\/(history|meetings|logs)$/, (m) => ({ pathname: `/clients/[id]/${m[2]}` as "/clients/[id]/history", params: { id: m[1] } })],
  [/^\/registry\/clients\/([^/]+)$/, (m, q) => ({ pathname: "/clients/[id]", params: { id: m[1], ...(q.get("tab") ? { tab: q.get("tab")! } : {}) } })],
]

export function routeForHref(fullHref: string): Href | null {
  const [href, search = ""] = fullHref.split("?")
  if (SCREENS[href]) return SCREENS[href]
  for (const [pattern, to] of PATTERNS) {
    const match = href.match(pattern)
    if (match) return to(match, new URLSearchParams(search))
  }
  const crud = CRUD_BY_HREF[href]
  if (crud) return { pathname: "/crud/[entity]", params: { entity: crud } }
  return null
}

/** Hrefs already reachable from the bottom tabs (not repeated in "Mais"). */
export const TAB_HREFS = new Set(["/dashboard", "/operations/demands", "/notifications"])

const ICONS: Record<string, IconName> = {
  LayoutDashboard: "grid-outline",
  ListChecks: "list-outline",
  CalendarDays: "calendar-outline",
  FileSignature: "document-text-outline",
  Receipt: "receipt-outline",
  FolderKanban: "folder-open-outline",
  SquareKanban: "briefcase-outline",
  Map: "map-outline",
  SlidersHorizontal: "options-outline",
  Building2: "business-outline",
  UserCog: "person-circle-outline",
  UserPlus: "person-add-outline",
  Building: "business-outline",
  Tags: "pricetags-outline",
  Tag: "pricetag-outline",
  Server: "server-outline",
  FileBarChart: "bar-chart-outline",
  FileText: "document-text-outline",
  FolderTree: "folder-outline",
  Filter: "filter-outline",
  Radio: "radio-outline",
  Star: "star-outline",
  FileCode: "code-slash-outline",
  Settings: "settings-outline",
  Landmark: "library-outline",
  CreditCard: "card-outline",
  Library: "library-outline",
  Database: "server-outline",
  Workflow: "git-network-outline",
  Layers: "layers-outline",
  BookOpen: "book-outline",
  Link2: "link-outline",
  GraduationCap: "school-outline",
  GitBranch: "git-branch-outline",
  GitCompare: "git-compare-outline",
  SearchCode: "search-outline",
  ScrollText: "reader-outline",
  CalendarClock: "alarm-outline",
  FlaskConical: "flask-outline",
  KeyRound: "key-outline",
  Plug: "extension-puzzle-outline",
  FileSpreadsheet: "grid-outline",
  MessageSquareText: "chatbox-ellipses-outline",
  ShieldCheck: "shield-checkmark-outline",
  Users: "people-outline",
  UserCircle: "person-circle-outline",
  Bell: "notifications-outline",
}

export function iconFor(name: string): IconName {
  return ICONS[name] ?? "apps-outline"
}
