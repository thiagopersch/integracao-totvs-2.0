"use client"

import { useState } from "react"
import Link from "next/link"
import { useRouter } from "next/navigation"
import { ArrowLeft, ExternalLink, History, Trash2 } from "lucide-react"
import { deleteRubeusGeneration, getRubeusGeneration, type RubeusGenerationDetail } from "@/actions/rubeus-history"
import { GenerationView } from "@/components/rubeus-history/generation-view"
import { ColorBadge } from "@/components/shared/color-badge"
import { LocalDateTime } from "@/components/shared/local-date-time"
import { ConfirmDialog } from "@/components/shared/confirm-dialog"
import { PageHeader } from "@/components/shared/page-header"
import { Accordion, AccordionContent, AccordionItem, AccordionTrigger } from "@/components/ui/accordion"
import { Button } from "@/components/ui/button"
import { Skeleton } from "@/components/ui/skeleton"
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs"
import { RUBEUS_TOOL_META, type RubeusTool } from "@/lib/rubeus-history/tools"
import { toast } from "@/lib/toast"

export type GenerationRow = { id: string; tool: RubeusTool; title: string; createdAt: string; userName: string | null }

type Loaded = { status: "loading" } | { status: "error"; error: string } | { status: "done"; generation: RubeusGenerationDetail }

/**
 * Cadastros › Clientes › Histórico de gerações: one tab per Rubeus tool; each generation is a
 * full-width card whose accordion loads the saved result (with its downloads) on first open.
 */
export function ClientGenerationHistory({
  client,
  tools,
  generations,
}: {
  client: { id: string; name: string; color: string }
  tools: RubeusTool[]
  generations: GenerationRow[]
}) {
  const router = useRouter()
  const [tab, setTab] = useState<RubeusTool | null>(() => tools.find((t) => generations.some((g) => g.tool === t)) ?? tools[0] ?? null)
  const [open, setOpen] = useState<string[]>([])
  const [loaded, setLoaded] = useState<Record<string, Loaded>>({})
  const [toDelete, setToDelete] = useState<GenerationRow | null>(null)
  const [deleting, setDeleting] = useState(false)

  function toggle(next: string[]) {
    setOpen(next)
    for (const id of next) {
      if (loaded[id]) continue
      setLoaded((prev) => ({ ...prev, [id]: { status: "loading" } }))
      void getRubeusGeneration(id).then((res) =>
        setLoaded((prev) => ({ ...prev, [id]: res.success ? { status: "done", generation: res.generation } : { status: "error", error: res.error } }))
      )
    }
  }

  async function confirmDelete() {
    if (!toDelete) return
    setDeleting(true)
    const res = await deleteRubeusGeneration(toDelete.id)
    setDeleting(false)
    if (!res.success) return void toast.error(res.error ?? "Falha ao excluir")
    toast.success("Geração excluída do histórico")
    setToDelete(null)
    router.refresh()
  }

  return (
    <div>
      <Button variant="outline" size="sm" className="mb-3" nativeButton={false} render={<Link href="/registry/clients" />}>
        <ArrowLeft className="size-4" /> Clientes
      </Button>
      <PageHeader title="Histórico de gerações" description="Documentações, buscas, comparações, logs e testes gerados pelas ferramentas Rubeus para este cliente.">
        <ColorBadge label={client.name} color={client.color} solid />
      </PageHeader>

      {tools.length === 0 ? (
        <p className="text-sm text-muted-foreground">Você não tem acesso a nenhuma ferramenta Rubeus.</p>
      ) : (
        <Tabs value={tab} onValueChange={(v: RubeusTool) => setTab(v)}>
          <TabsList>
            {tools.map((t) => (
              <TabsTrigger key={t} value={t}>
                {RUBEUS_TOOL_META[t].label} ({generations.filter((g) => g.tool === t).length})
              </TabsTrigger>
            ))}
          </TabsList>
          {tools.map((t) => {
            const rows = generations.filter((g) => g.tool === t)
            return (
              <TabsContent key={t} value={t} className="mt-4">
                {rows.length === 0 ? (
                  <div className="flex flex-col items-center gap-2 rounded-xl border border-dashed p-10 text-sm text-muted-foreground">
                    <History className="size-6" />
                    Nenhuma geração salva para este cliente.
                    <Button variant="outline" size="sm" nativeButton={false} render={<Link href={RUBEUS_TOOL_META[t].href} />}>
Abrir {RUBEUS_TOOL_META[t].label}
</Button>
                  </div>
                ) : (
                  <Accordion multiple value={open} onValueChange={toggle} className="space-y-3">
                    {rows.map((g) => {
                      const state = loaded[g.id]
                      return (
                        <AccordionItem key={g.id} value={g.id} className="rounded-xl border">
                          <AccordionTrigger className="gap-3">
                            <span className="flex min-w-0 flex-1 flex-col gap-0.5 text-left md:flex-row md:items-center sm:gap-4">
                              <LocalDateTime value={g.createdAt} className="shrink-0 font-mono text-xs text-muted-foreground" />
                              <span className="min-w-0 flex-1 truncate font-medium" title={g.title}>
                                {g.title}
                              </span>
                              {g.userName && <span className="shrink-0 text-xs text-muted-foreground">{g.userName}</span>}
                            </span>
                          </AccordionTrigger>
                          <AccordionContent className="space-y-4">
                            <div className="flex flex-wrap gap-2">
                              <Button variant="outline" size="sm" nativeButton={false} render={<Link href={`${RUBEUS_TOOL_META[t].href}?history=${g.id}`} />}>
<ExternalLink className="size-4" /> Abrir na ferramenta
</Button>
                              <div className="flex-1" />
                              <Button variant="ghost" size="sm" className="text-destructive" onClick={() => setToDelete(g)}>
                                <Trash2 className="size-4" /> Excluir
                              </Button>
                            </div>
                            {open.includes(g.id) &&
                              (!state || state.status === "loading" ? (
                                <Skeleton className="h-40 w-full" />
                              ) : state.status === "error" ? (
                                <p className="text-sm text-destructive">{state.error}</p>
                              ) : (
                                <GenerationView tool={g.tool} title={g.title} result={state.generation.result} />
                              ))}
                          </AccordionContent>
                        </AccordionItem>
                      )
                    })}
                  </Accordion>
                )}
              </TabsContent>
            )
          })}
        </Tabs>
      )}

      <ConfirmDialog
        open={!!toDelete}
        onOpenChange={(o) => !o && setToDelete(null)}
        title="Excluir geração do histórico?"
        description={`"${toDelete?.title ?? ""}" será removida do histórico do cliente. Essa ação não pode ser desfeita.`}
        confirmLabel="Excluir"
        variant="destructive"
        loading={deleting}
        onConfirm={() => void confirmDelete()}
      />
    </div>
  )
}
