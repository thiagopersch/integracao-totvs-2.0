"use client"

import { Fragment, useMemo, useState } from "react"
import Link from "next/link"
import { usePathname } from "next/navigation"
import Box from "@mui/material/Box"
import Collapse from "@mui/material/Collapse"
import Divider from "@mui/material/Divider"
import List from "@mui/material/List"
import ListItemButton from "@mui/material/ListItemButton"
import ListItemIcon from "@mui/material/ListItemIcon"
import ListItemText from "@mui/material/ListItemText"
import ListSubheader from "@mui/material/ListSubheader"
import Menu from "@mui/material/Menu"
import MenuItem from "@mui/material/MenuItem"
import Tooltip from "@mui/material/Tooltip"
import type { Theme } from "@mui/material/styles"
import { ChevronDown, ChevronLeft, ChevronRight, Radio, Settings } from "lucide-react"
import { Button } from "@/components/ui/button"
import { PendingIcon } from "@/components/shared/pending-icon"
import { NAV_ICONS } from "@/lib/nav-icons"
import { findNavItemByPathname, type NavGroup, type NavLeaf } from "@/lib/nav-items"
import type { Branding } from "@/lib/branding"

type NavigateEvent = { preventDefault: () => void }

function isItemActive(pathname: string, href: string) {
  return pathname === href || pathname.startsWith(href + "/")
}

function isGroupActive(pathname: string, group: NavGroup) {
  return group.items.some((item) => isItemActive(pathname, item.href))
}

// Navigation items: rounded rows; the active one sits in a tonal (primary-tinted) container with a
// glowing accent bar on its left edge.
const itemSx = {
  position: "relative",
  borderRadius: 2,
  minHeight: 40,
  py: 0.5,
  px: 1.75,
  color: "text.secondary",
  "&::before": {
    content: '""',
    position: "absolute",
    left: 0,
    top: 8,
    bottom: 8,
    width: 3,
    borderRadius: 3,
    bgcolor: "primary.main",
    opacity: 0,
    transform: "scaleY(0.4)",
    transition: "opacity 150ms ease, transform 150ms ease",
  },
  // Neon: lit border (inner + outer glow), glowing text and icon. The outer glow is kept tight
  // (≤ 8px) so the nav's horizontal padding holds it without clipping (the nav has overflow-x hidden).
  // Active route: soft neon, normal weight. Hover / press on it lights the full fluorescent neon and
  // bolds the label; leaving returns to the soft state.
  "&.Mui-selected": {
    fontWeight: 400,
    color: "primary.main",
    boxShadow: [
      "inset 0 0 0 1px rgba(var(--mui-palette-primary-mainChannel) / 0.35)",
      "inset 0 0 10px -4px rgba(var(--mui-palette-primary-mainChannel) / 0.25)",
      "0 0 6px -2px rgba(var(--mui-palette-primary-mainChannel) / 0.3)",
    ].join(", "),
    textShadow: "0 0 4px rgba(var(--mui-palette-primary-mainChannel) / 0.3)",
    transition: "box-shadow 180ms ease, text-shadow 180ms ease",
  },
  "&:hover, &:active, &.Mui-focusVisible": { fontWeight: 600 },
  "&.Mui-selected:hover, &.Mui-selected:active, &.Mui-selected.Mui-focusVisible": {
    boxShadow: [
      "inset 0 0 0 1px rgba(var(--mui-palette-primary-mainChannel) / 0.55)",
      "inset 0 0 14px -4px rgba(var(--mui-palette-primary-mainChannel) / 0.45)",
      "0 0 10px -2px rgba(var(--mui-palette-primary-mainChannel) / 0.6)",
    ].join(", "),
    textShadow: "0 0 6px rgba(var(--mui-palette-primary-mainChannel) / 0.7), 0 0 14px rgba(var(--mui-palette-primary-mainChannel) / 0.4)",
  },
  "&.Mui-selected::before": {
    opacity: 1,
    transform: "none",
    boxShadow: "0 0 4px rgba(var(--mui-palette-primary-mainChannel) / 1), 0 0 10px rgba(var(--mui-palette-primary-mainChannel) / 0.8)",
  },
  // Spinning neon ring around the active item — same masked conic gradient as the Kanban cards
  // (`.neon-border`, app/globals.css), reusing its `--neon-angle` property and `neon-spin` keyframes,
  // but always on while selected instead of on hover.
  "&::after": {
    content: '""',
    position: "absolute",
    inset: -1,
    padding: "2px",
    borderRadius: "inherit",
    background: "conic-gradient(from var(--neon-angle), transparent 0 55%, var(--mui-palette-primary-main) 80%, transparent 100%)",
    mask: "linear-gradient(#000 0 0) content-box, linear-gradient(#000 0 0)",
    maskComposite: "exclude",
    opacity: 0,
    pointerEvents: "none",
    transition: "opacity 200ms ease",
  },
  "&.Mui-selected::after": {
    opacity: 0.45,
    animation: "neon-spin 2.2s linear infinite",
    "@media (prefers-reduced-motion: reduce)": { animation: "none", background: "transparent" },
  },
  "&.Mui-selected:hover::after, &.Mui-selected:active::after": { opacity: 1 },
  "&.Mui-selected .MuiListItemIcon-root": {
    color: "inherit",
    filter: "drop-shadow(0 0 2px rgba(var(--mui-palette-primary-mainChannel) / 0.5))",
  },
  "&.Mui-selected:hover .MuiListItemIcon-root, &.Mui-selected:active .MuiListItemIcon-root": {
    filter: "drop-shadow(0 0 3px rgba(var(--mui-palette-primary-mainChannel) / 0.9)) drop-shadow(0 0 8px rgba(var(--mui-palette-primary-mainChannel) / 0.5))",
  },
} as const

