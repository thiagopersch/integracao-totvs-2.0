/** New / edit expense — the web expense dialog (category, description, amount, month, client). */
import { router, Stack, useLocalSearchParams, useNavigation, usePreventRemove } from "expo-router"
import { useEffect, useMemo, useState } from "react"
import { Alert, KeyboardAvoidingView, Platform, Pressable, ScrollView, Text, View } from "react-native"
import { useSafeAreaInsets } from "react-native-safe-area-context"

import { ApiError, errorMessage } from "@/api/client"
import { useDeleteExpense, useExpenseOptions, useSaveExpense } from "@/api/hooks"
import { MonthField } from "@/components/datetime"
import { PickerField } from "@/components/picker"
import { useToast } from "@/components/toast"
import { Banner, Button, Card, Chip, FieldLabel, Muted, Row, TextField } from "@/components/ui"
import { formatNumber, monthKey, parseDecimal } from "@/lib/format"
import { font, spacing, useTheme } from "@/theme/theme"

type Params = {
  id?: string
  category?: string
  description?: string
  amount?: string
  period?: string
  clientId?: string
  projectId?: string
}
type Errors = Partial<Record<"category" | "description" | "amount" | "period" | "clientId", string>>

const PERIOD = /^\d{4}-(0[1-9]|1[0-2])$/

function thisMonth() {
  const now = new Date()
  return monthKey(now.getFullYear(), now.getMonth() + 1)
}

