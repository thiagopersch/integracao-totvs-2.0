"use client"

import { cn } from "@/lib/utils"
import { formatDay, toDay, toTime } from "@/lib/agenda/dates"
import { clickRange, compareEvents, isPast, occursOn, rangeTouches } from "@/lib/agenda/layout"
import { draftStyle, eventClass, eventStyle, shadowOf, type GridProps } from "./agenda-time-grid"
import { eventTitle } from "./event-labels"
import { useDragSelect } from "./use-drag-select"

const MAX_PER_CELL = 3

export function AgendaMonthGrid({
  days,
  month,
  events,
  colorOf,
  dimPast,
  onOpen,
  onCreate,
  draft,
  draftColor,
  onMove,
  pendingMove,
  onShowDay,
}: GridProps & { month: string; onShowDay: (day: string) => void }) {
  const today = toDay(new Date())
  const drag = useDragSelect(onCreate, onMove)
  const shadow = shadowOf(
    drag.moving ?? (drag.selection ? null : pendingMove),
    drag.selection ?? draft,
    draftColor,
    colorOf
  )
  const now = new Date()
  return (
    <div data-drag-root className="overflow-hidden rounded-xl border bg-card select-none [-webkit-touch-callout:none]">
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
              data-slot="day"
              data-day={day}
              onPointerDown={drag.onPointerDown}
              onClick={onCreate && (() => !drag.consumeClick() && onCreate(clickRange(day, 9 * 60)))}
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
              {shadow && rangeTouches(shadow.range, day) && (
                <div
                  data-draft
                  className="truncate rounded-md border-l-[3px] px-1 py-0.5 text-xs font-medium max-md:h-2 max-md:p-0"
                  style={draftStyle(shadow.color)}
                >
                  <span className="max-md:hidden">{shadow.title}</span>
                </div>
              )}
              {/* Phones only have room for dots: tapping the cell's number opens the day. */}
              <div className="flex flex-wrap justify-center gap-0.5 md:hidden" aria-hidden>
                {items.slice(0, 4).map((event) => (
                  <span
                    key={`${event.calendarId}:${event.id}`}
                    className="size-1.5 rounded-full"
                    style={{ background: colorOf(event) }}
                  />
                ))}
              </div>
              <div className="hidden min-w-0 flex-col gap-0.5 md:flex">
                {items.slice(0, MAX_PER_CELL).map((event) => (
                  <button
                    key={`${event.calendarId}:${event.id}`}
                    type="button"
                    onPointerDown={drag.moveHandler(event)}
                    onClick={(e) => {
                      e.stopPropagation()
                      if (!drag.consumeClick()) onOpen(event)
                    }}
                    className={cn(eventClass(event), "truncate px-1 py-0.5")}
                    style={eventStyle(colorOf(event), event, dimPast && isPast(event, now))}
                  >
                    {!event.allDay && <span className="mr-1 opacity-85">{toTime(event.start)}</span>}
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
