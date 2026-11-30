import { Skeleton } from "@/components/ui/skeleton"

/** Rubeus tools are forms, not tables — show a form-shaped placeholder while the route loads. */
export default function RubeusLoading() {
  return (
    <div className="space-y-4 p-4 md:p-6">
      <div className="space-y-2">
        <Skeleton className="h-8 w-64" />
        <Skeleton className="h-4 w-96 max-w-full" />
      </div>
      <div className="space-y-4 rounded-xl border p-4 md:p-6">
        <Skeleton className="h-5 w-32" />
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
          <Skeleton className="h-14" />
          <Skeleton className="h-14" />
          <Skeleton className="h-14" />
          <Skeleton className="h-14" />
        </div>
        <Skeleton className="h-10 w-40" />
      </div>
    </div>
  )
}
