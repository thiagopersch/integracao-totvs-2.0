import Link from "next/link"
import { Suspense } from "react"
import { BookOpen, CalendarClock, CheckCheck, ClipboardCheck, MessageSquarePlus, ScrollText, type LucideIcon } from "lucide-react"
import { ShareUnavailable } from "@/components/share/share-unavailable"
import { Card, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { Skeleton } from "@/components/ui/skeleton"
import { tryGetShareContext } from "@/lib/share/context"
import { SHARE_FEATURE_LABELS, type ShareFeature } from "@/lib/share/features"

const FEATURES: Record<ShareFeature, { path: string; icon: LucideIcon; description: string }> = {
  LOGS: { path: "logs", icon: ScrollText, description: "Registros de inscrições e matrículas já analisados." },
  DEMANDS: { path: "demands", icon: CalendarClock, description: "Demandas registradas e horas dedicadas." },
  CHECKLIST: { path: "checklist", icon: ClipboardCheck, description: "Conferência da configuração no TOTVS RM." },
  DOCS: { path: "docs", icon: BookOpen, description: "Documentações geradas para o cliente." },
  REQUESTS: { path: "requests", icon: MessageSquarePlus, description: "Abra um pedido e acompanhe as respostas." },
  CLOSING: { path: "closing", icon: CheckCheck, description: "Horas do mês, para aprovar ou contestar." },
}

async function Overview({ params }: { params: Promise<{ publicId: string }> }) {
  const { publicId } = await params
  const ctx = await tryGetShareContext(publicId)
  if (!ctx) return <ShareUnavailable />

  return (
    <div className="space-y-6">
      <div>
        <h1 className="font-heading text-[clamp(1.25rem,1rem+1.2vw,1.5rem)] font-bold leading-tight">Visão geral</h1>
        <p className="mt-1 text-sm text-muted-foreground">Escolha o que deseja consultar.</p>
      </div>
      <div className="grid gap-4 sm:grid-cols-2">
        {ctx.features.map((feature) => {
          const { path, icon: Icon, description } = FEATURES[feature]
          return (
            <Link key={feature} href={`/share/${publicId}/${path}`} prefetch={false} className="group">
              <Card className="h-full transition-colors group-hover:border-primary/60">
                <CardHeader className="space-y-2">
                  <div className="w-fit rounded-lg bg-primary/10 p-2.5">
                    <Icon className="size-5 text-primary" />
                  </div>
                  <CardTitle className="text-base">{SHARE_FEATURE_LABELS[feature]}</CardTitle>
                  <CardDescription>{description}</CardDescription>
                </CardHeader>
              </Card>
            </Link>
          )
        })}
      </div>
    </div>
  )
}

export default function ShareOverviewPage({ params }: { params: Promise<{ publicId: string }> }) {
  return (
    <Suspense fallback={<Skeleton className="h-48 w-full" />}>
      <Overview params={params} />
    </Suspense>
  )
}
