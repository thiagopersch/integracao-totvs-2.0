"use client"

import * as React from "react"
import MuiTabs from "@mui/material/Tabs"
import MuiTab from "@mui/material/Tab"

import { cn } from "@/lib/utils"

type TabValue = string | number | null
type TabsCtx = {
  value: TabValue
  setValue: (value: TabValue) => void
  orientation: "horizontal" | "vertical"
  /** Tab values in trigger order (filled by TabsList) — decides which side a panel slides in from. */
  setOrder: (order: TabValue[]) => void
  /** -1 when the new tab sits before the previous one, 1 after. */
  direction: 1 | -1
}
const TabsContext = React.createContext<TabsCtx | null>(null)
function useTabs() {
  const ctx = React.useContext(TabsContext)
  if (!ctx) throw new Error("Tabs parts must be used inside <Tabs>")
  return ctx
}

function Tabs({
  className,
  orientation = "horizontal",
  value,
  defaultValue,
  onValueChange,
  children,
  ...props
}: Omit<React.ComponentProps<"div">, "defaultValue" | "onChange"> & {
  orientation?: "horizontal" | "vertical"
  value?: TabValue
  defaultValue?: TabValue
  onValueChange?: (value: never) => void
}) {
  const [inner, setInner] = React.useState<TabValue>(defaultValue ?? null)
  const current = value !== undefined ? value : inner
  const [order, setOrder] = React.useState<TabValue[]>([])
  const [direction, setDirection] = React.useState<1 | -1>(1)
  const [previous, setPrevious] = React.useState<TabValue>(current)
  // Adjusting state while rendering (not in an effect): which side the newly picked tab is on.
  if (previous !== current) {
    const from = order.indexOf(previous)
    const to = order.indexOf(current)
    setPrevious(current)
    setDirection(from >= 0 && to >= 0 && to < from ? -1 : 1)
  }
  const ctx = React.useMemo<TabsCtx>(
    () => ({
      value: current,
      setValue: (next) => {
        if (value === undefined) setInner(next)
        ;(onValueChange as ((v: TabValue) => void) | undefined)?.(next)
      },
      orientation,
      setOrder,
      direction,
    }),
    [current, value, onValueChange, orientation, direction]
  )
  return (
    <TabsContext.Provider value={ctx}>
      <div
        data-slot="tabs"
        data-orientation={orientation}
        className={cn("group/tabs flex gap-2", orientation === "horizontal" ? "flex-col" : "flex-row", className)}
        {...props}
      >
        {children}
      </div>
    </TabsContext.Provider>
  )
}

type TabsListProps = {
  className?: string
  children?: React.ReactNode
  variant?: "default" | "line"
  /** Scrolls sideways with ‹ › buttons when the tabs outgrow the width. */
  scrollable?: boolean
}

function TabsList({ className, children, variant = "default", scrollable = true }: TabsListProps) {
  const ctx = useTabs()
  // MUI Tabs warns when `value` matches no Tab; `false` means "no selection".
  const values = React.Children.toArray(children)
    .filter(React.isValidElement)
    .map((child) => (child.props as { value?: TabValue }).value)
  const { setOrder } = ctx
  const orderKey = JSON.stringify(values)
  React.useEffect(() => {
    setOrder(JSON.parse(orderKey) as TabValue[])
  }, [orderKey, setOrder])
  const selected = values.includes(ctx.value) ? ctx.value : false
  return (
    <MuiTabs
      data-slot="tabs-list"
      data-variant={variant}
      value={selected}
      onChange={(_event, next) => ctx.setValue(next)}
      orientation={ctx.orientation}
      variant={scrollable ? "scrollable" : "standard"}
      scrollButtons="auto"
      allowScrollButtonsMobile
      indicatorColor="primary"
      textColor="primary"
      className={cn("max-w-full", className)}
      sx={{
        ...(ctx.orientation === "vertical" && { borderBottom: 0, borderRight: 1, borderColor: "divider", "& .MuiTabs-indicator": { width: 3, borderRadius: "3px 0 0 3px" } }),
        "& .MuiTabs-scrollButtons.Mui-disabled": { opacity: 0.3 },
      }}
    >
      {children}
    </MuiTabs>
  )
}

/** Kept for the old API: every TabsList now scrolls with ‹ › buttons when it overflows. */
function ScrollableTabsList(props: TabsListProps) {
  return <TabsList {...props} scrollable />
}

function TabsTrigger({
  className,
  value,
  children,
  disabled,
  ...props
}: Omit<React.ComponentProps<typeof MuiTab>, "value" | "label" | "children"> & { value: TabValue; children?: React.ReactNode }) {
  return (
    <MuiTab
      data-slot="tabs-trigger"
      value={value}
      disabled={disabled}
      label={<span className="inline-flex items-center gap-1.5 [&_svg:not([class*='size-'])]:size-4">{children}</span>}
      iconPosition="start"
      className={cn("px-4 text-sm normal-case", className)}
      {...props}
    />
  )
}

function TabsContent({
  className,
  value,
  keepMounted = false,
  children,
  ...props
}: React.ComponentProps<"div"> & { value: TabValue; keepMounted?: boolean }) {
  const ctx = useTabs()
  const active = ctx.value === value
  if (!active && !keepMounted) return null
  return (
    <div
      role="tabpanel"
      data-slot="tabs-content"
      hidden={!active}
      // The slide restarts whenever the panel becomes visible again (display none → block restarts a CSS animation).
      style={
        active && ctx.orientation === "horizontal"
          ? ({ "--tab-from": `${ctx.direction * 40}px` } as React.CSSProperties)
          : undefined
      }
      className={cn(
        "flex-1 text-sm outline-none",
        active && "animate-[tab-panel-in_300ms_ease-out] motion-reduce:animate-none",
        className
      )}
      {...props}
    >
      {children}
    </div>
  )
}

const tabsListVariants = () => ""

export { ScrollableTabsList, Tabs, TabsContent, TabsList, TabsTrigger, tabsListVariants }
