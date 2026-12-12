/** Same labels/colors as the web (services/dashboard.service.ts, lib/projects.ts). */

export const DEMAND_STATUSES = ["PENDING", "IN_PROGRESS", "COMPLETED", "CANCELLED"] as const
export type DemandStatus = (typeof DEMAND_STATUSES)[number]

export const PRIORITIES = ["LOW", "MEDIUM", "HIGH", "URGENT"] as const
export type Priority = (typeof PRIORITIES)[number]

export const DEMAND_STATUS_LABELS: Record<DemandStatus, string> = {
  PENDING: "Pendente",
  IN_PROGRESS: "Em andamento",
  COMPLETED: "Concluída",
  CANCELLED: "Cancelada",
}

export const DEMAND_STATUS_COLORS: Record<DemandStatus, string> = {
  PENDING: "#f97316",
  IN_PROGRESS: "#3b82f6",
  COMPLETED: "#22c55e",
  CANCELLED: "#ef4444",
}

export const PRIORITY_LABELS: Record<Priority, string> = {
  LOW: "Baixa",
  MEDIUM: "Média",
  HIGH: "Alta",
  URGENT: "Urgente",
}

export const PRIORITY_COLORS: Record<Priority, string> = {
  LOW: "#22c55e",
  MEDIUM: "#3b82f6",
  HIGH: "#f97316",
  URGENT: "#ef4444",
}

export const PROJECT_STATUSES = ["PLANNING", "IN_PROGRESS", "ON_HOLD", "COMPLETED", "CANCELLED"] as const
export type ProjectStatus = (typeof PROJECT_STATUSES)[number]

export const PROJECT_STATUS_LABELS: Record<ProjectStatus, string> = {
  PLANNING: "Planejamento",
  IN_PROGRESS: "Em andamento",
  ON_HOLD: "Pausado",
  COMPLETED: "Concluído",
  CANCELLED: "Cancelado",
}

export const PROJECT_STATUS_COLORS: Record<ProjectStatus, string> = {
  PLANNING: "#8b5cf6",
  IN_PROGRESS: "#3b82f6",
  ON_HOLD: "#f59e0b",
  COMPLETED: "#22c55e",
  CANCELLED: "#6b7280",
}

export const PROJECT_HEALTHS = ["GREEN", "YELLOW", "RED"] as const
export type ProjectHealth = (typeof PROJECT_HEALTHS)[number]

export const PROJECT_HEALTH_LABELS: Record<ProjectHealth, string> = {
  GREEN: "No prazo",
  YELLOW: "Atenção",
  RED: "Crítico",
}

export const PROJECT_HEALTH_COLORS: Record<ProjectHealth, string> = {
  GREEN: "#22c55e",
  YELLOW: "#f59e0b",
  RED: "#ef4444",
}

/** Contract consumption color: green < 80%, amber < 90%, orange < 100%, red at/over the limit. */
export function usageColor(percent: number): string {
  if (percent >= 100) return "#ef4444"
  if (percent >= 90) return "#f97316"
  if (percent >= 80) return "#f59e0b"
  return "#22c55e"
}

export const ROLE_LABELS: Record<string, string> = {
  ADMIN: "Administrador",
  MANAGER: "Gerente",
  USER: "Usuário",
}

const lookup = <K extends string>(map: Record<K, string>, key: string, fallback: string) =>
  (map as Record<string, string>)[key] ?? fallback

export const statusLabel = (s: string) => lookup(DEMAND_STATUS_LABELS, s, s)
export const statusColor = (s: string) => lookup(DEMAND_STATUS_COLORS, s, "#6b7280")
export const priorityLabel = (p: string) => lookup(PRIORITY_LABELS, p, p)
export const priorityColor = (p: string) => lookup(PRIORITY_COLORS, p, "#6b7280")
export const projectStatusLabel = (s: string) => lookup(PROJECT_STATUS_LABELS, s, s)
export const projectStatusColor = (s: string) => lookup(PROJECT_STATUS_COLORS, s, "#6b7280")
export const healthLabel = (h: string) => lookup(PROJECT_HEALTH_LABELS, h, h)
export const healthColor = (h: string) => lookup(PROJECT_HEALTH_COLORS, h, "#6b7280")
