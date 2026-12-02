export const brl = (value: number) => value.toLocaleString("pt-BR", { style: "currency", currency: "BRL" })
export const brlCompact = (value: number) => value.toLocaleString("pt-BR", { style: "currency", currency: "BRL", maximumFractionDigits: 0 })
export const percent = (value: number | null) => (value == null ? "—" : `${value.toLocaleString("pt-BR", { maximumFractionDigits: 1 })}%`)
export const hoursLabel = (value: number) => `${value.toLocaleString("pt-BR", { maximumFractionDigits: 1 })}h`
export const ms = (value: number) => (value >= 1000 ? `${(value / 1000).toLocaleString("pt-BR", { maximumFractionDigits: 2 })}s` : `${Math.round(value)}ms`)

export const OK_COLOR = "var(--chart-good)"
export const FAIL_COLOR = "var(--chart-critical)"
export const WARN_COLOR = "var(--chart-warning)"
