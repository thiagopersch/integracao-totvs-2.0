"use client"

import { useEffect, useRef, useState } from "react"
import { usePathname, useRouter, useSearchParams } from "next/navigation"
import { Bookmark, Check, ChevronDown, Star, Trash2 } from "lucide-react"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog"
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu"
import { usePreference } from "@/providers/preferences-provider"
import { screenPath, type ViewsPreference } from "@/lib/preferences"

/** The filters, search and order of a list live in the URL: a saved view is that query string. */
function viewQuery(params: URLSearchParams) {
  const copy = new URLSearchParams(params.toString())
  copy.delete("page")
  copy.sort()
  return copy.toString()
}

export function SavedViewsMenu() {
  const router = useRouter()
  const pathname = usePathname()
  const params = useSearchParams()
  const [stored, setStored] = usePreference<ViewsPreference>(`views:${screenPath(pathname)}`)
  const views = stored?.items ?? []
  const current = viewQuery(params)
  const [naming, setNaming] = useState(false)
  const [name, setName] = useState("")

  // The default view applies when the screen is opened clean, once: clearing filters later stays clear.
  const applied = useRef(false)
  useEffect(() => {
    if (applied.current) return
    applied.current = true
    const preset = stored?.items.find((view) => view.name === stored.defaultName)
    if (preset && params.toString() === "") router.replace(`${pathname}?${preset.query}`)
  }, [stored, params, pathname, router])

  const open = (query: string) => router.push(query ? `${pathname}?${query}` : pathname)

  function save() {
    const trimmed = name.trim()
    if (!trimmed) return
    setStored({
      items: [...views.filter((view) => view.name !== trimmed), { name: trimmed, query: current }],
      defaultName: stored?.defaultName,
    })
    setNaming(false)
    setName("")
  }

  const active = views.find((view) => viewQuery(new URLSearchParams(view.query)) === current)

  return (
    <>
      <DropdownMenu>
        <DropdownMenuTrigger render={<Button type="button" variant="outline" size="sm" className="h-9" />}>
          <Bookmark className="mr-2 h-4 w-4" /> {active?.name ?? "Visões"} <ChevronDown className="ml-1 h-4 w-4" />
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end" className="min-w-60">
          <DropdownMenuLabel>Minhas visões</DropdownMenuLabel>
          {views.length === 0 && <p className="px-3 py-1 text-xs text-muted-foreground">Nenhuma visão salva nesta tela</p>}
          {views.map((view) => (
            <DropdownMenuItem key={view.name} onClick={() => open(view.query)}>
              {view === active ? <Check /> : <Bookmark />}
              <span className="flex-1 truncate">{view.name}</span>
              {view.name === stored?.defaultName && <span className="text-xs text-muted-foreground">padrão</span>}
            </DropdownMenuItem>
          ))}
          <DropdownMenuSeparator />
          <DropdownMenuItem disabled={!current} onClick={() => setNaming(true)}>
            <Bookmark /> Salvar filtros atuais…
          </DropdownMenuItem>
          {active && (
            <>
              <DropdownMenuItem
                onClick={() =>
                  setStored({ items: views, defaultName: stored?.defaultName === active.name ? undefined : active.name })
                }
              >
                <Star /> {stored?.defaultName === active.name ? "Deixar de usar como padrão" : "Usar como padrão"}
              </DropdownMenuItem>
              <DropdownMenuItem
                onClick={() =>
                  setStored({
                    items: views.filter((view) => view !== active),
                    defaultName: stored?.defaultName === active.name ? undefined : stored?.defaultName,
                  })
                }
              >
                <Trash2 /> Excluir visão “{active.name}”
              </DropdownMenuItem>
            </>
          )}
        </DropdownMenuContent>
      </DropdownMenu>
      <Dialog open={naming} onOpenChange={setNaming}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Salvar visão</DialogTitle>
            <DialogDescription>Guarda a busca, os filtros e a ordenação atuais. Datas ficam como estão hoje.</DialogDescription>
          </DialogHeader>
          <Input
            autoFocus
            aria-label="Nome da visão"
            placeholder="Ex.: Minhas pendentes"
            maxLength={60}
            value={name}
            onChange={(e) => setName(e.target.value)}
            onKeyDown={(e) => e.key === "Enter" && save()}
          />
          <DialogFooter>
            <Button type="button" onClick={save} disabled={!name.trim()}>
              Salvar
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  )
}
