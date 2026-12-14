/** JSON shapes of /api/mobile/v1 (lib/mobile-*.ts and app/api/mobile/v1 on the web project). */
import type { BranchLink } from "@/lib/cascade"

export type Named = { id: string; name: string; color: string }
export type NamedActive = Named & { active: boolean }

export type SessionUser = {
  id: string
  name: string
  email: string
  image: string | null
  role: string
  changePassword: boolean
  themeColor: string | null
  permissions: string[]
}

/** The web sidebar cut to the user's permissions (GET /me → nav). */
export type NavItem = { href: string; label: string; icon: string; subgroup: string | null }
export type NavGroup = { label: string; icon: string; items: NavItem[] }

export type AuthResponse = { token: string; expiresAt: string; user: SessionUser }

export type Meta = { page: number; pageSize: number; total: number; totalPages: number }
export type Paged<T> = { data: T[]; meta: Meta }

export type PeriodOptions = { years: number[]; monthsByYear: Record<string, number[]> }
export type Period = { year: number; month?: number } | null

export type Demand = {
  id: string
  name: string
  description: string
  notes: string | null
  date: string
  endDate: string | null
  startTime: string | null
  endTime: string | null
  durationMinutes: number
  priority: string
  status: string
  client: Named
  branch: Named | null
  analysts: Named[]
  requesters: Named[]
  departments: Named[]
  demandTypes: Named[]
  tags: Named[]
  project: { id: string; code: string; name: string; color: string } | null
  projectTask: { id: string; number: number; title: string } | null
  recurrence: { id: string; frequency: string; weekdays: number[]; startDate: string; endDate: string } | null
  createdAt: string
  updatedAt: string
}

export type ClientHours = { clientId: string; clientName: string; clientColor: string; hours: number }

export type DemandList = Paged<Demand> & { totalsByClient: ClientHours[]; totalHours: number }

export type DemandDetail = { demand: Demand; can: { update: boolean; delete: boolean; duplicate: boolean } }

export type FormProject = { id: string; code: string; name: string; color: string; clientId: string }

export type DemandOptions = {
  periodOptions: PeriodOptions
  filters: {
    clients: NamedActive[]
    analysts: Named[]
    projects: { id: string; code: string; name: string; color: string }[]
    demandTypes: Named[]
    tags: Named[]
    statuses: string[]
    priorities: string[]
    requesters: Named[]
    departments: (Named & { clientIds: string[] })[]
    branches: (Named & { clientId: string })[]
    maxDurationMinutes: number
  }
  form: {
    analysts: (NamedActive & { userId?: string | null })[]
    clients: NamedActive[]
    branches: (NamedActive & { clientId: string })[]
    requesters: (NamedActive & { clientIds: string[]; branches: BranchLink[] })[]
    departments: (Named & { clientIds: string[]; requesterIds: string[]; branches: BranchLink[] })[]
    demandTypes: NamedActive[]
    tags: NamedActive[]
    projects: FormProject[]
    myAnalystId: string | null
  } | null
  can: { create: boolean; update: boolean; delete: boolean; export: boolean; import: boolean }
}

export type DemandFilters = {
  clientId?: string
  branchId?: string
  projectId?: string
  analystId?: string
  demandTypeId?: string
  tagId?: string
  priority?: string
  status?: string
  requesterId?: string
  departmentId?: string
  dateFrom?: string
  dateTo?: string
  minDuration?: string
}

/** getDemandDeleteImpact: what the demands are linked to, listed before deleting. */
export type DemandDeleteImpact = {
  demandCount: number
  clients: Named[]
  projects: Named[]
  projectTasks: Named[]
  analysts: Named[]
  requesters: Named[]
  departments: Named[]
  demandTypes: Named[]
  tags: Named[]
  commentCount: number
  attachmentCount: number
}

export type SeriesScope = "this" | "following"

export type DemandInput = {
  name: string
  description: string
  notes: string
  date: string
  startTime: string
  endDate?: string
  endTime: string
  priority: string
  status: string
  clientId: string
  /** "" = the client has no filial (or an old demand keeps none). */
  branchId: string
  analystIds: string[]
  requesterIds: string[]
  departmentIds: string[]
  demandTypeIds: string[]
  tagIds: string[]
  projectId: string
  projectTaskId: string
  recurrence?: { frequency: string; weekdays: number[]; endDate: string }
  confirmExceed?: boolean
  seriesScope?: SeriesScope
}

export type DemandSaveResult = { demand: Demand | null; created: number; split: boolean; replaced?: number }

export type ChartItem = { name: string; value: number; color?: string }

export type ContractUsage = {
  clientId: string
  clientName: string
  clientColor: string
  usedHours: number
  contractedHours: number
  baseHours: number
  extraHours: number
  percent: number
  level: string
}

export type Dashboard = {
  period: Period
  periodOptions: PeriodOptions
  summary: { demandCount: number; totalHours: number; clientCount: number; totalClients: number }
  hoursByClient: ClientHours[]
  demandsByStatus: ChartItem[]
  demandsByPriority: ChartItem[]
  demandsByType: ChartItem[]
  demandsByClient: ChartItem[]
  demandsByAnalyst: ChartItem[]
  clientHoursRanking: { name: string; contratadas: number; gastas: number; color: string }[]
  contractsUsage: ContractUsage[]
  contractsUsageMonthLabel: string
  analystsUsage: {
    analystId: string
    analystName: string
    analystColor: string
    hoursNormal: number
    hoursExcess: number
  }[]
}

export type ProjectSummary = {
  id: string
  code: string
  name: string
  color: string
  status: string
  health: string | null
  priority: string
  progress: number
  isOverdue: boolean
  plannedStartDate: string | null
  plannedEndDate: string | null
  budgetHours: number | null
  loggedHours: number
  taskCount: number
  openCount: number
  doneCount: number
  client: Named | null
  manager: { id: string; name: string } | null
}

export type ProjectDetail = ProjectSummary & {
  description: string | null
  objective: string | null
  healthReasons: string[]
  actualStartDate: string | null
  actualEndDate: string | null
  overdueCount: number
  blockedCount: number
  members: { userId: string; name: string; role: string }[]
  phases: {
    id: string
    name: string
    color: string
    startDate: string | null
    endDate: string | null
    description: string | null
  }[]
}

export type ProjectTask = { id: string; number: number; title: string }

export type AppNotification = {
  id: string
  type: string
  title: string
  body: string | null
  data: Record<string, unknown> | null
  readAt: string | null
  createdAt: string
  /** Absent on servers older than this app version. */
  labels?: { category: string; entity: string | null; action: string | null; errorKind: string | null }
}

export type NotificationList = Paged<AppNotification> & { unreadCount: number }

export type Expense = {
  id: string
  category: string
  description: string
  amount: number
  period: string
  clientId: string | null
  projectId: string | null
  client: Named | null
  project: { id: string; name: string } | null
  createdAt: string
}

export type ExpenseList = Paged<Expense> & { can: { create: boolean; update: boolean; delete: boolean } }
export type ExpenseOptions = { categories: string[]; clients: NamedActive[] }
export type ExpenseInput = {
  category: string
  description: string
  amount: number
  period: string
  clientId: string | null
  projectId: string | null
}
