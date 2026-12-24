"use client"

import { useState, useTransition } from "react"
import { useRouter } from "next/navigation"
import { decideClosing } from "@/actions/share-portal"
import { LocalDateTime } from "@/components/shared/local-date-time"
import { Button } from "@/components/ui/button"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import { Field, FieldLabel } from "@/components/ui/field"
import { Input } from "@/components/ui/input"
import { Textarea } from "@/components/ui/textarea"
import { toast } from "@/lib/toast"

export type ShareClosingMonth = {
  period: string
  availableHours: number
  usedHours: number
  excessHours: number
  demands: { date: string; name: string; minutes: number; status: string }[]
  decision: { approved: boolean; authorName: string; note: string | null; createdAt: string } | null
}

const hours = (value: number) => `${value.toLocaleString("pt-BR", { maximumFractionDigits: 2 })} h`
const monthLabel = (period: string) => `${period.slice(5)}/${period.slice(0, 4)}`
const day = (date: string) => date.split("-").reverse().join("/")

export function ShareClosingView({ publicId, months }: { publicId: string; months: ShareClosingMonth[] }) {
  const router = useRouter()
  const [pending, startTransition] = useTransition()
  const [authorName, setAuthorName] = useState("")
  const [notes, setNotes] = useState<Record<string, string>>({})

  function decide(period: string, approved: boolean) {
    startTransition(async () => {
      const result = await decideClosing(publicId, { period, approved, authorName, note: notes[period] })
      if (!result.success) return void toast.error(result.error)
      toast.success(approved ? "Horas aprovadas" : "Contestação enviada")
      setNotes((current) => ({ ...current, [period]: "" }))
      router.refresh()
    })
  }

  if (months.length === 0) return <p className="text-sm text-muted-foreground">Não há fechamento nos últimos meses.</p>

  return (
    <div className="space-y-6">
      <Field className="max-w-sm">
        <FieldLabel htmlFor="closing-author">Seu nome (para aprovar ou contestar)</FieldLabel>
        <Input id="closing-author" maxLength={80} value={authorName} onChange={(e) => setAuthorName(e.target.value)} />
      </Field>
      {months.map((month) => (
        <Card key={month.period}>
          <CardHeader>
            <CardTitle className="text-base">{monthLabel(month.period)}</CardTitle>
            <p className="text-sm text-muted-foreground">
              {hours(month.usedHours)} usadas de {hours(month.availableHours)} disponíveis
              {month.excessHours > 0 ? ` · ${hours(month.excessHours)} excedentes` : ""}
            </p>
          </CardHeader>
          <CardContent className="space-y-3">
            {month.demands.length > 0 && (
              <ul className="space-y-1 text-sm">
                {month.demands.map((demand, i) => (
                  <li key={i} className="flex flex-wrap justify-between gap-x-4">
                    <span className="min-w-0 break-words">
                      {day(demand.date)} · {demand.name}
                    </span>
                    <span className="tabular-nums text-muted-foreground">
                      {hours(demand.minutes / 60)} · {demand.status}
                    </span>
                  </li>
                ))}
              </ul>
            )}
            {month.decision && (
              <p className="break-words rounded-lg border border-border p-3 text-sm">
                <span className="font-medium">{month.decision.approved ? "Aprovado" : "Contestado"}</span> por {month.decision.authorName} em{" "}
                <LocalDateTime value={month.decision.createdAt} />
                {month.decision.note ? `: ${month.decision.note}` : ""}
              </p>
            )}
            <Field>
              <FieldLabel htmlFor={`note-${month.period}`}>Observação (obrigatória para contestar)</FieldLabel>
              <Textarea id={`note-${month.period}`} rows={2} maxLength={1000} value={notes[month.period] ?? ""} onChange={(e) => setNotes((c) => ({ ...c, [month.period]: e.target.value }))} />
            </Field>
            <div className="flex flex-wrap gap-2">
              <Button disabled={pending || authorName.trim().length < 2} onClick={() => decide(month.period, true)}>
                Aprovar horas
              </Button>
              <Button variant="outline" disabled={pending || authorName.trim().length < 2 || !notes[month.period]?.trim()} onClick={() => decide(month.period, false)}>
                Contestar
              </Button>
            </div>
          </CardContent>
        </Card>
      ))}
    </div>
  )
}
