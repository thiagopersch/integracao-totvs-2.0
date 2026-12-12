/**
 * Data hooks of the screens (TanStack Query): cached reads, infinite lists and mutations that
 * refresh what they change.
 */
import { useInfiniteQuery, useMutation, useQuery, useQueryClient, type QueryClient } from "@tanstack/react-query"

import { api, type Query } from "./client"
import type {
  Dashboard,
  Demand,
  DemandDetail,
  DemandFilters,
  DemandInput,
  DemandList,
  DemandOptions,
  DemandSaveResult,
  ExpenseInput,
  ExpenseList,
  ExpenseOptions,
  NotificationList,
  Paged,
  ProjectDetail,
  ProjectSummary,
  ProjectTask,
  SeriesScope,
  SessionUser,
} from "./types"

/** Selected period: a month, a whole year, or everything (null). */
export type PeriodValue = { year: number; month: number | null } | null

export function currentPeriod(now: Date = new Date()): PeriodValue {
  return { year: now.getFullYear(), month: now.getMonth() + 1 }
}

function periodQuery(period: PeriodValue): Query {
  return period ? { year: period.year, month: period.month ?? undefined } : {}
}

const PAGE_SIZE = 20

function nextPage(last: { meta: { page: number; totalPages: number } }) {
  return last.meta.page < last.meta.totalPages ? last.meta.page + 1 : undefined
}

export const keys = {
  me: ["me"] as const,
  dashboard: (period: PeriodValue) => ["dashboard", period] as const,
  demandOptions: (period: PeriodValue) => ["demands", "options", period] as const,
  demandList: (params: unknown) => ["demands", "list", params] as const,
  demand: (id: string) => ["demand", id] as const,
  projects: (params: unknown) => ["projects", params] as const,
  project: (id: string) => ["project", id] as const,
  projectTasks: (id: string) => ["project", id, "tasks"] as const,
  notifications: (unread: boolean) => ["notifications", "list", unread] as const,
  notificationBadge: ["notifications", "badge"] as const,
  expenses: (params: unknown) => ["expenses", "list", params] as const,
  expenseOptions: ["expenses", "options"] as const,
}

// ---------- Profile ----------

export function useMe() {
  return useQuery({
    queryKey: keys.me,
    queryFn: () => api<{ user: SessionUser; analystId: string | null }>("/me"),
  })
}

// ---------- Dashboard ----------

export function useDashboard(period: PeriodValue) {
  return useQuery({
    queryKey: keys.dashboard(period),
    queryFn: ({ signal }) => api<Dashboard>("/dashboard", { query: periodQuery(period), signal }),
    placeholderData: (previous) => previous,
  })
}

// ---------- Demands ----------

export function useDemandOptions(period: PeriodValue) {
  return useQuery({
    queryKey: keys.demandOptions(period),
    queryFn: ({ signal }) => api<DemandOptions>("/demands/options", { query: periodQuery(period), signal }),
    placeholderData: (previous) => previous,
    staleTime: 60_000,
  })
}

export type DemandListParams = { period: PeriodValue; search: string; filters: DemandFilters; sort: string }

export function useDemandList(params: DemandListParams) {
  return useInfiniteQuery({
    queryKey: keys.demandList(params),
    initialPageParam: 1,
    queryFn: ({ pageParam, signal }) =>
      api<DemandList>("/demands", {
        query: {
          ...periodQuery(params.period),
          ...params.filters,
          search: params.search.trim() || undefined,
          sort: params.sort,
          page: pageParam,
          pageSize: PAGE_SIZE,
        },
        signal,
      }),
    getNextPageParam: nextPage,
    placeholderData: (previous) => previous,
  })
}

export function useDemand(id: string) {
  return useQuery({
    queryKey: keys.demand(id),
    queryFn: ({ signal }) => api<DemandDetail>(`/demands/${encodeURIComponent(id)}`, { signal }),
    enabled: !!id,
  })
}

function invalidateDemands(client: QueryClient, id?: string) {
  void client.invalidateQueries({ queryKey: ["demands"] })
  void client.invalidateQueries({ queryKey: ["dashboard"] })
  void client.invalidateQueries({ queryKey: ["projects"] })
  void client.invalidateQueries({ queryKey: ["project"] })
  if (id) void client.invalidateQueries({ queryKey: keys.demand(id) })
  else void client.invalidateQueries({ queryKey: ["demand"] })
}

export function useSaveDemand(id?: string) {
  const client = useQueryClient()
  return useMutation({
    mutationFn: (input: DemandInput) =>
      id
        ? api<DemandSaveResult>(`/demands/${encodeURIComponent(id)}`, { method: "PATCH", body: input })
        : api<DemandSaveResult>("/demands", { method: "POST", body: input }),
    // A series edit may replace the demand (new ids), so every cached demand is refreshed.
    onSuccess: () => invalidateDemands(client),
  })
}

export function useDeleteDemand() {
  const client = useQueryClient()
  return useMutation({
    mutationFn: ({ id, scope }: { id: string; scope: SeriesScope }) =>
      api<{ deletedCount: number }>(`/demands/${encodeURIComponent(id)}`, {
        method: "DELETE",
        query: { scope: scope === "following" ? "following" : undefined },
      }),
    onSuccess: (_data, { id }) => {
      client.removeQueries({ queryKey: keys.demand(id) })
      invalidateDemands(client, id)
    },
  })
}

