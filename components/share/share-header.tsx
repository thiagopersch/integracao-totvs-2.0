"use client"

import { useEffect, useState } from "react"
import Link from "next/link"
import { usePathname } from "next/navigation"
import AppBar from "@mui/material/AppBar"
import IconButton from "@mui/material/IconButton"
import Toolbar from "@mui/material/Toolbar"
import { Clock, LogOut, Moon, Sun } from "lucide-react"
import { useAppTheme } from "@/hooks/use-app-theme"
import { cn } from "@/lib/utils"
import { formatDate } from "@/utils/format"

export type ShareNavItem = { href: string; label: string }

function remainingLabel(expiresAt: string): string {
  const ms = new Date(expiresAt).getTime() - Date.now()
  if (ms <= 0) return "expirado"
  const minutes = Math.ceil(ms / 60_000)
  if (minutes < 60) return `${minutes} min`
  const hours = Math.floor(minutes / 60)
  if (hours < 48) return `${hours} h ${minutes % 60 ? `${minutes % 60} min` : ""}`.trim()
  return `${Math.floor(hours / 24)} dias`
}

/** "Acesso expira em …" — the absolute date renders first (same on server and client), the countdown after mount. */
function ExpiryBadge({ expiresAt }: { expiresAt: string | null }) {
  const [countdown, setCountdown] = useState<string | null>(null)

  useEffect(() => {
    if (!expiresAt) return
    const tick = () => setCountdown(remainingLabel(expiresAt))
    tick()
    const timer = window.setInterval(tick, 30_000)
    return () => window.clearInterval(timer)
  }, [expiresAt])

  if (!expiresAt) return null
  return (
    <span
      className="inline-flex items-center gap-1.5 rounded-full bg-muted px-2.5 py-1 text-xs text-muted-foreground"
      title={`Expira em ${formatDate(expiresAt)}`}
    >
      <Clock className="size-3.5" />
      {countdown ? `Expira em ${countdown}` : `Até ${formatDate(expiresAt)}`}
    </span>
  )
}

export function ShareHeader({
  publicId,
  clientName,
  clientImage,
  linkName,
  expiresAt,
  nav,
}: {
  publicId: string
  clientName: string
  clientImage: string | null
  linkName: string
  expiresAt: string | null
  nav: ShareNavItem[]
}) {
  const pathname = usePathname()
  const { resolvedTheme, setTheme } = useAppTheme()

  async function signOut() {
    await fetch("/api/share/session", {
      method: "DELETE",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ publicId }),
    }).catch(() => undefined)
    window.location.replace(`/share/${publicId}`)
  }

  return (
    <header className="sticky top-0 z-10">
      <AppBar position="static" color="inherit" elevation={0} className="glass-bar" sx={{ bgcolor: "transparent", borderRadius: 0 }}>
        <Toolbar className="gap-3">
          {clientImage ? (
            // eslint-disable-next-line @next/next/no-img-element -- client logo (own storage), size-capped
            <img src={clientImage} alt="" className="size-8 shrink-0 rounded-md object-contain" />
          ) : null}
          <div className="min-w-0 flex-1">
            <p className="truncate font-heading text-sm font-semibold leading-tight">{clientName}</p>
            <p className="truncate text-xs text-muted-foreground">{linkName}</p>
          </div>
          <div className="hidden sm:block">
            <ExpiryBadge expiresAt={expiresAt} />
          </div>
          <IconButton aria-label="Alternar tema" onClick={() => setTheme(resolvedTheme === "dark" ? "light" : "dark")}>
            {resolvedTheme === "dark" ? <Sun className="size-5" /> : <Moon className="size-5" />}
          </IconButton>
          <IconButton aria-label="Sair" onClick={signOut}>
            <LogOut className="size-5" />
          </IconButton>
        </Toolbar>
        <nav aria-label="Módulos" className="no-scrollbar flex gap-1 overflow-x-auto px-3 pb-2 sm:px-6">
          {nav.map((item) => {
            const active = item.href === `/share/${publicId}` ? pathname === item.href : pathname.startsWith(item.href)
            return (
              <Link
                key={item.href}
                href={item.href}
                prefetch={false}
                aria-current={active ? "page" : undefined}
                className={cn(
                  "whitespace-nowrap rounded-md px-3 py-1.5 text-sm font-medium transition-colors",
                  active ? "bg-primary/10 text-primary" : "text-muted-foreground hover:bg-muted hover:text-foreground"
                )}
              >
                {item.label}
              </Link>
            )
          })}
        </nav>
        <div className="px-3 pb-2 sm:hidden">
          <ExpiryBadge expiresAt={expiresAt} />
        </div>
      </AppBar>
    </header>
  )
}
