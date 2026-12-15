"use client"

import { useDeferredValue, useMemo, useState } from "react"
import { Collapsible } from "@/components/ui/collapsible"
import { ChevronRight, Search, ListChecks, ListX, ChevronsDownUp, ChevronsUpDown } from "lucide-react"
import { Checkbox } from "@/components/ui/checkbox"
import { Label } from "@/components/ui/label"
import { Input } from "@/components/ui/input"
import { Button } from "@/components/ui/button"
import { cn } from "@/lib/utils"
import { WithTooltip } from "@/components/shared/with-tooltip"

type PermissionRow = {
  id: string
  resource: string
  resourceLabel: string
  action: string
  name: string
  module: string
  /** Sidebar module, subgroup and page the permission belongs to (same tree as the menu). */
  moduleLabel: string
  subgroup: string | null
  pageLabel: string
  pageHref: string | null
}

interface PageGroup {
  key: string
  label: string
  href: string | null
  items: PermissionRow[]
}

interface SubgroupGroup {
  key: string
  label: string | null
  pages: PageGroup[]
  ids: string[]
}

interface ModuleGroup {
  module: string
  subgroups: SubgroupGroup[]
  ids: string[]
}

interface PermissionTreeProps {
  permissions: PermissionRow[]
  selectedIds: string[]
  onTogglePermission: (id: string, checked: boolean) => void
  onToggleIds: (ids: string[], checked: boolean) => void
  onSelectAll: () => void
  onDeselectAll: () => void
  disabled?: boolean
}

/** Actions that change or remove data in a way worth noticing when granting. */
const SENSITIVE_ACTIONS = new Set(["delete", "restore", "revoke"])

const pageIds = (page: PageGroup) => page.items.map((p) => p.id)

function withIds(module: string, subgroups: Omit<SubgroupGroup, "ids">[]): ModuleGroup {
  const grouped = subgroups.map((s) => ({ ...s, ids: s.pages.flatMap(pageIds) }))
  return { module, subgroups: grouped, ids: grouped.flatMap((s) => s.ids) }
}

