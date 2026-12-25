"use client"

import { useDeferredValue, useMemo, useState } from "react"
import { ChevronRight, ChevronsDownUp, ChevronsUpDown, ListChecks, ListX, Search, TriangleAlert } from "lucide-react"
import { Checkbox } from "@/components/ui/checkbox"
import { Collapsible } from "@/components/ui/collapsible"
import { Label } from "@/components/ui/label"
import { Input } from "@/components/ui/input"
import { Button } from "@/components/ui/button"
import { SectionTabs, type Section } from "@/components/shared/section-tabs"
import { WithTooltip } from "@/components/shared/with-tooltip"
import { permissionRisk } from "@/lib/permission-risk"
import { cn } from "@/lib/utils"

type PermissionRow = {
  id: string
  resource: string
  resourceLabel: string
  action: string
  name: string
  description?: string | null
  module: string
  /** Sidebar module, subgroup and page the permission belongs to (same tree as the menu). */
  moduleLabel: string
  subgroup: string | null
  pageLabel: string
  pageHref: string | null
}

type PageGroup = { key: string; label: string; href: string | null; items: PermissionRow[] }
type SubgroupGroup = { label: string; pages: PageGroup[] }
type ModuleGroup = { module: string; subgroups: SubgroupGroup[] }

interface PermissionTreeProps {
  permissions: PermissionRow[]
  selectedIds: string[]
  onTogglePermission: (id: string, checked: boolean) => void
  onToggleIds: (ids: string[], checked: boolean) => void
  onSelectAll: () => void
  onDeselectAll: () => void
  disabled?: boolean
}

const NO_SUBGROUP = "Geral"

/** Rows arrive in sidebar order, so grouping by first appearance keeps the menu's order. */
function buildTree(permissions: PermissionRow[]): ModuleGroup[] {
  const modules = new Map<string, Map<string, Map<string, PageGroup>>>()
  for (const p of permissions) {
    if (!modules.has(p.moduleLabel)) modules.set(p.moduleLabel, new Map())
    const subgroups = modules.get(p.moduleLabel)!
    const subgroup = p.subgroup ?? NO_SUBGROUP
    if (!subgroups.has(subgroup)) subgroups.set(subgroup, new Map())
    const pages = subgroups.get(subgroup)!
    if (!pages.has(p.pageLabel)) {
      pages.set(p.pageLabel, {
        key: `${p.moduleLabel}::${subgroup}::${p.pageLabel}`,
        label: p.pageLabel,
        href: p.pageHref,
        items: [],
      })
    }
    pages.get(p.pageLabel)!.items.push(p)
  }
  return [...modules].map(([module, subgroups]) => ({
    module,
    subgroups: [...subgroups].map(([label, pages]) => ({ label, pages: [...pages.values()] })),
  }))
}

function filterTree(tree: ModuleGroup[], term: string): ModuleGroup[] {
  if (!term) return tree
  const has = (value: string) => value.toLowerCase().includes(term)
  return tree.flatMap((m) => {
    const subgroups = m.subgroups.flatMap((s) => {
      const pages = s.pages.flatMap((page) => {
        const all = has(m.module) || has(s.label) || has(page.label)
        const items = page.items.filter((p) => all || has(p.name) || has(p.action) || has(p.resourceLabel))
        return items.length ? [{ ...page, items }] : []
      })
      return pages.length ? [{ ...s, pages }] : []
    })
    return subgroups.length ? [{ ...m, subgroups }] : []
  })
}

const idsOf = (pages: PageGroup[]) => pages.flatMap((page) => page.items.map((p) => p.id))

