/**
 * Generic registry form (new / edit) — the web table's dialog: same fields and field names, sent
 * to the same create/update action; the action's field errors come back under each field.
 */
import { useQueryClient } from "@tanstack/react-query"
import { router, Stack, useLocalSearchParams, useNavigation, usePreventRemove } from "expo-router"
import { useEffect, useMemo, useState } from "react"
import { Alert, Pressable, ScrollView, Text, View } from "react-native"
import { useSafeAreaInsets } from "react-native-safe-area-context"

import { ApiError, errorMessage } from "@/api/client"
import { moduleOf, rpc, rpcWithTimeout, useRpcMutation } from "@/api/rpc"
import { imageBodyValue } from "@/components/image-field"
import { EntityFields, type FormErrors, type FormValues } from "@/components/entity-form"
import { useToast } from "@/components/toast"
import { Banner, Button, EmptyState } from "@/components/ui"
import { CRUD_CONFIGS } from "@/crud/configs"
import { takeHandOff } from "@/crud/handoff"
import type { CrudConfig, FieldDef, Item } from "@/crud/types"
import { randomColor } from "@/lib/colors"
import { todayYmd } from "@/lib/format"
import { font, spacing, useTheme } from "@/theme/theme"

export default function CrudFormScreen() {
  const { entity, id, ...params } = useLocalSearchParams<{ entity: string; id?: string } & Record<string, string>>()
  const config = CRUD_CONFIGS[entity ?? ""]
  // The row handed over by the list (read once: the screen keeps it in state).
  const [item] = useState<Item | undefined>(() => (config && id ? takeHandOff(config.key, id) : undefined))
  if (!config) return <EmptyState icon="alert-circle-outline" title="Tela não encontrada" />
  if (id && !item) return <EmptyState icon="alert-circle-outline" title="Abra o registro pela lista." />
  // "preset_<field>" params fill a new record (e.g. the client a contract is opened from).
  const presets = Object.fromEntries(
    Object.entries(params).flatMap(([key, value]) =>
      key.startsWith("preset_") && typeof value === "string" ? [[key.slice(7), value]] : []
    )
  )
  return <CrudForm config={config} item={item} presets={presets} />
}

function initialValue(field: FieldDef) {
  if (field.defaultValue === "random") return randomColor()
  if (field.defaultValue === "today") return todayYmd()
  if (field.defaultValue !== undefined) return field.defaultValue
  if (field.type === "switch") return false
  if (field.type === "multiselect") return []
  return ""
}

function CrudForm({ config, item, presets = {} }: { config: CrudConfig; item?: Item; presets?: Record<string, string> }) {
  const editing = !!item
  const insets = useSafeAreaInsets()
  const { colors } = useTheme()
  const toast = useToast()
  const queryClient = useQueryClient()
  const navigation = useNavigation()

  const initial = useMemo<FormValues>(() => {
    if (item) {
      const fromItem = config.toValues?.(item) ?? item
      return Object.fromEntries(config.fields.map((f) => [f.key, fromItem[f.key] ?? initialValue(f)]))
    }
    return Object.fromEntries(config.fields.map((f) => [f.key, presets[f.key] ?? initialValue(f)]))
    // Fixed for the screen's life.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])
  const [values, setValues] = useState(initial)
  const [errors, setErrors] = useState<FormErrors>({})
  const [formError, setFormError] = useState<string | null>(null)
  const [done, setDone] = useState(false)
  const dirty = JSON.stringify(values) !== JSON.stringify(initial)

  const save = useRpcMutation(editing ? (config.rpc.update ?? "none") : (config.rpc.create ?? "none"))

  usePreventRemove(dirty && !done, ({ data }) => {
    Alert.alert("Descartar alterações?", "As alterações serão perdidas.", [
      { text: "Continuar editando", style: "cancel" },
      { text: "Descartar", style: "destructive", onPress: () => navigation.dispatch(data.action) },
    ])
  })

  useEffect(() => {
    if (done) router.back()
  }, [done])

  const change = (key: string, value: unknown) => {
    const extra = config.fields.find((f) => f.key === key)?.onChangeSet
    setValues((v) => ({ ...v, [key]: value, ...extra?.(value, v) }))
    if (errors[key]) setErrors((e) => ({ ...e, [key]: undefined }))
  }

  const [running, setRunning] = useState<string | null>(null)
  const runAction = async (action: NonNullable<CrudConfig["formActions"]>[number]) => {
    setRunning(action.rpc)
    setFormError(null)
    try {
      await rpc(action.rpc, config.toBody?.(values, editing) ?? values)
      toast(action.success)
    } catch (error) {
      setFormError(errorMessage(error))
    } finally {
      setRunning(null)
    }
  }

  const submit = () => {
    const missing = Object.fromEntries(
      config.fields
        .filter((f) => f.required && (!f.only || (f.only === "edit") === editing) && (f.visible?.(values) ?? true))
        .filter((f) => {
          const v = values[f.key]
          return v === undefined || v === null || v === "" || (Array.isArray(v) && v.length === 0)
        })
        .map((f) => [f.key, "Campo obrigatório"])
    )
    if (Object.keys(missing).length) {
      setErrors(missing)
      return
    }
    setFormError(null)
    const raw = config.toBody?.(values, editing) ?? values
    const body = Object.fromEntries(Object.entries(raw).map(([k, v]) => [k, imageBodyValue(v)]))
    save.mutate(editing ? [item!.id, body] : [body], {
      onSuccess: (result) => {
        const next = config.afterSave?.(result)
        // Runs after the form closes; the list is refreshed again when it ends.
        if (next) {
          void rpcWithTimeout(next.timeoutMs, next.name, ...next.args)
            .then(() => toast(next.success))
            .catch((error) => toast(errorMessage(error), "error"))
            .finally(() => queryClient.invalidateQueries({ queryKey: ["rpc", moduleOf(next.name)] }))
        }
        toast(
          editing
            ? "Alterações salvas"
            : `${config.singular.charAt(0).toUpperCase()}${config.singular.slice(1)} cadastrado(a)`
        )
        setDone(true)
      },
      onError: (error) => {
        if (error instanceof ApiError && Object.keys(error.fieldErrors).length) {
          setErrors(Object.fromEntries(Object.entries(error.fieldErrors).map(([k, m]) => [k, m[0]])))
        }
        setFormError(errorMessage(error))
      },
    })
  }

  return (
    <View style={{ flex: 1 }}>
      <Stack.Screen
        options={{
          title: editing ? `Editar ${config.singular}` : `Novo(a) ${config.singular}`,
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
      <ScrollView
        contentContainerStyle={{ padding: spacing.lg, gap: spacing.lg, paddingBottom: insets.bottom + 120 }}
        keyboardShouldPersistTaps="handled"
        automaticallyAdjustKeyboardInsets
      >
        {formError ? <Banner tone="error" message={formError} /> : null}
        <EntityFields fields={config.fields} values={values} errors={errors} onChange={change} editing={editing} />
        {config.formActions?.map((action) => (
          <Button
            key={action.rpc}
            title={action.label}
            variant="secondary"
            icon="shield-checkmark-outline"
            loading={running === action.rpc}
            disabled={action.needs.some((key) => !values[key])}
            onPress={() => void runAction(action)}
          />
        ))}
        <Button
          title={editing ? "Salvar alterações" : "Cadastrar"}
          icon="checkmark"
          loading={save.isPending}
          onPress={submit}
        />
      </ScrollView>
    </View>
  )
}