/** Rows arrive in sidebar order, so grouping by first appearance keeps the menu's order. */
function buildTree(permissions: PermissionRow[]): ModuleGroup[] {
  const modules = new Map<string, Map<string, Map<string, PageGroup>>>()

  for (const p of permissions) {
    if (!modules.has(p.moduleLabel)) modules.set(p.moduleLabel, new Map())
    const subgroups = modules.get(p.moduleLabel)!
    const subgroupKey = p.subgroup ?? ""
    if (!subgroups.has(subgroupKey)) subgroups.set(subgroupKey, new Map())
    const pages = subgroups.get(subgroupKey)!
    if (!pages.has(p.pageLabel)) {
      pages.set(p.pageLabel, {
        key: `${p.moduleLabel}::${subgroupKey}::${p.pageLabel}`,
        label: p.pageLabel,
        href: p.pageHref,
        items: [],
      })
    }
    pages.get(p.pageLabel)!.items.push(p)
  }

  return Array.from(modules.entries()).map(([module, subgroups]) =>
    withIds(
      module,
      Array.from(subgroups.entries()).map(([label, pages]) => ({
        key: `${module}::${label}`,
        label: label || null,
        pages: Array.from(pages.values()),
      }))
    )
  )
}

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
  // Typing stays responsive; the tree re-filters at lower priority.
  const deferredSearch = useDeferredValue(search)
  const [expandedModules, setExpandedModules] = useState<Record<string, boolean>>({})
  const [expandedPages, setExpandedPages] = useState<Record<string, boolean>>({})

  const tree = useMemo(() => buildTree(permissions), [permissions])
  const selected = useMemo(() => new Set(selectedIds), [selectedIds])

  const filteredTree = useMemo(() => {
    const term = deferredSearch.trim().toLowerCase()
    if (!term) return tree

    return tree
      .map((moduleGroup) => {
        const moduleMatches = moduleGroup.module.toLowerCase().includes(term)
        const subgroups = moduleGroup.subgroups
          .map((subgroup) => {
            const subgroupMatches = moduleMatches || (subgroup.label?.toLowerCase().includes(term) ?? false)
            const pages = subgroup.pages
              .map((page) => {
                const pageMatches = subgroupMatches || page.label.toLowerCase().includes(term)
                const items = page.items.filter(
                  (p) =>
                    pageMatches ||
                    p.name.toLowerCase().includes(term) ||
                    p.action.toLowerCase().includes(term) ||
                    p.resourceLabel.toLowerCase().includes(term)
                )
                return items.length > 0 ? { ...page, items } : null
              })
              .filter((p): p is PageGroup => p !== null)
            return pages.length > 0 ? { ...subgroup, pages } : null
          })
          .filter((s): s is SubgroupGroup => s !== null)
        return subgroups.length > 0 ? withIds(moduleGroup.module, subgroups) : null
      })
      .filter((m): m is ModuleGroup => m !== null)
  }, [tree, deferredSearch])

  function expandAll() {
    setExpandedModules(Object.fromEntries(tree.map((m) => [m.module, true])))
    setExpandedPages(
      Object.fromEntries(tree.flatMap((m) => m.subgroups.flatMap((s) => s.pages.map((p) => [p.key, true]))))
    )
  }

  function collapseAll() {
    setExpandedModules(Object.fromEntries(tree.map((m) => [m.module, false])))
    setExpandedPages(
      Object.fromEntries(tree.flatMap((m) => m.subgroups.flatMap((s) => s.pages.map((p) => [p.key, false]))))
    )
  }

  const searching = !!search.trim()
  const countSelected = (ids: string[]) => ids.filter((id) => selected.has(id)).length

  return (
    <div className="space-y-2">
      <div className="flex flex-wrap items-center gap-2">
        <div className="relative flex-1 min-w-48">
          <Search className="pointer-events-none absolute left-2 top-1/2 size-3.5 -translate-y-1/2 text-muted-foreground" />
          <Input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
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
          <Button type="button" variant="outline" size="sm" onClick={expandAll}>
            <ChevronsUpDown /> Expandir todos
          </Button>
          <Button type="button" variant="outline" size="sm" onClick={collapseAll}>
            <ChevronsDownUp /> Recolher todos
          </Button>
        </div>
      </div>

      <div className="min-h-80 max-h-[calc(100vh-20rem)] overflow-y-auto rounded-lg border p-2">
        {filteredTree.length === 0 && (
          <p className="p-4 text-center text-sm text-muted-foreground">Nenhuma permissão encontrada</p>
        )}
        {filteredTree.map((moduleGroup) => {
          const allChecked = moduleGroup.ids.every((id) => selected.has(id))
          const someChecked = !allChecked && moduleGroup.ids.some((id) => selected.has(id))
          const open = searching ? true : (expandedModules[moduleGroup.module] ?? false)

          return (
            <Collapsible.Root
              key={moduleGroup.module}
              open={open}
              onOpenChange={(value) => setExpandedModules((prev) => ({ ...prev, [moduleGroup.module]: value }))}
            >
              <div className="flex items-center gap-1.5 py-1">
                <WithTooltip label="Mostrar ou recolher as permissões do módulo" disabledSafe>
                  <Collapsible.Trigger
                    render={
                      <Button
                        aria-label="Mostrar ou recolher as permissões do módulo"
                        type="button"
                        variant="ghost"
                        size="icon-xs"
                      />
                    }
                  >
                    <ChevronRight className={cn("transition-transform", open && "rotate-90")} />
                  </Collapsible.Trigger>
                </WithTooltip>
                <Checkbox
                  id={`module-${moduleGroup.module}`}
                  checked={allChecked}
                  data-indeterminate={someChecked || undefined}
                  onCheckedChange={(v) => onToggleIds(moduleGroup.ids, !!v)}
                  disabled={disabled}
                />
                <Label
                  htmlFor={`module-${moduleGroup.module}`}
                  className="cursor-pointer text-xs font-semibold uppercase text-muted-foreground"
                >
                  {moduleGroup.module}
                </Label>
                <span className="text-xs text-muted-foreground">
                  ({countSelected(moduleGroup.ids)}/{moduleGroup.ids.length})
                </span>
              </div>
              <Collapsible.Panel className="space-y-1 pl-6">
                {moduleGroup.subgroups.map((subgroup) => {
                  const subAllChecked = subgroup.ids.every((id) => selected.has(id))
                  const subSomeChecked = !subAllChecked && subgroup.ids.some((id) => selected.has(id))

                  return (
                    <div key={subgroup.key} className="space-y-0.5">
                      {subgroup.label && (
                        <div className="flex items-center gap-1.5 py-1 pl-1.5">
                          <Checkbox
                            id={`subgroup-${subgroup.key}`}
                            checked={subAllChecked}
                            data-indeterminate={subSomeChecked || undefined}
                            onCheckedChange={(v) => onToggleIds(subgroup.ids, !!v)}
                            disabled={disabled}
                          />
                          <Label
                            htmlFor={`subgroup-${subgroup.key}`}
                            className="cursor-pointer text-[11px] font-semibold uppercase tracking-wide text-muted-foreground"
                          >
                            {subgroup.label}
                          </Label>
                          <span className="text-xs text-muted-foreground">
                            ({countSelected(subgroup.ids)}/{subgroup.ids.length})
                          </span>
                        </div>
                      )}
                      {subgroup.pages.map((page) => {
                        const ids = pageIds(page)
                        const pageAllChecked = ids.every((id) => selected.has(id))
                        const pageSomeChecked = !pageAllChecked && ids.some((id) => selected.has(id))
                        const pageOpen = searching ? true : (expandedPages[page.key] ?? false)

                        return (
                          <Collapsible.Root
                            key={page.key}
                            open={pageOpen}
                            onOpenChange={(value) => setExpandedPages((prev) => ({ ...prev, [page.key]: value }))}
                          >
                            <div className="flex items-center gap-1.5 py-1">
                              <WithTooltip label="Mostrar ou recolher as permissões da página" disabledSafe>
                                <Collapsible.Trigger
                                  render={
                                    <Button
                                      aria-label="Mostrar ou recolher as permissões da página"
                                      type="button"
                                      variant="ghost"
                                      size="icon-xs"
                                    />
                                  }
                                >
                                  <ChevronRight className={cn("transition-transform", pageOpen && "rotate-90")} />
                                </Collapsible.Trigger>
                              </WithTooltip>
                              <Checkbox
                                id={`page-${page.key}`}
                                checked={pageAllChecked}
                                data-indeterminate={pageSomeChecked || undefined}
                                onCheckedChange={(v) => onToggleIds(ids, !!v)}
                                disabled={disabled}
                              />
                              <Label htmlFor={`page-${page.key}`} className="cursor-pointer text-sm font-medium">
                                {page.label}
                              </Label>
                              <span className="text-xs text-muted-foreground">
                                ({countSelected(ids)}/{ids.length})
                              </span>
                              {page.href && (
                                <span className="hidden truncate text-xs text-muted-foreground sm:inline">
                                  {page.href}
                                </span>
                              )}
                            </div>
                            <Collapsible.Panel className="flex flex-col gap-1.5 py-1 pl-9">
                              {page.items.map((p) => (
                                <div key={p.id} className="flex items-center gap-2">
                                  <Checkbox
                                    id={`perm-${p.id}`}
                                    checked={selected.has(p.id)}
                                    onCheckedChange={(v) => onTogglePermission(p.id, !!v)}
                                    disabled={disabled}
                                  />
                                  <Label
                                    htmlFor={`perm-${p.id}`}
                                    className={cn(
                                      "cursor-pointer text-sm font-normal",
                                      SENSITIVE_ACTIONS.has(p.action) && "text-destructive"
                                    )}
                                  >
                                    {p.name}
                                  </Label>
                                </div>
                              ))}
                            </Collapsible.Panel>
                          </Collapsible.Root>
                        )
                      })}
                    </div>
                  )
                })}
              </Collapsible.Panel>
            </Collapsible.Root>
          )
        })}
      </div>
    </div>
  )
}
