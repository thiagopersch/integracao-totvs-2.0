"use client"

import { useCallback } from "react"
import { Video } from "lucide-react"
import { cn } from "@/lib/utils"
import { formatDay, minutesOfDay, toDay } from "@/lib/agenda/dates"
import type { AgendaEvent } from "@/lib/agenda/events"
import { compareEvents, occursOn, placeDay } from "@/lib/agenda/layout"
import { eventTitle, timeRange } from "./event-labels"

const HOUR_PX = 48
const FIRST_VISIBLE_HOUR = 7
const HOURS = Array.from({ length: 24 }, (_, hour) => hour)

export type GridProps = {
  days: string[]
  events: AgendaEvent[]
  colorOf: (calendarId: string) => string
  onOpen: (event: AgendaEvent) => void
  /** `minutes` is absent for an all-day slot. Undefined when the user can't create. */
  onCreate?: (day: string, minutes?: number) => void
}

/** Calendar color as a tint and a bar, so the text keeps the theme's contrast. Unanswered: dashed. */
export const eventStyle = (color: string, event: AgendaEvent): React.CSSProperties => {
  const pending = event.myResponse === "needsAction"
  return {
    backgroundColor: pending ? "var(--card)" : `color-mix(in srgb, ${color} 22%, var(--card))`,
    borderColor: color,
    borderStyle: pending ? "dashed dashed dashed solid" : "solid",
    borderWidth: pending ? "1px 1px 1px 3px" : "0 0 0 3px",
  }
}

export const eventClass = (event: AgendaEvent) =>
  cn(
    "cursor-pointer overflow-hidden rounded-md text-left text-xs leading-tight text-foreground outline-none hover:brightness-95 focus-visible:ring-2 focus-visible:ring-ring",
    event.myResponse === "declined" && "line-through opacity-60"
  )

export function AgendaTimeGrid({ days, events, colorOf, onOpen, onCreate }: GridProps) {
  const scrollToMorning = useCallback((node: HTMLDivElement | null) => {
    if (node) node.scrollTop = FIRST_VISIBLE_HOUR * HOUR_PX
  }, [])
  const today = toDay(new Date())
  const columns = {
    gridTemplateColumns: `3.5rem repeat(${days.length}, minmax(${days.length > 3 ? "7rem" : "0"}, 1fr))`,
  }
  const allDay = events.filter((event) => event.allDay)

  return (
    <div className="overflow-x-auto rounded-xl border bg-card">
      <div className="min-w-fit">
        <div ref={scrollToMorning} className="max-h-[65vh] overflow-y-auto">
          <div className="sticky top-0 z-20 border-b bg-card">
            <div className="grid" style={columns}>
              <div />
              {days.map((day) => (
                <div key={day} className={cn("border-l px-2 py-1 text-center", day === today && "text-primary")}>
                  <div className="text-xs uppercase text-muted-foreground">{formatDay(day, { weekday: "short" })}</div>
                  <div className={cn("text-lg font-semibold", day === today && "font-bold")}>
                    {formatDay(day, { day: "2-digit" })}
                  </div>
                </div>
              ))}
            </div>
            <div className="grid border-t" style={columns}>
              <div className="px-1 py-1 text-right text-[10px] text-muted-foreground">dia todo</div>
              {days.map((day) => (
                <div
                  key={day}
                  onClick={onCreate && (() => onCreate(day))}
                  className="flex max-h-24 min-h-7 min-w-0 flex-col gap-0.5 overflow-y-auto border-l p-0.5"
                >
                  {allDay
                    .filter((event) => occursOn(event, day))
                    .sort(compareEvents)
                    .map((event) => (
                      <button
                        key={`${event.calendarId}:${event.id}`}
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation()
                          onOpen(event)
                        }}
                        className={cn(eventClass(event), "shrink-0 truncate px-1 py-0.5")}
                        style={eventStyle(colorOf(event.calendarId), event)}
                      >
                        {eventTitle(event)}
                      </button>
                    ))}
                </div>
              ))}
            </div>
          </div>

          <div className="grid" style={columns}>
            <div>
              {HOURS.map((hour) => (
                <div
                  key={hour}
                  className="relative text-right text-[10px] text-muted-foreground"
                  style={{ height: HOUR_PX }}
                >
                  {hour > 0 && <span className="absolute -top-1.5 right-1">{String(hour).padStart(2, "0")}:00</span>}
                </div>
              ))}
            </div>
            {days.map((day) => (
              <div
                key={day}
                data-day={day}
                onClick={
                  onCreate &&
                  ((e) => {
                    const y = e.clientY - e.currentTarget.getBoundingClientRect().top
                    onCreate(day, Math.min(1410, Math.floor((y / HOUR_PX) * 2) * 30))
                  })
                }
                className="relative border-l"
                style={{
                  height: HOUR_PX * 24,
                  backgroundImage: `repeating-linear-gradient(to bottom, var(--border) 0 1px, transparent 1px ${HOUR_PX}px)`,
                }}
              >
                {day === today && (
                  <div
                    aria-hidden
                    className="pointer-events-none absolute inset-x-0 z-10 border-t-2 border-destructive"
                    style={{ top: (minutesOfDay(new Date()) / 60) * HOUR_PX }}
                  />
                )}
                {placeDay(events, day).map(({ event, top, bottom, column, columns: total }) => (
                  <button
                    key={`${event.calendarId}:${event.id}`}
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation()
                      onOpen(event)
                    }}
                    title={`${eventTitle(event)} · ${timeRange(event)}`}
                    className={cn(eventClass(event), "absolute flex flex-col justify-start px-1 py-0.5")}
                    style={{
                      ...eventStyle(colorOf(event.calendarId), event),
                      top: (top / 60) * HOUR_PX,
                      height: Math.max(((bottom - top) / 60) * HOUR_PX - 1, 16),
                      left: `${(column / total) * 100}%`,
                      width: `calc(${100 / total}% - 2px)`,
                    }}
                  >
                    <span className="flex items-center gap-1 font-medium">
                      {event.meetLink && <Video className="size-3 shrink-0" aria-hidden />}
                      <span className="truncate">{eventTitle(event)}</span>
                    </span>
                    {bottom - top >= 45 && <span className="truncate text-muted-foreground">{timeRange(event)}</span>}
                  </button>
                ))}
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  )
}
