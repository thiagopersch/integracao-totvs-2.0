"use client"

import { useState } from "react"
import { Plus } from "lucide-react"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { cn } from "@/lib/utils"
import { TEMPLATE_THRESHOLD_MAX, TEMPLATE_THRESHOLD_MIN, normalizeUsageThresholds } from "@/lib/contract-usage"
import { USAGE_THRESHOLD_PRESETS } from "@/lib/message-templates/events"

const MAX_THRESHOLDS = 10

/**
 * CONTRACT_USAGE per client: in which % of the month's consumption the client is e-mailed. Each %
 * is sent once per client every month.
 */
export function UsageThresholdsField({
  value,
  onChange,
  error,
}: {
  value: number[]
  onChange: (value: number[]) => void
  error?: string
}) {
  const [draft, setDraft] = useState("")
  const [draftError, setDraftError] = useState("")

  const toggle = (percent: number) => {
    if (value.includes(percent)) onChange(value.filter((v) => v !== percent))
    else if (value.length < MAX_THRESHOLDS) onChange(normalizeUsageThresholds([...value, percent]))
  }

  function addDraft() {
    const percent = Number(draft.replace("%", "").trim())
    if (!Number.isInteger(percent) || percent < TEMPLATE_THRESHOLD_MIN || percent > TEMPLATE_THRESHOLD_MAX) {
      setDraftError(`Informe um número inteiro de ${TEMPLATE_THRESHOLD_MIN} a ${TEMPLATE_THRESHOLD_MAX}`)
      return
    }
    setDraftError("")
    setDraft("")
    if (!value.includes(percent)) toggle(percent)
  }

  const extra = value.filter((v) => !(USAGE_THRESHOLD_PRESETS as readonly number[]).includes(v))
  return (
    <div className="space-y-1.5">
      <Label htmlFor="usage-threshold">Avisar o cliente ao consumir (%)</Label>
      <div className="flex flex-wrap items-center gap-2">
        <div className="flex flex-wrap gap-1 rounded-md border p-0.5">
          {[...USAGE_THRESHOLD_PRESETS, ...extra].map((percent) => (
            <button
              key={percent}
              type="button"
              aria-pressed={value.includes(percent)}
              onClick={() => toggle(percent)}
              className={cn(
                "h-7 rounded-[5px] px-2.5 text-xs transition-colors",
                value.includes(percent) ? "bg-primary text-primary-foreground" : "text-muted-foreground hover:bg-accent"
              )}
            >
              {percent}%
            </button>
          ))}
        </div>
        <div className="flex items-center gap-1">
          <div className="relative w-24">
            <Input
              id="usage-threshold"
              inputMode="numeric"
              value={draft}
              placeholder="Outro"
              onChange={(e) => setDraft(e.target.value.replace(/[^\d%]/g, ""))}
              onKeyDown={(e) => {
                if (e.key === "Enter") {
                  e.preventDefault()
                  addDraft()
                }
              }}
              className="h-8 pr-6 text-xs"
              aria-invalid={!!draftError || !!error}
            />
            <span className="pointer-events-none absolute top-1/2 right-2 -translate-y-1/2 text-[10px] text-muted-foreground">
              %
            </span>
          </div>
          <Button
            type="button"
            variant="outline"
            size="icon-sm"
            aria-label="Adicionar porcentagem"
            onClick={addDraft}
            disabled={!draft}
          >
            <Plus className="h-4 w-4" />
          </Button>
        </div>
      </div>
      {(draftError || error) && <p className="text-xs text-destructive">{draftError || error}</p>}
      <p className="text-xs text-muted-foreground">
        {value.length === 0
          ? "Nenhuma porcentagem escolhida: o aviso segue a regra anterior (a partir de 80%, a cada nova demanda)."
          : `O cliente recebe este e-mail uma vez por mês ao atingir ${value.map((v) => `${v}%`).join(", ")} das horas do contrato — no e-mail do cadastro do cliente, nos contratos com "notificar cliente".`}
      </p>
    </div>
  )
}
