import { CheckCircle2, CircleAlert } from "lucide-react"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import { systemHealthService } from "@/services/system-health.service"
import { tbcMonitorService } from "@/services/tbc-monitor.service"

const when = (date: Date) => date.toLocaleString("pt-BR", { dateStyle: "short", timeStyle: "short", timeZone: "America/Sao_Paulo" })

function Line({ ok, label, detail }: { ok: boolean | null; label: string; detail: string }) {
  return (
    <li className="flex items-start gap-2 text-sm">
      {ok === false ? <CircleAlert className="mt-0.5 h-4 w-4 shrink-0 text-destructive" /> : <CheckCircle2 className={`mt-0.5 h-4 w-4 shrink-0 ${ok ? "text-primary" : "text-muted-foreground/40"}`} />}
      <span className="font-medium">{label}</span>
      <span className="ml-auto text-right text-muted-foreground">{detail}</span>
    </li>
  )
}

export async function ServicesPanel({ organizationId, allowedClientIds }: { organizationId: string; allowedClientIds: string[] }) {
  const [checks, tbcs] = await Promise.all([
    systemHealthService.checks(organizationId),
    tbcMonitorService.status(organizationId, allowedClientIds).catch(() => []),
  ])
  const monitored = tbcs.filter((tbc) => tbc.healthChecks.length > 0)
  return (
    <div className="space-y-4">
      <Card>
        <CardHeader>
          <CardTitle className="text-base">Serviços</CardTitle>
        </CardHeader>
        <CardContent>
          <ul className="space-y-3">
            {checks.map((check) => (
              <Line key={check.label} {...check} />
            ))}
          </ul>
        </CardContent>
      </Card>
      {monitored.length > 0 && (
        <Card>
          <CardHeader>
            <CardTitle className="text-base">Conexões TOTVS RM</CardTitle>
          </CardHeader>
          <CardContent>
            <ul className="space-y-3">
              {monitored.map((tbc) => {
                const [latest] = tbc.healthChecks
                return (
                  <li key={tbc.id} className="flex flex-wrap items-center gap-2 text-sm">
                    {latest.ok ? <CheckCircle2 className="h-4 w-4 shrink-0 text-primary" /> : <CircleAlert className="h-4 w-4 shrink-0 text-destructive" />}
                    <span className="font-medium">{tbc.name}</span>
                    <span className="flex gap-0.5" aria-label="Últimas verificações, da mais antiga para a mais nova">
                      {[...tbc.healthChecks].reverse().map((check) => (
                        <span key={check.createdAt.toISOString()} title={`${when(check.createdAt)} · ${check.ok ? `${check.durationMs} ms` : check.error}`} className={`h-4 w-1.5 rounded-sm ${check.ok ? "bg-primary" : "bg-destructive"}`} />
                      ))}
                    </span>
                    <span className="ml-auto text-right text-muted-foreground">
                      {when(latest.createdAt)} · {latest.ok ? `${latest.durationMs} ms` : latest.error}
                    </span>
                  </li>
                )
              })}
            </ul>
          </CardContent>
        </Card>
      )}
    </div>
  )
}

export async function JobsPanel() {
  const runs = await systemHealthService.cronRuns()
  return (
    <Card>
      <CardHeader>
        <CardTitle className="text-base">Tarefas periódicas</CardTitle>
      </CardHeader>
      <CardContent>
        <ul className="space-y-3">
          {runs?.map(({ task, label, run }) => (
            <Line key={task} label={label} ok={run ? run.ok : null} detail={run ? `${when(run.lastRunAt)}${run.ok ? "" : ` · ${run.error}`}` : "Ainda não registrou execução"} />
          )) ?? <li className="text-sm text-muted-foreground">Aplique a migração do banco para ver as execuções.</li>}
        </ul>
      </CardContent>
    </Card>
  )
}