export function useDuplicateDemand() {
  const client = useQueryClient()
  return useMutation({
    mutationFn: (id: string) =>
      api<{ demand: Demand | null }>(`/demands/${encodeURIComponent(id)}/duplicate`, { method: "POST" }),
    onSuccess: () => invalidateDemands(client),
  })
}

// ---------- Projects ----------

export type ProjectListParams = { search: string; status?: string; health?: string; mine: boolean }

export function useProjects(params: ProjectListParams) {
  return useInfiniteQuery({
    queryKey: keys.projects(params),
    initialPageParam: 1,
    queryFn: ({ pageParam, signal }) =>
      api<Paged<ProjectSummary>>("/projects", {
        query: {
          search: params.search.trim() || undefined,
          status: params.status,
          health: params.health,
          mine: params.mine ? "true" : undefined,
          page: pageParam,
          pageSize: PAGE_SIZE,
        },
        signal,
      }),
    getNextPageParam: nextPage,
    placeholderData: (previous) => previous,
  })
}

export function useProject(id: string) {
  return useQuery({
    queryKey: keys.project(id),
    queryFn: ({ signal }) => api<{ project: ProjectDetail }>(`/projects/${encodeURIComponent(id)}`, { signal }),
    enabled: !!id,
  })
}

export function useProjectTasks(projectId: string) {
  return useQuery({
    queryKey: keys.projectTasks(projectId),
    queryFn: ({ signal }) =>
      api<{ data: ProjectTask[] }>(`/projects/${encodeURIComponent(projectId)}/tasks`, { signal }),
    enabled: !!projectId,
    staleTime: 60_000,
  })
}

// ---------- Notifications ----------

export function useNotifications(unreadOnly: boolean) {
  return useInfiniteQuery({
    queryKey: keys.notifications(unreadOnly),
    initialPageParam: 1,
    queryFn: ({ pageParam, signal }) =>
      api<NotificationList>("/notifications", {
        query: { unread: unreadOnly ? "true" : undefined, page: pageParam, pageSize: PAGE_SIZE },
        signal,
      }),
    getNextPageParam: nextPage,
  })
}

/** Unread count of the tab badge, refreshed every minute while the app is open. */
export function useUnreadCount(enabled: boolean) {
  return useQuery({
    queryKey: keys.notificationBadge,
    queryFn: ({ signal }) =>
      api<NotificationList>("/notifications", { query: { unread: "true", page: 1, pageSize: 1 }, signal }),
    select: (data) => data.unreadCount,
    refetchInterval: 60_000,
    enabled,
  })
}

export function useMarkNotificationRead() {
  const client = useQueryClient()
  return useMutation({
    mutationFn: (id: string) => api<{ ok: true }>(`/notifications/${encodeURIComponent(id)}/read`, { method: "POST" }),
    onSuccess: () => void client.invalidateQueries({ queryKey: ["notifications"] }),
  })
}

export function useMarkAllNotificationsRead() {
  const client = useQueryClient()
  return useMutation({
    mutationFn: () => api<{ ok: true }>("/notifications/read-all", { method: "POST" }),
    onSuccess: () => void client.invalidateQueries({ queryKey: ["notifications"] }),
  })
}

// ---------- Expenses ----------

export type ExpenseListParams = { period: string | null; search: string }

export function useExpenses(params: ExpenseListParams) {
  return useInfiniteQuery({
    queryKey: keys.expenses(params),
    initialPageParam: 1,
    queryFn: ({ pageParam, signal }) =>
      api<ExpenseList>("/expenses", {
        query: {
          period: params.period ?? undefined,
          search: params.search.trim() || undefined,
          page: pageParam,
          pageSize: PAGE_SIZE,
        },
        signal,
      }),
    getNextPageParam: nextPage,
    placeholderData: (previous) => previous,
  })
}

export function useExpenseOptions() {
  return useQuery({
    queryKey: keys.expenseOptions,
    queryFn: ({ signal }) => api<ExpenseOptions>("/expenses/options", { signal }),
    staleTime: 60_000,
  })
}

export function useSaveExpense(id?: string) {
  const client = useQueryClient()
  return useMutation({
    mutationFn: (input: ExpenseInput): Promise<unknown> =>
      id
        ? api<{ ok: true }>(`/expenses/${encodeURIComponent(id)}`, { method: "PATCH", body: input })
        : api<{ id: string }>("/expenses", { method: "POST", body: input }),
    onSuccess: () => {
      void client.invalidateQueries({ queryKey: ["expenses"] })
      void client.invalidateQueries({ queryKey: ["dashboard"] })
    },
  })
}

export function useDeleteExpense() {
  const client = useQueryClient()
  return useMutation({
    mutationFn: (id: string) => api<{ ok: true }>(`/expenses/${encodeURIComponent(id)}`, { method: "DELETE" }),
    onSuccess: () => {
      void client.invalidateQueries({ queryKey: ["expenses"] })
      void client.invalidateQueries({ queryKey: ["dashboard"] })
    },
  })
}
