"use client"

// Score 0–100 of the client, with what is taking points away.

import { InsightsError } from "@/components/dashboard/insights/insight-parts"
import { useInsights } from "@/components/dashboard/insights/use-insights"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import { Skeleton } from "@/components/ui/skeleton"
import type { getClientDashboardHealth } from "@/actions/client-dashboard"
import type { Period } from "@/lib/period"
import { formatDate } from "@/utils/format"

type Health = Awaited<ReturnType<typeof getClientDashboardHealth>>

const BAND: Record<Health["band"], { label: string; color: string }> = {
  healthy: { label: "Saudável", color: "var(--chart-good)" },
  attention: { label: "Atenção", color: "var(--chart-warning)" },
  critical: { label: "Crítico", color: "var(--chart-critical)" },
  no_data: { label: "Sem dados", color: "var(--muted-foreground)" },
}

export function HealthCard({ load }: { load: (period: Period | null) => Promise<Health> }) {
  const { data, failed } = useInsights(load, null)
  if (failed) return <InsightsError />
  if (!data) return <Skeleton className="h-[120px] w-full" />
  const band = BAND[data.band]

  return (
    <Card>
      <CardHeader className="pb-2">
        <CardTitle className="text-sm font-medium">Saúde do cliente</CardTitle>
      </CardHeader>
      <CardContent className="flex flex-col gap-4 md:flex-row md:items-start">
        <div className="shrink-0 md:w-40">
          <div className="text-3xl font-bold" style={{ color: band.color }}>
            {data.score ?? "—"}
          </div>
          <div className="text-sm font-medium">{band.label}</div>
        </div>
        <div className="min-w-0 flex-1 text-sm">
          {data.band === "no_data" ? (
            <p className="text-muted-foreground">
              A nota aparece depois da primeira busca de erros concluída para este cliente.
            </p>
          ) : !data.lines.length && !data.hiddenPoints ? (
            <p className="text-muted-foreground">Nada está tirando pontos.</p>
          ) : (
            <ul className="space-y-1">
              {data.lines.map((line) => (
                <li key={line.factor} className="flex justify-between gap-4">
                  <span>{line.label}</span>
                  <span className="shrink-0 text-muted-foreground">−{line.points.toLocaleString("pt-BR")}</span>
                </li>
              ))}
              {data.hiddenPoints > 0 && (
                <li className="flex justify-between gap-4 text-muted-foreground">
                  <span>Outros dados que seu perfil não visualiza</span>
                  <span className="shrink-0">−{data.hiddenPoints}</span>
                </li>
              )}
            </ul>
          )}
          {data.lastSyncAt && (
            <p className="mt-2 text-xs text-muted-foreground">Última busca de erros: {formatDate(data.lastSyncAt)}</p>
          )}
        </div>
      </CardContent>
    </Card>
  )
}
