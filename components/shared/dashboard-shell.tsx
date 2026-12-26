"use client"

import { useState, useTransition } from "react"
import Link from "next/link"
import { usePathname, useRouter } from "next/navigation"
import AppBar from "@mui/material/AppBar"
import Box from "@mui/material/Box"
import Drawer from "@mui/material/Drawer"
import IconButton from "@mui/material/IconButton"
import Toolbar from "@mui/material/Toolbar"
import Tooltip from "@mui/material/Tooltip"
import Typography from "@mui/material/Typography"
import { CircleHelp, EllipsisVertical, LogOut, Menu as MenuIcon, Moon, Search, Star, Sun, User } from "lucide-react"
import { logoutAction } from "@/actions/auth/login"
import { OrganizationSwitcher } from "@/components/shared/organization-switcher"
import type { Branding } from "@/lib/branding"
import type { OrganizationOption } from "@/queries/organizations"
import { AiAssistantBubble } from "@/components/ai-assistant/ai-assistant-bubble"
import { CommandPalette } from "@/components/shared/command-palette"
import { DashboardSidebar } from "@/components/shared/dashboard-sidebar"
import { NotificationBell } from "@/components/shared/notification-bell"
import { PageHelpButton, PageHelpDialog } from "@/components/shared/page-help-button"
import { PendingPage } from "@/components/shared/pending-page"
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar"
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu"
import { useAppTheme } from "@/hooks/use-app-theme"
import { findNavItemByPathname, type NavGroup } from "@/lib/nav-items"
import { toast } from "@/lib/toast"
import { usePreference } from "@/providers/preferences-provider"

export const SIDEBAR_COOKIE = "sidebar-collapsed"
// Wide enough for the longest labels ("Inscrições e matrículas", nested) on one line.
const WIDTH = 288
const MINI_WIDTH = 64

type ShellUser = { name: string; email: string; image: string | null }