export function PermissionTree({
  permissions,
  selectedIds,
  onTogglePermission,
  onToggleIds,
  onSelectAll,
  onDeselectAll,
  disabled,
}: PermissionTreeProps) {
  const [search, setSearch] = useState("")
  // Typing stays responsive; the list re-filters at lower priority.
  const deferredSearch = useDeferredValue(search)
  const [module, setModule] = useState("")
  const [collapsed, setCollapsed] = useState<Set<string>>(new Set())

  const tree = useMemo(() => buildTree(permissions), [permissions])
  const filtered = useMemo(() => filterTree(tree, deferredSearch.trim().toLowerCase()), [tree, deferredSearch])
  const selected = useMemo(() => new Set(selectedIds), [selectedIds])
  const searching = !!search.trim()

  const count = (ids: string[]) => `${ids.filter((id) => selected.has(id)).length}/${ids.length}`

  function groupCheckbox(id: string, label: string, ids: string[]) {
    const all = ids.every((x) => selected.has(x))
    const some = !all && ids.some((x) => selected.has(x))
    return (
      <div className="flex items-center gap-1.5">
        <Checkbox
          id={id}
          checked={all}
          data-indeterminate={some || undefined}
          onCheckedChange={(v) => onToggleIds(ids, !!v)}
          disabled={disabled}
        />
        <Label htmlFor={id} className="cursor-pointer text-sm font-medium">
          {label}
        </Label>
        <span className="text-xs text-muted-foreground">({count(ids)})</span>
      </div>
    )
  }

  function permission(p: PermissionRow) {
    const checked = selected.has(p.id)
    const risk = permissionRisk(p.resource, p.action)
    const chip = (
      <label
        className={cn(
          "flex cursor-pointer items-center gap-2 rounded-md border px-2.5 py-1.5 text-sm transition-colors",
          // `primary` follows the theme color chosen in the profile.
          risk
            ? cn("border-destructive/50 text-destructive", checked ? "bg-destructive/15 font-medium" : "hover:bg-destructive/10")
            : checked
              ? "border-primary bg-primary/10 font-medium"
              : "border-border hover:bg-muted",
          disabled && "cursor-default opacity-70"
        )}
      >
        <Checkbox checked={checked} onCheckedChange={(v) => onTogglePermission(p.id, !!v)} disabled={disabled} />
        <span className="min-w-0 break-words">{p.name}</span>
        {risk && <TriangleAlert className="ml-auto size-3.5 shrink-0" aria-hidden />}
      </label>
    )
    return (
      <div key={p.id} className="min-w-0">
        {risk ? <WithTooltip label={`${p.description ? `${p.description}. ` : ""}${risk}`}>{chip}</WithTooltip> : chip}
      </div>
    )
  }

  function page(group: PageGroup) {
    const open = searching || !collapsed.has(group.key)
    return (
      <Collapsible.Root
        key={group.key}
        open={open}
        onOpenChange={(value) =>
          setCollapsed((current) => {
            const next = new Set(current)
            if (value) next.delete(group.key)
            else next.add(group.key)
            return next
          })
        }
        className="rounded-lg border p-2"
      >
        <div className="flex items-center gap-1.5">
          <Collapsible.Trigger
            render={<Button type="button" variant="ghost" size="icon-xs" aria-label={`Mostrar ou recolher ${group.label}`} />}
          >
            <ChevronRight className={cn("transition-transform", open && "rotate-90")} />
          </Collapsible.Trigger>
          {groupCheckbox(`page-${group.key}`, group.label, idsOf([group]))}
        </div>
        <Collapsible.Panel className="grid grid-cols-1 gap-1.5 pt-2 sm:grid-cols-2 lg:grid-cols-3">
          {group.items.map(permission)}
        </Collapsible.Panel>
      </Collapsible.Root>
    )
  }

  const sections: Section[] = filtered.map((m) => {
    const all = idsOf(m.subgroups.flatMap((s) => s.pages))
    const body = (subgroup: SubgroupGroup) => (
      <div className="space-y-2">
        {m.subgroups.length > 1 && groupCheckbox(`subgroup-${m.module}-${subgroup.label}`, `Todo o grupo ${subgroup.label}`, idsOf(subgroup.pages))}
        {subgroup.pages.map(page)}
      </div>
    )
    return {
      value: m.module,
      label: `${m.module} (${count(all)})`,
      content: (
        <div className="space-y-3">
          {groupCheckbox(`module-${m.module}`, `Todo o módulo ${m.module}`, all)}
          {m.subgroups.length > 1 ? (
            <SectionTabs
              keepMounted={false}
              sections={m.subgroups.map((s) => ({ value: s.label, label: `${s.label} (${count(idsOf(s.pages))})`, content: body(s) }))}
            />
          ) : (
            body(m.subgroups[0])
          )}
        </div>
      ),
    }
  })

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center gap-2">
        <div className="relative min-w-48 flex-1">
          <Search className="pointer-events-none absolute left-2 top-1/2 size-3.5 -translate-y-1/2 text-muted-foreground" />
          <Input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter") e.preventDefault()
            }}
            placeholder="Buscar por módulo, página ou permissão..."
            className="pl-7"
          />
        </div>
        <div className="flex flex-wrap items-center gap-1.5">
          <Button type="button" variant="outline" size="sm" onClick={onSelectAll} disabled={disabled}>
            <ListChecks /> Marcar todos
          </Button>
          <Button type="button" variant="outline" size="sm" onClick={onDeselectAll} disabled={disabled}>
            <ListX /> Desmarcar todos
          </Button>
          <Button type="button" variant="outline" size="sm" onClick={() => setCollapsed(new Set())}>
            <ChevronsUpDown /> Expandir todos
          </Button>
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() => setCollapsed(new Set(tree.flatMap((m) => m.subgroups.flatMap((s) => s.pages.map((p) => p.key)))))}
          >
            <ChevronsDownUp /> Recolher todos
          </Button>
        </div>
      </div>

      {sections.length === 0 ? (
        <p className="p-4 text-center text-sm text-muted-foreground">Nenhuma permissão encontrada</p>
      ) : (
        <SectionTabs sections={sections} value={module} onValueChange={setModule} keepMounted={false} />
      )}
    </div>
  )
}
