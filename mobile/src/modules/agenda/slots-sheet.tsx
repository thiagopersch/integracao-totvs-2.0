/** "Encontrar horário livre" (web free-slots-sheet.tsx): my calendar crossed with other people's. */
import { useState } from "react"
import { Text, View } from "react-native"

import { rpc } from "@/api/rpc"
import { DateField, TimeField } from "@/components/datetime"
import { PickerField } from "@/components/picker"
import { SheetModal } from "@/components/sheet-modal"
import { useToast } from "@/components/toast"
import { Button, Chip, Muted, Row, SkeletonList } from "@/components/ui"
import { addDaysYmd, capitalize, todayYmd } from "@/lib/format"
import { font, spacing, useTheme } from "@/theme/theme"

import { PeopleInput } from "./people-input"

export type FreeSlot = {
  start: string
  day: string
  dayLabel: string
  time: string
  startWall: string
  endWall: string
}
type Result = { slots: FreeSlot[]; unknown: string[] }

const DURATIONS = [15, 30, 45, 60, 90, 120].map((m) => ({ id: String(m), name: `${m} minutos` }))

export function SlotsSheet({
  visible,
  onClose,
  me,
  zone,
  onPick,
}: {
  visible: boolean
  onClose: () => void
  /** The signed-in person's calendar, always part of the search. */
  me: string
  zone: string
  /** Absent when the person can't create events. */
  onPick?: (slot: FreeSlot, guests: string[]) => void
}) {
  const { colors } = useTheme()
  const toast = useToast()
  const [people, setPeople] = useState<string[]>([])
  const [duration, setDuration] = useState("60")
  const [from, setFrom] = useState(() => todayYmd())
  const [to, setTo] = useState(() => addDaysYmd(todayYmd(), 7))
  const [workStart, setWorkStart] = useState("09:00")
  const [workEnd, setWorkEnd] = useState("18:00")
  const [searching, setSearching] = useState(false)
  const [result, setResult] = useState<(Result & { people: string[] }) | null>(null)

  async function search() {
    if (!from || !to || to < from || workEnd <= workStart) {
      toast("Informe o período e o expediente", "error")
      return
    }
    setSearching(true)
    try {
      const emails = [...new Set([me.toLowerCase(), ...people])]
      const data = await rpc<Result>(
        "agenda.freeSlots",
        { emails, from, to },
        { durationMinutes: Number(duration), workStart, workEnd },
        zone
      )
      setResult({ ...data, people })
    } catch (error) {
      toast((error as Error).message, "error")
    }
    setSearching(false)
  }

  const byDay = new Map<string, FreeSlot[]>()
  for (const slot of result?.slots ?? []) byDay.set(slot.day, [...(byDay.get(slot.day) ?? []), slot])

  return (
    <SheetModal visible={visible} title="Horário livre" onClose={onClose}>
      <Muted>Cruza a sua agenda com a das pessoas escolhidas, em dias úteis.</Muted>
      <PickerField label="Duração" options={DURATIONS} value={[duration]} onChange={(v) => v[0] && setDuration(v[0])} />
      <PeopleInput label="Pessoas" value={people} onChange={setPeople} />
      <Row gap={spacing.md}>
        <View style={{ flex: 1 }}>
          <DateField label="De" value={from} onChange={setFrom} />
        </View>
        <View style={{ flex: 1 }}>
          <DateField label="Até" value={to} onChange={setTo} />
        </View>
      </Row>
      <Row gap={spacing.md}>
        <View style={{ flex: 1 }}>
          <TimeField label="Expediente de" value={workStart} onChange={setWorkStart} />
        </View>
        <View style={{ flex: 1 }}>
          <TimeField label="Até as" value={workEnd} onChange={setWorkEnd} />
        </View>
      </Row>
      <Button title="Buscar horários" icon="search" loading={searching} onPress={() => void search()} />

      {searching ? <SkeletonList count={2} height={36} /> : null}
      {!searching && result ? (
        <View style={{ gap: spacing.md }}>
          {result.unknown.length ? (
            <Text style={[font.small, { color: colors.warning }]}>
              Sem acesso à disponibilidade de {result.unknown.join(", ")}. Os horários abaixo não consideram essas
              agendas.
            </Text>
          ) : null}
          {result.slots.length === 0 ? <Muted>Nenhum horário em comum no período.</Muted> : null}
          {[...byDay].map(([day, slots]) => (
            <View key={day} style={{ gap: spacing.sm }}>
              <Text style={[font.body, { color: colors.text, fontWeight: "600" }]}>
                {capitalize(slots[0].dayLabel)}
              </Text>
              <Row wrap gap={spacing.sm}>
                {slots.map((slot) => (
                  <Chip
                    key={slot.start}
                    label={slot.time}
                    onPress={onPick ? () => onPick(slot, result.people) : undefined}
                  />
                ))}
              </Row>
            </View>
          ))}
        </View>
      ) : null}
    </SheetModal>
  )
}
