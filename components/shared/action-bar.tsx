import { cn } from "@/lib/utils"

type ActionBarProps = React.ComponentProps<"div"> & {
  /** Desktop alignment of the buttons inside the row. */
  align?: "start" | "end"
}

/**
 * Row of buttons/controls. Desktop (>= 768px): a wrapping flex row. Mobile: two per row, every
 * item 100% of its cell, and a lone last item spans the whole row.
 */
export function ActionBar({ className, align = "start", ...props }: ActionBarProps) {
  return (
    <div
      data-slot="action-bar"
      className={cn(
        "grid grid-cols-2 gap-2 md:flex md:flex-wrap md:items-center",
        align === "end" && "md:justify-end",
        "max-md:*:min-w-0 max-md:*:w-full max-md:[&>:last-child:nth-child(odd)]:col-span-2",
        className
      )}
      {...props}
    />
  )
}
