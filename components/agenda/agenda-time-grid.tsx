"use client"

import { useCallback } from "react"
import { Video } from "lucide-react"
import { cn } from "@/lib/utils"
import { textOn } from "@/lib/agenda/colors"
import { formatDay, minutesOfDay, toDay } from "@/lib/agenda/dates"
import type { AgendaEvent } from "@/lib/agenda/events"
import {
  clickRange,
  compareEvents,
  dragRange,
  draftSegment,
  isPast,
  occursOn,
  placeDay,
  rangeTouches,
  type DragRange,
} from "@/lib/agenda/layout"
import { eventTitle, timeRange } from "./event-labels"
import { useDragSelect, type Moving } from "./use-drag-select"

const HOUR_PX = 48
const FIRST_VISIBLE_HOUR = 7
const HOURS = Array.from({ length: 24 }, (_, hour) => hour)

export type GridProps = {
  days: string[]
  events: AgendaEvent[]
  colorOf: (event: AgendaEvent) => string
  dimPast: boolean
  onOpen: (event: AgendaEvent) => void
  /** Undefined when the user can't create. */
  onCreate?: (range: DragRange) => void
  /** Period of the event being created, kept on screen behind its form. */
  draft?: DragRange | null
  draftColor: string
  /** Undefined when the user can't update. */
  onMove?: (event: AgendaEvent, range: DragRange) => void
  /** Move waiting to be saved, kept on screen meanwhile. */
  pendingMove?: Moving | null
}

/** The shadow of the event about to be created. */
export const draftStyle = (color: string): React.CSSProperties => ({
  backgroundColor: `color-mix(in srgb, ${color} 60%, var(--card))`,
  borderColor: color,
})

/**
 * Filled with the color, as in Google. Unanswered: only a dashed outline. A dimmed past event mixes
 * the color into the background instead of using `opacity`, so the grid lines don't show through.
 */
export const eventStyle = (color: string, event: AgendaEvent, dimmed = false): React.CSSProperties => {
  const pending = event.myResponse === "needsAction"
  const faded = (part: string) => `color-mix(in srgb, ${part} 45%, var(--card))`
  const fill = dimmed ? faded(color) : color
  return {
    backgroundColor: pending ? "var(--card)" : fill,
    color: dimmed
      ? "color-mix(in srgb, var(--foreground) 65%, transparent)"
      : pending
        ? "var(--foreground)"
        : textOn(color),
    borderColor: pending ? fill : "var(--card)",
    borderStyle: pending ? "dashed" : "solid",
    borderWidth: 1,
  }
}

export const eventClass = (event: AgendaEvent) =>
  cn(
    "cursor-pointer overflow-hidden rounded-md text-left text-xs leading-tight outline-none hover:brightness-95 focus-visible:ring-2 focus-visible:ring-ring",
    event.myResponse === "declined" && "line-through opacity-60"
  )

/** What the shadow shows: an event being moved, or the one about to be created. */
export function shadowOf(
  moving: Moving | null | undefined,
  creating: DragRange | null | undefined,
  draftColor: string,
  colorOf: (event: AgendaEvent) => string
) {
  if (moving) return { range: moving.range, title: eventTitle(moving.event), color: colorOf(moving.event) }
  return creating ? { range: creating, title: "(Sem título)", color: draftColor } : null
}

