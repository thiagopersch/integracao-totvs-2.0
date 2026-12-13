/**
 * E-mails of people (web components/agenda/guest-input.tsx): chips, plus a search in the Google
 * directory ("agenda.people"); any valid e-mail typed can be added too.
 */
import { Ionicons } from "@expo/vector-icons"
import { useEffect, useState } from "react"
import { Pressable, Text, View } from "react-native"

import { useRpc } from "@/api/rpc"
import { Chip, FieldLabel, FieldMessage, Muted, Row, TextField } from "@/components/ui"
import { font, spacing, useTheme } from "@/theme/theme"

import type { Person } from "./shared"

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/

export function PeopleInput({
  label,
  value,
  onChange,
  hint,
}: {
  label: string
  value: string[]
  onChange: (emails: string[]) => void
  hint?: string
}) {
  const { colors } = useTheme()
  const [text, setText] = useState("")
  const [term, setTerm] = useState("")

  useEffect(() => {
    const timer = setTimeout(() => setTerm(text.trim()), 300)
    return () => clearTimeout(timer)
  }, [text])

  const people = useRpc<Person[]>("agenda.people", [{ q: term }], { enabled: term.length >= 2, retry: false })
  const typed = text.trim().toLowerCase()
  const suggestions = typed.length >= 2 ? (people.data ?? []).filter((p) => !value.includes(p.email.toLowerCase())) : []
  const canAddTyped =
    EMAIL.test(typed) && !value.includes(typed) && !suggestions.some((p) => p.email.toLowerCase() === typed)

  const add = (email: string) => {
    const next = email.toLowerCase()
    if (!value.includes(next)) onChange([...value, next])
    setText("")
  }

  return (
    <View style={{ gap: spacing.sm }}>
      <FieldLabel label={label} />
      {value.length ? (
        <Row wrap gap={6}>
          {value.map((email) => (
            <Chip key={email} label={email} onRemove={() => onChange(value.filter((e) => e !== email))} />
          ))}
        </Row>
      ) : null}
      <TextField
        value={text}
        onChangeText={setText}
        placeholder="Nome ou e-mail"
        keyboardType="email-address"
        autoCapitalize="none"
        autoCorrect={false}
        icon="person-add-outline"
        onSubmitEditing={() => canAddTyped && add(typed)}
        returnKeyType="done"
      />
      {[...(canAddTyped ? [{ email: typed, name: "Adicionar e-mail" } as Person] : []), ...suggestions.slice(0, 6)].map(
        (person) => (
          <Pressable
            key={person.email}
            onPress={() => add(person.email)}
            accessibilityRole="button"
            style={({ pressed }) => ({
              flexDirection: "row",
              alignItems: "center",
              gap: spacing.sm,
              paddingVertical: spacing.sm,
              opacity: pressed ? 0.6 : 1,
            })}
          >
            <Ionicons name="add-circle-outline" size={20} color={colors.primary} />
            <View style={{ flex: 1 }}>
              <Text style={[font.body, { color: colors.text }]} numberOfLines={1}>
                {person.name ?? person.email}
              </Text>
              <Muted numberOfLines={1}>{person.email}</Muted>
            </View>
          </Pressable>
        )
      )}
      {hint ? <FieldMessage text={hint} /> : null}
    </View>
  )
}
