"use client"

import { useState } from "react"
import { updateAgendaEvent } from "@/actions/agenda"
import type { AgendaEvent, AgendaEventForm } from "@/lib/agenda/events"
import type { DragRange } from "@/lib/agenda/layout"
import { toast } from "@/lib/toast"
import type { EventScope } from "@/schemas/agenda.schema"
import type { EventDetail } from "@/services/agenda.service"
import { agendaFetch } from "./agenda-api"
import type { ChangeRequest, SendUpdates } from "./change-options-dialog"
import type { Moving } from "./use-drag-select"

/**
 * Saves an event dropped somewhere else. `data` is the list on screen: the shadow at the new place
 * lasts until that list is replaced by a fresh one.
 */
export function useMoveEvent(data: unknown, reload: () => void) {
  const [move, setMove] = useState<(Moving & { source: unknown }) | null>(null)
  const [ask, setAsk] = useState<ChangeRequest | null>(null)
  const [saving, setSaving] = useState(false)
  const pending: Moving | null = move && move.source === data ? move : null

  const cancel = () => {
    setAsk(null)
    setMove(null)
  }

  async function save(event: AgendaEvent, form: AgendaEventForm, scope: EventScope, sendUpdates: SendUpdates) {
    setSaving(true)
    const { calendarId, id: eventId, etag } = event
    const result = await updateAgendaEvent({ calendarId, eventId, etag, scope, form, sendUpdates })
    setSaving(false)
    setAsk(null)
    if (!result.success) {
      toast.error(result.error)
      setMove(null)
      // Someone else changed it: what is on screen is stale.
      if (result.code === "CONFLICT") reload()
      return
    }
    toast.success("Evento movido")
    const warning = (result.data as { warning?: string }).warning
    if (warning) toast.warning(warning, { duration: 10000 })
    reload()
  }

  async function onMove(event: AgendaEvent, range: DragRange) {
    // One move at a time: the card on screen still has the old etag.
    if (pending) return
    setMove({ event, range, source: data })
    try {
      const detail = await agendaFetch<EventDetail>("event", { calendarId: event.calendarId, eventId: event.id })
      const form = { ...detail.form, start: range.start, end: range.end }
      const guests = form.guests.length > 0
      if (!detail.recurring && !guests) return await save(event, form, "this", "none")
      setAsk({
        kind: "save",
        recurring: detail.recurring,
        allowThis: true,
        guests,
        confirm: (scope, sendUpdates) => void save(event, form, scope, sendUpdates),
      })
    } catch (error) {
      toast.error((error as Error).message)
      setSaving(false)
      cancel()
    }
  }

  return { pending, ask, saving, onMove, cancel }
}
