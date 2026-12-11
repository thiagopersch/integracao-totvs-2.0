"use client"

/**
 * Drag to pick a period on a grid. Cells carry `data-slot` ("timed" or "day") and `data-day`, inside
 * a `data-drag-root`. Mouse and pen drag right away; a finger has to rest first, so swiping scrolls.
 * Plain clicks stay with the cell's or event's own `onClick`, which must call `consumeClick()` first.
 *
 * Starting on an empty cell selects a period; starting on a movable event carries it elsewhere.
 */
import { useCallback, useEffect, useRef, useState } from "react"
import type { AgendaEvent } from "@/lib/agenda/events"
import { dragRange, eventRange, moveRange, type DragRange, type DragSlot } from "@/lib/agenda/layout"

const MOVE_PX = 5
const TOUCH_SLOP_PX = 10
const LONG_PRESS_MS = 400
const EDGE_PX = 40
const SCROLL_PX = 10

/** The cell under the pointer. Timed columns go by `x` alone, so the sticky header can't hide them. */
function slotAt(root: Element, kind: string, x: number, y: number): DragSlot | null {
  const cells = [...root.querySelectorAll<HTMLElement>(`[data-slot="${kind}"]`)]
  if (kind === "day") {
    const oneRow = cells.every((element) => element.offsetTop === cells[0].offsetTop)
    // The all-day row is thin: leaving it vertically still follows the column.
    const cell = cells.find((element) => {
      const box = element.getBoundingClientRect()
      return x >= box.left && x < box.right && (oneRow || (y >= box.top && y < box.bottom))
    })
    return cell ? { day: cell.dataset.day! } : null
  }
  if (!cells.length) return null
  const column = cells.find((element) => x < element.getBoundingClientRect().right) ?? cells[cells.length - 1]
  const box = column.getBoundingClientRect()
  return { day: column.dataset.day!, minutes: ((y - box.top) / box.height) * 1440 }
}

/** Scrolls the grid while the pointer rests near one of its edges. */
function autoScroll(root: Element, x: number, y: number) {
  const vertical = root.querySelector("[data-drag-scroll]")
  if (vertical) {
    const box = vertical.getBoundingClientRect()
    const header = vertical.querySelector("[data-drag-header]")?.getBoundingClientRect().bottom ?? box.top
    if (y > Math.min(box.bottom, window.innerHeight) - EDGE_PX) vertical.scrollTop += SCROLL_PX
    else if (y < header + EDGE_PX / 2) vertical.scrollTop -= SCROLL_PX
  }
  const box = root.getBoundingClientRect()
  if (x > box.right - EDGE_PX / 2) root.scrollLeft += SCROLL_PX
  else if (x < box.left + EDGE_PX / 2) root.scrollLeft -= SCROLL_PX
}

export type Moving = { event: AgendaEvent; range: DragRange }

