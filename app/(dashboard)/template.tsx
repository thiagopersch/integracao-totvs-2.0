/**
 * Re-mounted on every navigation inside the dashboard: the new page fades in over the skeleton
 * instead of popping in. Only opacity (no transform), so fixed-position children keep working.
 */
export default function DashboardTemplate({ children }: { children: React.ReactNode }) {
  return <div className="animate-[page-in_160ms_ease-out] motion-reduce:animate-none">{children}</div>
}
