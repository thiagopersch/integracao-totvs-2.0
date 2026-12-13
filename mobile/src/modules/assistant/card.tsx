/** One proposed record (web proposal-card.tsx). Its fields, options and errors come from the server. */
import { Text, View } from "react-native"

import { DateField, TimeField } from "@/components/datetime"
import { PickerField } from "@/components/picker"
import { Badge, Button, Card, IconButton, Muted, Row, SwitchRow, TextField } from "@/components/ui"
import { font, spacing, useTheme } from "@/theme/theme"

export type Proposal = {
  key: string
  tempId: string
  entity: string
  values: Record<string, string>
  created?: boolean
  createdId?: string
  reported?: boolean
}

export type CardView = {
  key: string
  label: string
  title: string
  errors: Record<string, string>
  waitingFor: string | null
  fields: {
    key: string
    label: string
    kind: "text" | "textarea" | "date" | "time" | "number" | "enum" | "ref" | "bool" | "color"
    required: boolean
    options?: { id: string; name: string }[]
  }[]
}

export function ProposalCard({
  proposal,
  view,
  index,
  serverErrors,
  busy,
  saving,
  onChange,
  onConfirm,
  onDiscard,
}: {
  proposal: Proposal
  view: CardView
  index: number
  /** What the create action refused; shown until the card is edited. */
  serverErrors?: Record<string, string>
  busy: boolean
  saving: boolean
  onChange: (field: string, value: string) => void
  onConfirm: () => void
  onDiscard: () => void
}) {
  const { colors } = useTheme()
  const errors = { ...view.errors, ...serverErrors }
  const invalid = Object.keys(view.errors).length > 0

  if (proposal.created) {
    return (
      <Card accent={colors.success}>
        <Row gap={spacing.sm}>
          <View>
            <Badge label={view.label} color={colors.success} />
          </View>
          <Text style={[font.body, { color: colors.text, flex: 1 }]} numberOfLines={1}>
            {view.title}
          </Text>
          <Muted style={{ color: colors.success }}>Criado</Muted>
        </Row>
      </Card>
    )
  }

  return (
    <Card accent={invalid ? colors.warning : undefined} style={{ gap: spacing.md }}>
      <Row gap={spacing.sm}>
        <Muted>#{index + 1}</Muted>
        <View>
          <Badge label={view.label} color={colors.primary} />
        </View>
        <Text style={[font.body, { color: colors.text, fontWeight: "600", flex: 1 }]} numberOfLines={2}>
          {view.title}
        </Text>
        <IconButton icon="trash-outline" label="Descartar" onPress={onDiscard} color={colors.muted} />
      </Row>

      {view.fields.map((field) => {
        const value = proposal.values[field.key] ?? ""
        const label = field.label
        const error = errors[field.key]
        const set = (next: string) => onChange(field.key, next)
        if (field.kind === "ref" || field.kind === "enum") {
          return (
            <PickerField
              key={field.key}
              label={label}
              required={field.required}
              options={field.options ?? []}
              value={value ? [value] : []}
              onChange={(ids) => set(ids[0] ?? "")}
              clearable={!field.required}
              error={error}
            />
          )
        }
        if (field.kind === "bool") {
          return (
            <SwitchRow
              key={field.key}
              label={label}
              value={value === "true"}
              onChange={(v) => set(v ? "true" : "false")}
            />
          )
        }
        if (field.kind === "date" || field.kind === "time") {
          const Field = field.kind === "date" ? DateField : TimeField
          return (
            <Field key={field.key} label={label} required={field.required} value={value} onChange={set} error={error} />
          )
        }
        return (
          <TextField
            key={field.key}
            label={label}
            required={field.required}
            value={value}
            onChangeText={set}
            error={error}
            multiline={field.kind === "textarea"}
            keyboardType={field.kind === "number" ? "decimal-pad" : "default"}
            placeholder={field.kind === "color" ? "padrão (#rrggbb)" : undefined}
            autoCapitalize={field.kind === "color" ? "none" : "sentences"}
          />
        )
      })}

      {view.waitingFor ? <Muted>Confirme &quot;{view.waitingFor}&quot; primeiro.</Muted> : null}
      {errors._form ? <Muted style={{ color: colors.error }}>{errors._form}</Muted> : null}
      <View>
        <Button
          title="Confirmar"
          icon="checkmark"
          onPress={onConfirm}
          loading={saving}
          disabled={busy || invalid || !!view.waitingFor}
        />
      </View>
    </Card>
  )
}
