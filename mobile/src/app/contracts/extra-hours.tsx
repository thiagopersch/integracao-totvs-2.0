/**
 * "Horas extras do mês" (contract-extra-hours-dialog.tsx): lists and launches extra hours for one
 * contract in the month being viewed. They add to that month's allowance only — the contract's own
 * "Horas contratadas" never changes.
 */
import { Ionicons } from "@expo/vector-icons"
import { Stack, useLocalSearchParams } from "expo-router"
import { useState } from "react"
import { Alert, KeyboardAvoidingView, Platform, Pressable, ScrollView, View } from "react-native"

import { ApiError, errorMessage } from "@/api/client"
import { useRpc, useRpcMutation } from "@/api/rpc"
import { useToast } from "@/components/toast"
import {
  Body,
  Button,
  Card,
  EmptyState,
  Heading,
  Muted,
  ProgressBar,
  Row,
  SectionTitle,
  SkeletonList,
  TextField,
} from "@/components/ui"
import { USAGE_LEVELS } from "@/crud/configs"
import { takeHandOff } from "@/crud/handoff"
import type { Item } from "@/crud/types"
import { formatDateTime, formatHours, formatNumber, parseDecimal } from "@/lib/format"
import { spacing, useTheme } from "@/theme/theme"

type Entry = { id: string; hours: number; notes: string | null; createdAt: string }
type Usage = { usedHours: number; contractedHours: number; percent: number; level: keyof typeof USAGE_LEVELS }

export default function ExtraHoursScreen() {
  const { id, year, month, label } = useLocalSearchParams<{ id: string; year: string; month: string; label: string }>()
  const [contract] = useState<Item | undefined>(() => (id ? takeHandOff("contracts", id) : undefined))
  const period = `${year}-${String(month).padStart(2, "0")}`
  if (!contract || !/^\d{4}-(0[1-9]|1[0-2])$/.test(period)) {
    return <EmptyState icon="alert-circle-outline" title="Abra o contrato pela lista." />
  }
  return <ExtraHours contract={contract} period={period} monthLabel={label ?? period} />
}

function ExtraHours({ contract, period, monthLabel }: { contract: Item; period: string; monthLabel: string }) {
  const { colors } = useTheme()
  const toast = useToast()
  const [hours, setHours] = useState("")
  const [notes, setNotes] = useState("")
  const [error, setError] = useState<string | undefined>()
  const entries = useRpc<{ success: boolean; data: Entry[] }>("contracts.extraHours", [contract.id, period])
  const add = useRpcMutation("contracts.addExtraHours")
  const remove = useRpcMutation("contracts.deleteExtraHours")

  const list = entries.data?.data ?? []
  const extraTotal = list.reduce((sum, e) => sum + e.hours, 0)
  const baseHours = Number(contract.contractedHours) || 0
  const usage = contract.usage as Usage | null
  const closedScope = contract.type === "CLOSED_SCOPE"
  const clientName = (contract.client as { name?: string } | undefined)?.name ?? ""

  const submit = () => {
    const value = parseDecimal(hours)
    if (!Number.isFinite(value) || value <= 0) {
      setError("Horas devem ser maiores que zero")
      return
    }
    add.mutate([{ contractId: contract.id, period, hours: String(value), notes: notes.trim() }], {
      onSuccess: () => {
        toast(`+${formatHours(value)} lançadas em ${monthLabel}`)
        setHours("")
        setNotes("")
        setError(undefined)
      },
      onError: (e) => {
        const fields = e instanceof ApiError ? e.fieldErrors : undefined
        if (fields?.hours?.length) setError(fields.hours[0])
        else Alert.alert("Erro ao lançar horas extras", errorMessage(e))
      },
    })
  }

  const confirmRemove = (entry: Entry) =>
    Alert.alert("Remover horas extras", `Remover o lançamento de +${formatHours(entry.hours)} de ${monthLabel}?`, [
      { text: "Cancelar", style: "cancel" },
      {
        text: "Remover",
        style: "destructive",
        onPress: () =>
          remove.mutate([entry.id], {
            onSuccess: () => toast("Lançamento removido"),
            onError: (e) => Alert.alert("Erro ao remover", errorMessage(e)),
          }),
      },
    ])

  const level = usage ? (USAGE_LEVELS[usage.level] ?? USAGE_LEVELS.ok) : null

  return (
    <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === "ios" ? "padding" : undefined}>
      <Stack.Screen options={{ title: `${closedScope ? "Horas adicionais" : "Horas extras"} — ${monthLabel}` }} />
      <ScrollView
        style={{ flex: 1, backgroundColor: colors.background }}
        contentContainerStyle={{ padding: spacing.lg, gap: spacing.lg, paddingBottom: 60 }}
        keyboardShouldPersistTaps="handled"
      >
        <Card style={{ gap: spacing.sm }}>
          <Heading>{clientName}</Heading>
          <Muted>
            Franquia {formatHours(baseHours)} + extras {formatHours(extraTotal)} ={" "}
            <Body style={{ fontWeight: "700" }}>{formatHours(baseHours + extraTotal)}</Body> em {monthLabel}
          </Muted>
          {usage && level ? (
            <View style={{ gap: 4 }}>
              <Row style={{ justifyContent: "space-between" }}>
                <Muted>
                  {formatHours(usage.usedHours)} / {formatHours(usage.contractedHours)}
                </Muted>
                <Muted style={{ color: level.color, fontWeight: "700" }}>{formatNumber(usage.percent, 1)}%</Muted>
              </Row>
              <ProgressBar value={usage.percent} color={level.color} height={6} />
            </View>
          ) : null}
        </Card>

        <View style={{ gap: spacing.sm }}>
          <SectionTitle>Lançamentos do mês</SectionTitle>
          {entries.isPending ? (
            <SkeletonList count={3} height={56} />
          ) : list.length === 0 ? (
            <Muted>Nenhuma hora extra lançada neste mês.</Muted>
          ) : (
            list.map((entry) => (
              <Card key={entry.id} style={{ paddingVertical: spacing.md }}>
                <Row gap={spacing.md}>
                  <View style={{ flex: 1, gap: 2 }}>
                    <Body style={{ fontWeight: "700" }}>+{formatHours(entry.hours)}</Body>
                    {entry.notes ? <Muted>{entry.notes}</Muted> : null}
                    <Muted>{formatDateTime(entry.createdAt)}</Muted>
                  </View>
                  <Pressable
                    onPress={() => confirmRemove(entry)}
                    hitSlop={10}
                    accessibilityRole="button"
                    accessibilityLabel="Remover lançamento"
                  >
                    <Ionicons name="trash-outline" size={20} color={colors.error} />
                  </Pressable>
                </Row>
              </Card>
            ))
          )}
        </View>

        <View style={{ gap: spacing.md }}>
          <TextField
            label="Horas adicionais"
            value={hours}
            onChangeText={(v) => {
              setHours(v)
              setError(undefined)
            }}
            keyboardType="decimal-pad"
            placeholder="0,00"
            error={error}
            hint={`Somam apenas às horas de ${monthLabel}; as horas contratadas do contrato não mudam.`}
            required
          />
          <TextField
            label="Observações"
            value={notes}
            onChangeText={setNotes}
            placeholder="Ex.: pacote adicional aprovado pelo cliente (opcional)"
            multiline
            maxLength={2000}
          />
          <Button title="Adicionar" icon="add" onPress={submit} loading={add.isPending} />
        </View>
      </ScrollView>
    </KeyboardAvoidingView>
  )
}