export function useDragSelect(
  onSelect?: (range: DragRange) => void,
  onMove?: (event: AgendaEvent, range: DragRange) => void
) {
  const [selection, setSelection] = useState<DragRange | null>(null)
  const [moving, setMoving] = useState<Moving | null>(null)
  const dragging = useRef(false)
  const dragged = useRef(false)
  const stop = useRef<(() => void) | null>(null)

  // Registered up front: iOS ignores a non-passive listener added in the middle of a touch.
  useEffect(() => {
    const hold = (event: TouchEvent) => {
      if (dragging.current && event.cancelable) event.preventDefault()
    }
    // After a drag, `touchend` must not turn into a click on whatever opened under the finger.
    const release = (event: TouchEvent) => {
      if (dragged.current && event.cancelable) event.preventDefault()
    }
    window.addEventListener("touchmove", hold, { passive: false })
    window.addEventListener("touchend", release, { passive: false })
    return () => {
      window.removeEventListener("touchmove", hold)
      window.removeEventListener("touchend", release)
      stop.current?.()
    }
  }, [])

  /** Follows the pointer from `down`, previewing `compute` and handing its last value to `done`. */
  const track = (
    down: React.PointerEvent<HTMLElement>,
    compute: (anchor: DragSlot, current: DragSlot) => DragRange,
    preview: (range: DragRange | null) => void,
    done: (range: DragRange) => void
  ) => {
    dragged.current = false
    const cell = down.currentTarget.closest<HTMLElement>("[data-slot]")
    const root = cell?.closest("[data-drag-root]")
    const kind = cell?.dataset.slot
    if (!root || !kind || down.button !== 0 || !down.isPrimary) return
    const anchor = slotAt(root, kind, down.clientX, down.clientY)
    if (!anchor) return

    stop.current?.()
    const touch = down.pointerType === "touch"
    if (!touch) down.preventDefault() // no text selection while dragging
    let point = { x: down.clientX, y: down.clientY }
    let range: DragRange | null = null
    let frame = 0

    const update = () => {
      const current = slotAt(root, kind, point.x, point.y)
      if (!current) return
      const next = compute(anchor, current)
      if (range && range.start === next.start && range.end === next.end) return
      range = next
      preview(next)
    }
    const tick = () => {
      autoScroll(root, point.x, point.y)
      update()
      frame = requestAnimationFrame(tick)
    }
    const begin = () => {
      dragging.current = true
      update()
      frame = requestAnimationFrame(tick)
    }
    const timer = touch ? window.setTimeout(begin, LONG_PRESS_MS) : 0

    const finish = () => {
      window.clearTimeout(timer)
      cancelAnimationFrame(frame)
      window.removeEventListener("pointermove", move)
      window.removeEventListener("pointerup", up)
      window.removeEventListener("pointercancel", finish)
      window.removeEventListener("keydown", key, true)
      window.removeEventListener("contextmenu", menu, true)
      dragging.current = false
      stop.current = null
      preview(null)
    }
    const move = (event: PointerEvent) => {
      if (event.pointerId !== down.pointerId) return
      point = { x: event.clientX, y: event.clientY }
      const distance = Math.hypot(point.x - down.clientX, point.y - down.clientY)
      if (dragging.current) update()
      else if (touch) {
        if (distance > TOUCH_SLOP_PX) finish() // a swipe: let it scroll
      } else if (distance > MOVE_PX) begin()
    }
    const up = (event: PointerEvent) => {
      if (event.pointerId !== down.pointerId) return
      const picked = dragging.current ? range : null
      finish()
      if (!picked) return
      dragged.current = true
      done(picked)
    }
    const key = (event: KeyboardEvent) => {
      if (event.key !== "Escape" || !dragging.current) return
      event.stopPropagation()
      dragged.current = true
      finish()
    }
    const menu = (event: Event) => touch && event.preventDefault()

    window.addEventListener("pointermove", move)
    window.addEventListener("pointerup", up)
    window.addEventListener("pointercancel", finish)
    window.addEventListener("keydown", key, true)
    window.addEventListener("contextmenu", menu, true)
    stop.current = finish
  }

  /** For the cells. */
  const onPointerDown = (down: React.PointerEvent<HTMLElement>) => {
    dragged.current = false
    // Existing events handle themselves.
    if (!onSelect || (down.target as Element).closest("button")) return
    track(down, dragRange, setSelection, onSelect)
  }

  /** For an event's button. Undefined when it can't be moved. */
  const moveHandler = (event: AgendaEvent) => {
    if (!onMove || !event.canEdit) return undefined
    return (down: React.PointerEvent<HTMLElement>) => {
      const from = eventRange(event)
      track(
        down,
        (anchor, current) => moveRange(from, anchor, current),
        (range) => setMoving(range && { event, range }),
        (range) => {
          if (range.start !== from.start || range.end !== from.end) onMove(event, range)
        }
      )
    }
  }

  /** True once, for the click that the end of a drag produces. */
  const consumeClick = useCallback(() => {
    const was = dragged.current
    dragged.current = false
    return was
  }, [])

  return { selection, moving, onPointerDown, moveHandler, consumeClick }
}