export function AgendaTimeGrid(props: GridProps) {
  const { days, events, colorOf, dimPast, onOpen, onCreate, draft, draftColor } = props
  const drag = useDragSelect(onCreate, props.onMove)
  const shadow = shadowOf(
    drag.moving ?? (drag.selection ? null : props.pendingMove),
    drag.selection ?? draft,
    draftColor,
    colorOf
  )
  const now = new Date()
  const isDimmed = (event: AgendaEvent) => dimPast && isPast(event, now)
  const scrollToMorning = useCallback((node: HTMLDivElement | null) => {
    if (node) node.scrollTop = FIRST_VISIBLE_HOUR * HOUR_PX
  }, [])
  const today = toDay(new Date())
  const columns = {
    gridTemplateColumns: `3.5rem repeat(${days.length}, minmax(${days.length > 3 ? "7rem" : "0"}, 1fr))`,
  }
  const allDay = events.filter((event) => event.allDay)

  return (
    <div data-drag-root className="overflow-x-auto rounded-xl border bg-card select-none [-webkit-touch-callout:none]">
      <div className="min-w-fit">
        <div ref={scrollToMorning} data-drag-scroll className="max-h-[65vh] overflow-y-auto">
          <div data-drag-header className="sticky top-0 z-20 border-b bg-card">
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
                  data-slot="day"
                  data-day={day}
                  onPointerDown={drag.onPointerDown}
                  onClick={onCreate && (() => !drag.consumeClick() && onCreate(dragRange({ day }, { day })))}
                  className="flex max-h-24 min-h-7 min-w-0 flex-col gap-0.5 overflow-y-auto border-l p-0.5"
                >
                  {shadow?.range.allDay && rangeTouches(shadow.range, day) && (
                    <div
                      data-draft
                      className="shrink-0 truncate rounded-md border-l-[3px] px-1 py-0.5 text-xs font-medium"
                      style={draftStyle(shadow.color)}
                    >
                      {shadow.title}
                    </div>
                  )}
                  {allDay
                    .filter((event) => occursOn(event, day))
                    .sort(compareEvents)
                    .map((event) => (
                      <button
                        key={`${event.calendarId}:${event.id}`}
                        type="button"
                        onPointerDown={drag.moveHandler(event)}
                        onClick={(e) => {
                          e.stopPropagation()
                          if (!drag.consumeClick()) onOpen(event)
                        }}
                        className={cn(eventClass(event), "shrink-0 truncate px-1 py-0.5")}
                        style={eventStyle(colorOf(event), event, isDimmed(event))}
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
                data-slot="timed"
                data-day={day}
                onPointerDown={drag.onPointerDown}
                onClick={
                  onCreate &&
                  ((e) => {
                    if (drag.consumeClick()) return
                    const y = e.clientY - e.currentTarget.getBoundingClientRect().top
                    onCreate(clickRange(day, (y / HOUR_PX) * 60))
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
                    onPointerDown={drag.moveHandler(event)}
                    onClick={(e) => {
                      e.stopPropagation()
                      if (!drag.consumeClick()) onOpen(event)
                    }}
                    title={`${eventTitle(event)} · ${timeRange(event)}`}
                    className={cn(eventClass(event), "absolute flex flex-col justify-start px-1 py-0.5")}
                    style={{
                      ...eventStyle(colorOf(event), event, isDimmed(event)),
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
                    {bottom - top >= 45 && <span className="truncate opacity-85">{timeRange(event)}</span>}
                  </button>
                ))}
                {shadow && <DraftBlock {...shadow} day={day} />}
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  )
}

function DraftBlock({ range, day, title, color }: { range: DragRange; day: string; title: string; color: string }) {
  const segment = draftSegment(range, day)
  if (!segment) return null
  const time = `${range.start.slice(11)} – ${range.end.slice(11)}`
  return (
    <div
      data-draft
      className="pointer-events-none absolute left-0 right-0.5 z-10 overflow-hidden rounded-md border-l-[3px] px-1 py-0.5 text-xs leading-tight text-foreground shadow-lg"
      style={{
        ...draftStyle(color),
        top: (segment.top / 60) * HOUR_PX,
        height: Math.max(((segment.bottom - segment.top) / 60) * HOUR_PX - 1, 12),
      }}
    >
      <div className="truncate font-medium">{title}</div>
      {segment.bottom - segment.top >= 30 && <div className="truncate">{time}</div>}
    </div>
  )
}