export function DashboardShell({
  children,
  groups,
  initialCollapsed,
  aiEnabled,
  user,
  warnings,
  brand,
  organizations,
  organizationId,
}: {
  children: React.ReactNode
  groups: NavGroup[]
  initialCollapsed: boolean
  aiEnabled: boolean
  user: ShellUser
  warnings?: Record<string, string>
  brand: Branding | null
  organizations: OrganizationOption[]
  organizationId: string
}) {
  const pathname = usePathname()
  const router = useRouter()
  const { resolvedTheme, setTheme } = useAppTheme()
  const [collapsed, setCollapsed] = useState(initialCollapsed)
  const [mobileOpen, setMobileOpen] = useState(false)
  const [lastPathname, setLastPathname] = useState(pathname)

  if (pathname !== lastPathname) {
    setLastPathname(pathname)
    setMobileOpen(false)
  }

  // When the destination isn't prefetched yet (slow server, cold function), Next keeps the old page
  // on screen until the server answers and the click looks ignored. Menu navigations go through this
  // transition so the selection, the title and a skeleton change on the click itself.
  const [navigating, startNavigation] = useTransition()
  const [requestedHref, setRequestedHref] = useState<string | null>(null)
  const pendingHref = navigating ? requestedHref : null
  const shownPath = pendingHref ?? pathname
  const [searchOpen, setSearchOpen] = useState(false)
  const [helpOpen, setHelpOpen] = useState(false)
  const [storedFavorites, setFavorites] = usePreference<string[]>("favorites")
  const favorites = storedFavorites ?? []

  // Trail of the header: module › page › what is open inside it.
  const current = findNavItemByPathname(shownPath)
  const currentModule = groups.find((group) => group.items.some((item) => item.href === current?.href))
  const inside = !!current && shownPath !== current.href
  const isFavorite = !!current && favorites.includes(current.href)
  const toggleFavorite = () => {
    if (!current) return
    setFavorites(isFavorite ? favorites.filter((href) => href !== current.href) : [...favorites, current.href].slice(-15))
  }

  function navigate(href: string) {
    setRequestedHref(href)
    setMobileOpen(false)
    startNavigation(() => router.push(href))
  }

  function toggleCollapsed() {
    const next = !collapsed
    setCollapsed(next)
    // Read by the server layout, so a reload keeps the sidebar as the user left it.
    document.cookie = `${SIDEBAR_COOKIE}=${next ? "1" : "0"}; path=/; max-age=31536000; samesite=lax`
  }

  const isDark = resolvedTheme === "dark"
  const toggleTheme = () => setTheme(isDark ? "light" : "dark")

  async function handleLogout() {
    const res = await logoutAction()
    if (res.success) {
      toast.success("Sessão encerrada")
      router.push("/login")
      router.refresh()
    }
  }

  const width = collapsed ? MINI_WIDTH : WIDTH

  return (
    // h-dvh (not h-screen): on mobile browsers 100vh includes the collapsible address bar.
    <Box sx={{ display: "flex", height: "100dvh", overflow: "hidden", bgcolor: "background.default" }}>
      <Drawer
        variant="permanent"
        sx={{
          display: { xs: "none", md: "block" },
          width,
          flexShrink: 0,
          transition: (theme) => theme.transitions.create("width"),
          "& .MuiDrawer-paper": { width, overflowX: "hidden", position: "relative", transition: (theme) => theme.transitions.create("width"), border: 0, borderRight: "1px solid var(--hairline)", borderRadius: 0, zIndex: 2 },
        }}
      >
        <DashboardSidebar brand={brand} warnings={warnings} groups={groups} collapsed={collapsed} onToggle={toggleCollapsed} activePath={shownPath} onNavigate={navigate} favorites={favorites} />
      </Drawer>
      <Drawer
        variant="temporary"
        open={mobileOpen}
        onClose={() => setMobileOpen(false)}
        ModalProps={{ keepMounted: false }}
        sx={{ display: { xs: "block", md: "none" }, "& .MuiDrawer-paper": { width: WIDTH, maxWidth: "85vw" } }}
      >
        <DashboardSidebar brand={brand} warnings={warnings} groups={groups} collapsed={false} onToggle={() => setMobileOpen(false)} activePath={shownPath} onNavigate={navigate} favorites={favorites} />
      </Drawer>

      <Box sx={{ display: "flex", minWidth: 0, flex: 1, flexDirection: "column", overflow: "hidden" }}>
        {/* First stop of the Tab key: keyboard and screen-reader users jump over the menu. */}
        <a href="#conteudo" className="sr-only focus:not-sr-only focus:fixed focus:left-2 focus:top-2 focus:z-[2000] focus:rounded-md focus:bg-background focus:px-3 focus:py-2">
          Pular para o conteúdo
        </a>
        <AppBar position="static" color="inherit" elevation={0} className="glass-bar" sx={{ zIndex: 1, bgcolor: "transparent", borderRadius: 0 }}>
          <Toolbar sx={{ gap: 0.5, minHeight: { xs: 56, md: 64 }, px: { xs: 1, md: 2 } }}>
            <IconButton aria-label="Abrir menu" onClick={() => setMobileOpen(true)} sx={{ display: { md: "none" } }}>
              <MenuIcon className="size-5" />
            </IconButton>
            <IconButton aria-label={collapsed ? "Expandir menu" : "Recolher menu"} onClick={toggleCollapsed} sx={{ display: { xs: "none", md: "inline-flex" } }}>
              <MenuIcon className="size-5" />
            </IconButton>
            {/* Spans, not headings: each page keeps its own <h1>. */}
            <Box component="nav" aria-label="Trilha" sx={{ flex: 1, minWidth: 0, display: "flex", alignItems: "center", gap: 0.75 }}>
              {currentModule && currentModule.items.length > 1 && (
                <Typography component="span" noWrap sx={{ display: { xs: "none", md: "inline" }, color: "text.secondary", fontSize: "0.875rem" }}>
                  {currentModule.label} ›
                </Typography>
              )}
              {/* Phones: long page names take a second line instead of being cut. */}
              <Typography
                component="span"
                className="font-heading line-clamp-2 md:line-clamp-1"
                sx={{ minWidth: 0, fontSize: { xs: "1rem", md: "1.125rem" }, lineHeight: 1.25, fontWeight: 700 }}
              >
                {inside ? (
                  <Link href={current.href} className="hover:underline">
                    {current.label}
                  </Link>
                ) : (
                  current?.label
                )}
              </Typography>
              {inside && (
                <Typography component="span" noWrap sx={{ color: "text.secondary", fontSize: "0.875rem" }}>
                  › Detalhe
                </Typography>
              )}
              {current && (
                <Tooltip title={isFavorite ? "Remover dos favoritos" : "Adicionar aos favoritos"}>
                  <IconButton size="small" aria-label="Favoritar página" aria-pressed={isFavorite} onClick={toggleFavorite} sx={{ display: { xs: "none", md: "inline-flex" } }}>
                    <Star className={isFavorite ? "size-4 fill-amber-400 text-amber-400" : "size-4"} />
                  </IconButton>
                </Tooltip>
              )}
            </Box>
            <Box sx={{ display: { xs: "none", md: "contents" } }}>
              {current && <PageHelpButton href={current.href} label={current.label} />}
              <Tooltip title="Buscar (Ctrl/Cmd + K)">
                <IconButton aria-label="Busca global" onClick={() => setSearchOpen(true)}>
                  <Search className="size-5" />
                </IconButton>
              </Tooltip>
              <Tooltip title={isDark ? "Tema claro" : "Tema escuro"}>
                <IconButton aria-label="Alternar tema" onClick={toggleTheme}>
                  {isDark ? <Sun className="size-5" /> : <Moon className="size-5" />}
                </IconButton>
              </Tooltip>
            </Box>
            {/* Phones: the same actions behind one button, so the page name has room. */}
            <Box sx={{ display: { xs: "block", md: "none" } }}>
              <DropdownMenu>
                <DropdownMenuTrigger aria-label="Mais opções" className="flex min-h-11 min-w-11 cursor-pointer items-center justify-center rounded-full hover:bg-foreground/5">
                  <EllipsisVertical className="size-5" />
                </DropdownMenuTrigger>
                <DropdownMenuContent align="end" className="w-60">
                  {current && (
                    <DropdownMenuItem onClick={toggleFavorite}>
                      <Star className={isFavorite ? "fill-amber-400 text-amber-400" : undefined} />
                      {isFavorite ? "Remover dos favoritos" : "Adicionar aos favoritos"}
                    </DropdownMenuItem>
                  )}
                  {current && (
                    <DropdownMenuItem onClick={() => setHelpOpen(true)}>
                      <CircleHelp /> Ajuda desta página
                    </DropdownMenuItem>
                  )}
                  <DropdownMenuItem onClick={() => setSearchOpen(true)}>
                    <Search /> Buscar
                  </DropdownMenuItem>
                  <DropdownMenuItem onClick={toggleTheme}>
                    {isDark ? <Sun /> : <Moon />}
                    {isDark ? "Tema claro" : "Tema escuro"}
                  </DropdownMenuItem>
                </DropdownMenuContent>
              </DropdownMenu>
            </Box>
            {organizations.length > 1 && <OrganizationSwitcher organizations={organizations} current={organizationId} />}
            <NotificationBell />
            <DropdownMenu>
              <DropdownMenuTrigger aria-label="Conta" className="ml-1 flex cursor-pointer items-center justify-center rounded-full p-1 hover:bg-foreground/5 max-md:min-h-11 max-md:min-w-11">
                <Avatar className="size-8">
                  <AvatarImage src={user.image} />
                  <AvatarFallback>{(user.name || "??").slice(0, 2).toUpperCase()}</AvatarFallback>
                </Avatar>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end" className="w-56">
                <DropdownMenuLabel className="flex flex-col">
                  <span className="text-sm font-medium text-foreground">{user.name}</span>
                  <span className="text-xs font-normal">{user.email}</span>
                </DropdownMenuLabel>
                <DropdownMenuSeparator />
                <DropdownMenuItem onClick={() => navigate("/profile")}>
                  <User /> Perfil
                </DropdownMenuItem>
                <DropdownMenuSeparator />
                <DropdownMenuItem onClick={handleLogout}>
                  <LogOut /> Sair
                </DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>
          </Toolbar>
        </AppBar>
        {/* Phones: room below the content, so the floating assistant button never covers the last control. */}
        <Box component="main" id="conteudo" tabIndex={-1} className="tech-backdrop" sx={{ flex: 1, overflow: "auto", pb: { xs: aiEnabled ? "80px" : 0, md: 0 } }}>
          {pendingHref && <PendingPage />}
          {/* Hidden, not unmounted: an abandoned or redirected navigation keeps the page's state. */}
          <div className={pendingHref ? "hidden" : "contents"}>{children}</div>
        </Box>
      </Box>
      <AiAssistantBubble enabled={aiEnabled} />
      {current && <PageHelpDialog href={current.href} label={current.label} open={helpOpen} onOpenChange={setHelpOpen} />}
      <CommandPalette open={searchOpen} onOpenChange={setSearchOpen} groups={groups} onNavigate={navigate} />
    </Box>
  )
}
