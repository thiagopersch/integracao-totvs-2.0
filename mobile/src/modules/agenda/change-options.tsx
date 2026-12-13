/**
 * The questions asked before saving or deleting an event (web change-options-dialog.tsx): which
 * occurrences of a series, and whether Google e-mails the guests.
 */
import { Ionicons } from "@expo/vector-icons"
import { useState } from "react"
import { Pressable, Text } from "react-native"

import { SheetModal } from "@/components/sheet-modal"
import { Body, Button, Muted } from "@/components/ui"
import { font, spacing, useTheme } from "@/theme/theme"

import type { EventScope, SendUpdates } from "./shared"

export type ChangeRequest = {
  kind: "save" | "delete"
  recurring: boolean
  /** false when the repetition changed: one occurrence can't have its own rule. */
  allowThis: boolean
  guests: boolean
  confirm: (scope: EventScope, sendUpdates: SendUpdates) => void
}

const SCOPES: { value: EventScope; label: string }[] = [
  { value: "this", label: "Só este evento" },
  { value: "following", label: "Este e os próximos" },
  { value: "all", label: "Todos os eventos da série" },
]

export function ChangeOptions({
  request,
  busy,
  onClose,
}: {
  request: ChangeRequest | null
  busy: boolean
  onClose: () => void
}) {
  const { colors } = useTheme()
  const [picked, setPicked] = useState<EventScope | null>(null)
  const scopes = SCOPES.filter((s) => request?.allowThis || s.value !== "this")
  const scope = scopes.find((s) => s.value === picked)?.value ?? scopes[0]?.value ?? "this"
  const remove = request?.kind === "delete"
  const close = () => {
    if (busy) return
    setPicked(null)
    onClose()
  }
  const confirm = (sendUpdates: SendUpdates) => request?.confirm(request.recurring ? scope : "this", sendUpdates)

  return (
    <SheetModal visible={!!request} title={remove ? "Excluir evento" : "Salvar evento"} onClose={close}>
      <Muted>
        {request?.guests
          ? "Este evento tem convidados. O Google pode avisá-los por e-mail."
          : remove
            ? "O evento sai da sua agenda do Google."
            : "Escolha quais eventos mudam."}
      </Muted>
      {request?.recurring
        ? scopes.map((option) => (
            <Pressable
              key={option.value}
              onPress={() => setPicked(option.value)}
              accessibilityRole="radio"
              accessibilityState={{ checked: scope === option.value }}
              style={{ flexDirection: "row", alignItems: "center", gap: spacing.md, minHeight: 44 }}
            >
              <Ionicons
                name={scope === option.value ? "radio-button-on" : "radio-button-off"}
                size={22}
                color={scope === option.value ? colors.primary : colors.subtle}
              />
              <Text style={[font.body, { color: colors.text }]}>{option.label}</Text>
            </Pressable>
          ))
        : null}
      {request?.recurring && scope === "following" && !remove ? (
        <Body style={[font.small, { color: colors.muted }]}>
          A série é dividida em duas. Alterações feitas à mão em ocorrências posteriores podem se perder.
        </Body>
      ) : null}
      <Button
        title={request?.guests ? (remove ? "Excluir e avisar" : "Salvar e avisar") : remove ? "Excluir" : "Salvar"}
        variant={remove ? "danger" : "primary"}
        loading={busy}
        onPress={() => confirm(request?.guests ? "all" : "none")}
      />
      {request?.guests ? (
        <Button
          title={remove ? "Excluir sem avisar" : "Salvar sem avisar"}
          variant="secondary"
          disabled={busy}
          onPress={() => confirm("none")}
        />
      ) : null}
      <Button title="Voltar" variant="ghost" disabled={busy} onPress={close} />
    </SheetModal>
  )
}
