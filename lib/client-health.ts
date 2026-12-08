/** Health score of a client (0–100) and the rule that calls a day a spike of errors. Pure. */

export type HealthInput = {
  errors7d: number
  /** Error groups still without triage. */
  newGroups: number
  soapCalls: number
  soapFailures: number
  backupFilters: number
  backupFailing: number
  /** This month's contract consumption, in percent. `null` without a contract. */
  contractPercent: number | null
  /** Open demands dated before today. */
  overdueDemands: number
  /** `null` = the Rubeus errors of this client were never read. */
  hoursSinceSync: number | null
}

export type HealthFactor = "errors" | "groups" | "soap" | "backups" | "contract" | "demands" | "sync"
export type HealthBand = "healthy" | "attention" | "critical" | "no_data"
export type HealthLine = { factor: HealthFactor; label: string; points: number }

const SYNC_STALE_HOURS = 48
/** The error penalty grows with the order of magnitude and stops growing here. */
const ERRORS_SATURATION = 200

const round1 = (n: number) => Math.round(n * 10) / 10
const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`

export function clientHealth(input: HealthInput): { score: number | null; band: HealthBand; lines: HealthLine[] } {
  if (input.hoursSinceSync === null) return { score: null, band: "no_data", lines: [] }
  const soapRate = input.soapCalls ? input.soapFailures / input.soapCalls : 0
  const backupRate = input.backupFilters ? input.backupFailing / input.backupFilters : 0
  const percent = input.contractPercent ?? 0
  const lines: HealthLine[] = (
    [
      [
        "errors",
        `${plural(input.errors7d, "erro", "erros")} na Rubeus em 7 dias`,
        25 * Math.min(1, Math.log(1 + input.errors7d) / Math.log(1 + ERRORS_SATURATION)),
      ],
      [
        "groups",
        `${plural(input.newGroups, "erro distinto", "erros distintos")} sem triagem`,
        Math.min(15, input.newGroups * 3),
      ],
      ["soap", `${Math.round(soapRate * 100)}% das chamadas SOAP falharam (30 dias)`, soapRate * 20],
      ["backups", `${input.backupFailing} de ${input.backupFilters} filtros com backup em erro`, backupRate * 15],
      ["contract", `Contrato do mês em ${Math.round(percent)}%`, percent > 100 ? 10 : percent > 80 ? 5 : 0],
      [
        "demands",
        `${plural(input.overdueDemands, "demanda aberta", "demandas abertas")} com data passada`,
        Math.min(10, input.overdueDemands * 2),
      ],
      ["sync", "Sem busca de erros concluída há mais de 48h", input.hoursSinceSync > SYNC_STALE_HOURS ? 5 : 0],
    ] as [HealthFactor, string, number][]
  )
    .map(([factor, label, points]) => ({ factor, label, points: round1(points) }))
    .filter((line) => line.points > 0)

  const score = Math.max(0, Math.round(100 - lines.reduce((sum, line) => sum + line.points, 0)))
  return { score, band: score >= 80 ? "healthy" : score >= 60 ? "attention" : "critical", lines }
}

export const SPIKE_HISTORY_DAYS = 14
export const SPIKE_MIN_HISTORY_DAYS = 7

/**
 * A spike: yesterday had at least `minErrors` and at least `factor` times the mean of the previous
 * days. `previous` holds one count per day already read (zeros included).
 */
export function errorSpike(
  yesterday: number,
  previous: number[],
  { minErrors, factor }: { minErrors: number; factor: number }
) {
  if (previous.length < SPIKE_MIN_HISTORY_DAYS) return null
  const average = previous.reduce((sum, n) => sum + n, 0) / previous.length
  return yesterday >= minErrors && yesterday >= factor * average ? { average: round1(average) } : null
}