const subheaderSx = [
  (theme: Theme) => ({ ...theme.typography.overline }),
  { bgcolor: "transparent", lineHeight: "28px", pt: 0.5, px: 1.75, color: "text.secondary" },
]

function startsSubgroup(items: NavLeaf[], index: number) {
  const { subgroup } = items[index]
  return Boolean(subgroup) && subgroup !== items[index - 1]?.subgroup
}

const iconSx = { minWidth: 0, mr: 1.5, color: "inherit", "& svg": { width: 20, height: 20 } } as const

/**
 * Sidebar navigation. `groups` arrive already filtered by permission from the server layout,
 * so the menu is complete on the first paint (no wait for the client session).
 */
export function DashboardSidebar({
  groups,
  brand,
  collapsed,
  onToggle,
  warnings = {},
  activePath,
  onNavigate,
  favorites = [],
}: {
  groups: NavGroup[]
  collapsed: boolean
  brand?: Branding | null
  onToggle: () => void
  /** Pending registrations by item href — shown as an amber "!" with the text as tooltip. */
  warnings?: Record<string, string>
  /** Path to highlight: the clicked destination while it loads, otherwise the current one. */
  activePath: string
  onNavigate: (href: string) => void
  /** Pages the user starred, shown above the modules. */
  favorites?: string[]
}) {
  const pathname = usePathname()
  const activeGroupLabel = useMemo(
    () => (path: string) => groups.find((g) => isGroupActive(path, g))?.label ?? null,
    [groups]
  )
  const [openGroup, setOpenGroup] = useState<string | null>(() => activeGroupLabel(pathname))
  const [lastPathname, setLastPathname] = useState(pathname)
  const [flyout, setFlyout] = useState<{ label: string; anchor: HTMLElement } | null>(null)

  // Only one group is open at a time; navigating re-syncs it to the group of the active route.
  if (pathname !== lastPathname) {
    setLastPathname(pathname)
    setOpenGroup(activeGroupLabel(pathname))
    setFlyout(null)
  }

  // Only the most specific match is active — /projetos/gestao/campos highlights "Propriedades",
  // not also its parent route "Gestão de Projetos".
  const activeHref = findNavItemByPathname(activePath)?.href
  const itemActive = (href: string) => (activeHref ? activeHref === href : isItemActive(activePath, href))

  /** `onNavigate` only fires for client-side navigations: modified clicks still open a new tab. */
  function handleNavigate(href: string, event: NavigateEvent) {
    setFlyout(null)
    if (href === pathname) return
    event.preventDefault()
    onNavigate(href)
  }

  function renderLink(href: string, label: string, icon: string, nested = false) {
    const Icon = NAV_ICONS[icon] ?? Settings
    const link = (
      <ListItemButton
        key={href}
        component={Link}
        href={href}
        onNavigate={(event: NavigateEvent) => handleNavigate(href, event)}
        selected={itemActive(href)}
        sx={{ ...itemSx, justifyContent: collapsed && !nested ? "center" : "flex-start", px: collapsed && !nested ? 1 : 1.75 }}
      >
        <ListItemIcon sx={{ ...iconSx, mr: collapsed && !nested ? 0 : 1.5, position: "relative" }}>
          <Icon />
          {/* Collapsed: a dot on the icon; the item's own tooltip carries the text. */}
          {warnings[href] && collapsed && !nested && <span aria-hidden className="absolute -top-1 -right-1 size-2 rounded-full bg-amber-500" />}
        </ListItemIcon>
        {(!collapsed || nested) && <ListItemText primary={label} slotProps={{ primary: { noWrap: true, title: label, sx: { fontSize: 14, fontWeight: "inherit" } } }} />}
        {warnings[href] && (!collapsed || nested) && <PendingIcon hint={warnings[href]} />}
      </ListItemButton>
    )
    return collapsed && !nested ? (
      <Tooltip key={href} title={warnings[href] ? `${label} — ${warnings[href]}` : label} placement="right">
        {link}
      </Tooltip>
    ) : (
      link
    )
  }

  function renderGroup(group: NavGroup) {
    // A module with a single visible item renders as a plain link.
    if (group.items.length === 1) {
      const item = group.items[0]
      return renderLink(item.href, item.label, item.icon)
    }

    const GroupIcon = NAV_ICONS[group.icon] ?? Settings
    const active = isGroupActive(activePath, group)

    // Collapsed sidebar: one icon per group; click opens a flyout menu with its routes.
    if (collapsed) {
      return (
        <Tooltip key={group.label} title={group.label} placement="right">
          <ListItemButton
            selected={active}
            onClick={(event) => setFlyout({ label: group.label, anchor: event.currentTarget })}
            sx={{ ...itemSx, justifyContent: "center", px: 1 }}
            aria-haspopup="menu"
          >
            <ListItemIcon sx={{ ...iconSx, mr: 0 }}>
              <GroupIcon />
            </ListItemIcon>
          </ListItemButton>
        </Tooltip>
      )
    }

    const isOpen = openGroup === group.label
    return (
      <Fragment key={group.label}>
        <ListItemButton onClick={() => setOpenGroup((prev) => (prev === group.label ? null : group.label))} sx={itemSx} aria-expanded={isOpen}>
          <ListItemIcon sx={iconSx}>
            <GroupIcon />
          </ListItemIcon>
          <ListItemText primary={group.label} slotProps={{ primary: { noWrap: true, title: group.label, sx: { fontSize: 14, fontWeight: 500 } } }} />
          <ChevronDown className={`size-4 shrink-0 transition-transform ${isOpen ? "rotate-180" : ""}`} />
        </ListItemButton>
        <Collapse in={isOpen} timeout="auto" unmountOnExit>
          <List disablePadding sx={{ pl: 2, display: "grid", gap: 0.25, mt: 0.25 }}>
            {group.items.map((item, index) => (
              <Fragment key={item.href}>
                {startsSubgroup(group.items, index) && (
                  <ListSubheader component="li" disableSticky sx={subheaderSx}>
                    {item.subgroup}
                  </ListSubheader>
                )}
                {renderLink(item.href, item.label, item.icon, true)}
              </Fragment>
            ))}
          </List>
        </Collapse>
      </Fragment>
    )
  }

  // Only pages the user can still open: `groups` is already filtered by permission.
  const allItems = groups.flatMap((group) => group.items)
  const favoriteItems = favorites.map((href) => allItems.find((item) => item.href === href)).filter((item): item is NavLeaf => !!item)

  const flyoutGroup = flyout ? groups.find((g) => g.label === flyout.label) : undefined

  return (
    <Box sx={{ display: "flex", flexDirection: "column", height: "100%" }}>
      <Box sx={{ px: collapsed ? 1 : 3, display: "flex", justifyContent: collapsed ? "center" : "flex-start", minHeight: 64, alignItems: "center" }}>
        {brand?.logoUrl ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={brand.logoUrl} alt={brand.name} className={collapsed ? "size-8 object-contain" : "h-10 max-w-56 object-contain"} />
        ) : collapsed ? (
          <Radio className="size-6 text-primary" />
        ) : (
          <h2 className="truncate font-(family-name:--font-orbitron) text-lg font-bold tracking-wider text-primary">{brand?.name ?? "PerschTech"}</h2>
        )}
      </Box>
      {/* Scrollable (wheel, trackpad, keyboard) with the scrollbar hidden (`no-scrollbar`, app/globals.css). */}
      <Box
        component="nav"
        className="no-scrollbar"
        sx={{ flex: 1, minHeight: 0, overflowY: "auto", overflowX: "hidden", px: 1, py: 1 }}
      >
        <List disablePadding sx={{ display: "grid", gap: 0.25 }}>
          {favoriteItems.length > 0 && !collapsed && (
            <>
              <ListSubheader component="li" disableSticky sx={subheaderSx}>
                Favoritos
              </ListSubheader>
              {favoriteItems.map((item) => (
                <Fragment key={`fav-${item.href}`}>{renderLink(item.href, item.label, item.icon)}</Fragment>
              ))}
              <Divider sx={{ my: 0.5 }} />
            </>
          )}
          {groups.map((group) => (
            <Fragment key={group.label}>{renderGroup(group)}</Fragment>
          ))}
        </List>
      </Box>
      <Divider />
      <Box sx={{ p: 1.5 }}>
        <Button variant="ghost" size="sm" className={collapsed ? "w-full justify-center" : "w-full justify-start"} onClick={onToggle} aria-label={collapsed ? "Expandir menu" : "Recolher menu"}>
          {collapsed ? <ChevronRight /> : (<><ChevronLeft /> Recolher</>)}
        </Button>
      </Box>
      <Menu
        open={Boolean(flyoutGroup)}
        anchorEl={flyout?.anchor}
        onClose={() => setFlyout(null)}
        anchorOrigin={{ vertical: "top", horizontal: "right" }}
        transformOrigin={{ vertical: "top", horizontal: "left" }}
        slotProps={{ list: { dense: true, subheader: <ListSubheader sx={{ lineHeight: "32px", fontSize: 12 }}>{flyoutGroup?.label}</ListSubheader> } }}
      >
        {flyoutGroup?.items.flatMap((item, index) => {
          const Icon = NAV_ICONS[item.icon] ?? Settings
          const link = (
            <MenuItem key={item.href} component={Link} href={item.href} onNavigate={(event: NavigateEvent) => handleNavigate(item.href, event)} selected={itemActive(item.href)} sx={{ gap: 1.5, minWidth: 200 }}>
              <Icon className="size-4" />
              {item.label}
            </MenuItem>
          )
          // MUI Menu wants a flat list of children (no Fragments) for keyboard focus.
          if (!startsSubgroup(flyoutGroup.items, index)) return [link]
          return [
            <ListSubheader key={item.subgroup} disableSticky sx={subheaderSx}>
              {item.subgroup}
            </ListSubheader>,
            link,
          ]
        })}
      </Menu>
    </Box>
  )
}