export default function ExpenseFormScreen() {
  const params = useLocalSearchParams<Params>()
  const editing = !!params.id
  const { colors } = useTheme()
  const insets = useSafeAreaInsets()
  const toast = useToast()
  const navigation = useNavigation()
  const options = useExpenseOptions()
  const save = useSaveExpense(params.id)
  const remove = useDeleteExpense()

  const initial = useMemo(
    () => ({
      category: params.category ?? "",
      description: params.description ?? "",
      amount: params.amount ? formatNumber(Number(params.amount), 2, true) : "",
      period: params.period && PERIOD.test(params.period) ? params.period : thisMonth(),
      clientId: params.clientId ?? "",
    }),
    // Route params are fixed for the screen's life.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    []
  )
  const [form, setForm] = useState(initial)
  const [serverErrors, setServerErrors] = useState<Errors>({})
  const [formError, setFormError] = useState<string | null>(null)
  const [submitted, setSubmitted] = useState(false)
  const [done, setDone] = useState(false)
  const dirty = JSON.stringify(form) !== JSON.stringify(initial)

  usePreventRemove(dirty && !done, ({ data }) => {
    Alert.alert("Descartar alterações?", "As alterações nesta despesa serão perdidas.", [
      { text: "Continuar editando", style: "cancel" },
      { text: "Descartar", style: "destructive", onPress: () => navigation.dispatch(data.action) },
    ])
  })

  useEffect(() => {
    if (done) router.back()
  }, [done])

  const set = <K extends keyof typeof form>(key: K, value: (typeof form)[K]) => {
    setForm((f) => ({ ...f, [key]: value }))
    if (key in serverErrors) setServerErrors((e) => ({ ...e, [key]: undefined }))
  }

  const amount = parseDecimal(form.amount)

  const validate = (): Errors => {
    const e: Errors = {}
    const category = form.category.trim()
    if (!category) e.category = "Categoria é obrigatória"
    else if (category.length > 60) e.category = "Categoria deve ter no máximo 60 caracteres"
    const description = form.description.trim()
    if (!description) e.description = "Descrição é obrigatória"
    else if (description.length > 200) e.description = "Descrição deve ter no máximo 200 caracteres"
    if (!Number.isFinite(amount) || amount < 0.01) e.amount = "Valor deve ser maior que zero"
    else if (amount > 100_000_000) e.amount = "Valor muito alto"
    if (!PERIOD.test(form.period)) e.period = "Mês inválido"
    return e
  }

  const errors: Errors = submitted ? { ...serverErrors, ...validate() } : serverErrors

  const submit = () => {
    if (save.isPending) return
    setSubmitted(true)
    const e = validate()
    if (Object.keys(e).length) {
      setFormError("Verifique os campos destacados.")
      return
    }
    setFormError(null)
    save.mutate(
      {
        category: form.category.trim(),
        description: form.description.trim(),
        amount: Math.round(amount * 100) / 100,
        period: form.period,
        clientId: form.clientId || null,
        // The project link stays as loaded, unless the client changes (a project belongs to one client).
        projectId: form.clientId === initial.clientId ? params.projectId || null : null,
      },
      {
        onSuccess: () => {
          toast(editing ? "Despesa atualizada" : "Despesa criada")
          setDone(true)
        },
        onError: (error) => {
          if (error instanceof ApiError && error.status === 422 && Object.keys(error.fieldErrors).length) {
            const next: Errors = {}
            for (const [key, messages] of Object.entries(error.fieldErrors)) next[key as keyof Errors] = messages[0]
            setServerErrors(next)
          }
          setFormError(errorMessage(error))
        },
      }
    )
  }

  const confirmDelete = () => {
    if (!params.id) return
    Alert.alert("Excluir despesa", "Esta ação não pode ser desfeita.", [
      { text: "Cancelar", style: "cancel" },
      {
        text: "Excluir",
        style: "destructive",
        onPress: () =>
          remove.mutate(params.id!, {
            onSuccess: () => {
              toast("Despesa excluída")
              setDone(true)
            },
            onError: (error) => toast(errorMessage(error), "error"),
          }),
      },
    ])
  }

  const categories = options.data?.categories ?? []
  const typed = form.category.trim().toLowerCase()
  const suggestions = categories
    .filter((c) => !typed || (c.toLowerCase().includes(typed) && c.toLowerCase() !== typed))
    .slice(0, 8)
  const clients = (options.data?.clients ?? []).map((c) => ({
    id: c.id,
    name: c.name,
    color: c.color,
    inactive: !c.active,
  }))
  const busy = save.isPending || remove.isPending

  return (
    <>
      <Stack.Screen
        options={{
          title: editing ? "Editar despesa" : "Nova despesa",
          headerLeft: () => (
            <Pressable
              onPress={() => router.back()}
              hitSlop={10}
              accessibilityRole="button"
              style={{ paddingRight: spacing.md }}
            >
              <Text style={[font.body, { color: colors.primary }]}>Cancelar</Text>
            </Pressable>
          ),
        }}
      />
      <KeyboardAvoidingView
        style={{ flex: 1 }}
        behavior={Platform.OS === "ios" ? "padding" : undefined}
        keyboardVerticalOffset={Platform.OS === "ios" ? 64 : 0}
      >
        <ScrollView
          style={{ flex: 1, backgroundColor: colors.background }}
          contentContainerStyle={{ padding: spacing.lg, gap: spacing.md, paddingBottom: 120 + insets.bottom }}
          keyboardShouldPersistTaps="handled"
          keyboardDismissMode="interactive"
        >
          {formError ? <Banner tone="error" message={formError} /> : null}
          {options.isError ? (
            <Banner
              tone="warning"
              message={`Não foi possível carregar clientes e categorias: ${errorMessage(options.error)}`}
            />
          ) : null}
          <Card style={{ gap: spacing.lg }}>
            <View style={{ gap: spacing.sm }}>
              <TextField
                label="Categoria"
                required
                value={form.category}
                onChangeText={(v) => set("category", v)}
                placeholder="Ex.: Deslocamento, Hospedagem"
                maxLength={60}
                error={errors.category}
                autoCapitalize="sentences"
              />
              {suggestions.length ? (
                <View style={{ gap: 6 }}>
                  <FieldLabel label="Usadas antes" />
                  <Row wrap gap={spacing.sm}>
                    {suggestions.map((c) => (
                      <Chip key={c} label={c} selected={form.category === c} onPress={() => set("category", c)} />
                    ))}
                  </Row>
                </View>
              ) : null}
            </View>
            <TextField
              label="Descrição"
              required
              value={form.description}
              onChangeText={(v) => set("description", v)}
              placeholder="O que foi pago"
              maxLength={200}
              multiline
              error={errors.description}
            />
            <TextField
              label="Valor (R$)"
              required
              value={form.amount}
              onChangeText={(v) => set("amount", v.replace(/[^\d.,]/g, ""))}
              placeholder="0,00"
              keyboardType="decimal-pad"
              error={errors.amount}
              hint={
                Number.isFinite(amount) && amount > 0 && !errors.amount
                  ? `R$ ${formatNumber(amount, 2, true)}`
                  : undefined
              }
            />
            <MonthField
              label="Mês de competência"
              required
              value={form.period}
              onChange={(v) => set("period", v)}
              error={errors.period}
            />
            <PickerField
              label="Cliente"
              options={clients}
              value={form.clientId ? [form.clientId] : []}
              onChange={(ids) => set("clientId", ids[0] ?? "")}
              allowNone
              noneLabel="Despesa geral (sem cliente)"
              placeholder="Despesa geral (sem cliente)"
              clearable
              hint="Ligada a um cliente, a despesa entra no relatório dele."
              error={errors.clientId}
            />
          </Card>
          {editing && params.projectId && form.clientId === initial.clientId ? (
            <Muted style={{ fontSize: 12 }}>O vínculo com o projeto é mantido.</Muted>
          ) : null}
          {editing ? (
            <Button
              title="Excluir despesa"
              icon="trash-outline"
              variant="danger"
              onPress={confirmDelete}
              loading={remove.isPending}
              disabled={busy}
            />
          ) : null}
        </ScrollView>
        <View
          style={{
            position: "absolute",
            left: 0,
            right: 0,
            bottom: 0,
            padding: spacing.lg,
            paddingBottom: insets.bottom + spacing.md,
            backgroundColor: colors.card,
            borderTopWidth: 0.5,
            borderTopColor: colors.border,
            flexDirection: "row",
            gap: spacing.md,
          }}
        >
          <Button
            title="Cancelar"
            variant="secondary"
            onPress={() => router.back()}
            style={{ flex: 1 }}
            disabled={busy}
          />
          <Button
            title={editing ? "Salvar" : "Criar despesa"}
            icon="checkmark"
            onPress={submit}
            loading={save.isPending}
            disabled={remove.isPending}
            style={{ flex: 2 }}
          />
        </View>
      </KeyboardAvoidingView>
    </>
  )
}
