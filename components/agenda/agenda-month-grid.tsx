"use client"

import { cn } from "@/lib/utils"
import { formatDay, toDay, toTime } from "@/lib/agenda/dates"
import { compareEvents, occursOn } from "@/lib/agenda/layout"
import { eventClass, eventStyle, type GridProps } from "./agenda-time-grid"
import { eventTitle } from "./event-labels"

const MAX_PER_CELL = 3

export function AgendaMonthGrid({
  days,
  month,
  events,
  colorOf,
  onOpen,
  onCreate,
  onShowDay,
}: GridProps & { month: string; onShowDay: (day: string) => void }) {
  const today = toDay(new Date())
  return (
    <div className="overflow-hidden rounded-xl border bg-card">
      <div className="grid grid-cols-7 border-b">
        {days.slice(0, 7).map((day) => (
          <div key={day} className="py-1 text-center text-xs uppercase text-muted-foreground">
            {formatDay(day, { weekday: "short" })}
          </div>
        ))}
      </div>
      <div className="grid grid-cols-7">
        {days.map((day) => {
          const items = events.filter((event) => occursOn(event, day)).sort(compareEvents)
          return (
            <div
              key={day}
              data-day={day}
              onClick={onCreate && (() => onCreate(day))}
              className={cn(
                "flex min-h-16 min-w-0 flex-col gap-0.5 border-b border-l p-1 md:min-h-28",
                !day.startsWith(month) && "bg-muted/40"
              )}
            >
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation()
                  onShowDay(day)
                }}
                aria-label={`Ver o dia ${formatDay(day, { day: "numeric", month: "long" })}`}
                className={cn(
                  "size-6 cursor-pointer self-end rounded-full text-xs outline-none hover:bg-muted focus-visible:ring-2 focus-visible:ring-ring",
                  day === today && "bg-primary font-bold text-primary-foreground hover:bg-primary"
                )}
              >
                {formatDay(day, { day: "numeric" })}
              </button>
              {/* Phones only have room for dots: tapping the cell's number opens the day. */}
              <div className="flex flex-wrap justify-center gap-0.5 md:hidden" aria-hidden>
                {items.slice(0, 4).map((event) => (
                  <span
                    key={`${event.calendarId}:${event.id}`}
                    className="size-1.5 rounded-full"
                    style={{ background: colorOf(event.calendarId) }}
                  />
                ))}
              </div>
              <div className="hidden min-w-0 flex-col gap-0.5 md:flex">
                {items.slice(0, MAX_PER_CELL).map((event) => (
                  <button
                    key={`${event.calendarId}:${event.id}`}
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation()
                      onOpen(event)
                    }}
                    className={cn(eventClass(event), "truncate px-1 py-0.5")}
                    style={eventStyle(colorOf(event.calendarId), event)}
                  >
                    {!event.allDay && <span className="mr-1 text-muted-foreground">{toTime(event.start)}</span>}
                    {eventTitle(event)}
                  </button>
                ))}
                {items.length > MAX_PER_CELL && (
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation()
                      onShowDay(day)
                    }}
                    className="cursor-pointer self-start px-1 text-xs text-primary hover:underline"
                  >
                    +{items.length - MAX_PER_CELL} mais
                  </button>
                )}
              </div>
            </div>
          )
        })}
      </div>
    </div>
  )
}
