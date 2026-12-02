import Link from "next/link"
import { Suspense } from "react"
import { ArrowLeft, BookOpen, FileText } from "lucide-react"
import { GenerationView } from "@/components/rubeus-history/generation-view"
import { ShareFeatureOff, ShareUnavailable } from "@/components/share/share-unavailable"
import { LocalDateTime } from "@/components/shared/local-date-time"
import { PageHeader } from "@/components/shared/page-header"
import { Button } from "@/components/ui/button"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import { Skeleton } from "@/components/ui/skeleton"
import { tryGetShareContext } from "@/lib/share/context"
import { SHARE_DOC_TOOL_LABELS, allowedDocTools, isShareDocTool } from "@/lib/share/features"
import { isUuid } from "@/lib/share/ids"
import { rubeusHistoryService } from "@/services/rubeus-history.service"

type Props = {
  params: Promise<{ publicId: string }>
  searchParams: Promise<Record<string, string | string[] | undefined>>
}

async function Docs({ params, searchParams }: Props) {
  const { publicId } = await params
  const { g } = await searchParams
  const ctx = await tryGetShareContext(publicId)
  if (!ctx) return <ShareUnavailable />
  if (!ctx.features.includes("DOCS")) return <ShareFeatureOff />

  const tools = allowedDocTools(ctx.config)
  const base = `/share/${publicId}/docs`

  // One generation, rendered by the same component (and with the same downloads) as the internal history.
  if (typeof g === "string") {
    const generation = isUuid(g) ? await rubeusHistoryService.getForShare(g, ctx.clientId, ctx.organizationId, tools) : null
    if (!generation) return <ShareUnavailable description="Esta documentação não está disponível." />
    return (
      <div className="space-y-4">
        <Button variant="outline" size="sm" nativeButton={false} render={<Link href={base} prefetch={false} />}>
          <ArrowLeft className="size-4" /> Documentações
        </Button>
        <PageHeader title={generation.title}>
          <LocalDateTime value={generation.createdAt.toISOString()} className="font-mono text-xs text-muted-foreground" />
        </PageHeader>
        <GenerationView tool={generation.tool} title={generation.title} result={generation.result} />
      </div>
    )
  }

  const generations = await rubeusHistoryService.listForShare(ctx.clientId, ctx.organizationId, tools)
  const groups = tools
    .map((tool) => ({ tool, items: generations.filter((item) => item.tool === tool) }))
    .filter((group) => group.items.length > 0 && isShareDocTool(group.tool))

  return (
    <>
      <PageHeader title="Documentação" description="Documentações geradas e salvas para este cliente." />
      {groups.length === 0 ? (
        <div className="flex flex-col items-center gap-2 rounded-xl border border-dashed p-10 text-sm text-muted-foreground">
          <BookOpen className="size-6" />
          Nenhuma documentação disponível ainda.
        </div>
      ) : (
        <div className="space-y-6">
          {groups.map((group) => (
            <Card key={group.tool}>
              <CardHeader>
                <CardTitle className="text-base">{SHARE_DOC_TOOL_LABELS[group.tool as keyof typeof SHARE_DOC_TOOL_LABELS]}</CardTitle>
              </CardHeader>
              <CardContent className="space-y-2">
                {group.items.map((item) => (
                  <Link
                    key={item.id}
                    href={`${base}?g=${item.id}`}
                    prefetch={false}
                    className="flex items-center gap-3 rounded-md border border-border p-3 transition-colors hover:border-primary/60 hover:bg-muted/50"
                  >
                    <FileText className="size-4 shrink-0 text-muted-foreground" />
                    <span className="min-w-0 flex-1 truncate font-medium" title={item.title}>
                      {item.title}
                    </span>
                    <LocalDateTime value={item.createdAt.toISOString()} className="shrink-0 font-mono text-xs text-muted-foreground" />
                  </Link>
                ))}
              </CardContent>
            </Card>
          ))}
        </div>
      )}
    </>
  )
}

export default function ShareDocsPage(props: Props) {
  return (
    <Suspense fallback={<Skeleton className="h-64 w-full" />}>
      <Docs {...props} />
    </Suspense>
  )
}
