import { CheckCircle2, CircleAlert } from "lucide-react"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import { systemHealthService } from "@/services/system-health.service"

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

export async function HealthPanel({ organizationId }: { organizationId: string }) {
  const [checks, runs] = await Promise.all([systemHealthService.checks(organizationId), systemHealthService.cronRuns()])
  return (
    <div className="grid gap-4 lg:grid-cols-2">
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
    </div>
  )
}
