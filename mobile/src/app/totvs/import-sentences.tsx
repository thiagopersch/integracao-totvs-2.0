/** Filtros para backup › Importar sentenças padrões: writes a category's sentences into a TBC. */
import { Stack } from "expo-router"
import { useState } from "react"
import { Alert } from "react-native"

import { errorMessage } from "@/api/client"
import { rpcWithTimeout, useRpc } from "@/api/rpc"
import { useSession } from "@/auth/session"
import { PickerField } from "@/components/picker"
import { Banner, Button, EmptyState, ErrorState, Muted, Screen, SkeletonList } from "@/components/ui"

type Options = {
  tbcs: { id: string; name: string; client?: { name: string } | null }[]
  categories: { id: string; name: string }[]
}
type Result = { imported: number; failed: { code: string; error: string }[] }

export default function ImportSentencesScreen() {
  const { can } = useSession()
  const allowed = can("filters", "update")
  const options = useRpc<Options>("backups.importOptions", [], { enabled: allowed })
  const [tbcId, setTbcId] = useState("")
  const [categoryId, setCategoryId] = useState("")
  const [busy, setBusy] = useState(false)
  const [result, setResult] = useState<Result | null>(null)
  const title = <Stack.Screen options={{ title: "Importar sentenças" }} />

  const run = async () => {
    setBusy(true)
    setResult(null)
    try {
      setResult(await rpcWithTimeout<Result>(300_000, "backups.importSentences", tbcId, categoryId))
    } catch (error) {
      Alert.alert("Importar sentenças", errorMessage(error))
    } finally {
      setBusy(false)
    }
  }

  return (
    <Screen>
      {title}
      {!allowed ? (
        <EmptyState icon="lock-closed-outline" title="Sem permissão" message="Você não pode importar sentenças." />
      ) : options.isPending ? (
        <SkeletonList height={56} />
      ) : options.isError ? (
        <ErrorState message={errorMessage(options.error)} onRetry={() => void options.refetch()} />
      ) : (
        <>
          <Muted>
            Todas as sentenças padrões ativas da categoria selecionada serão gravadas no TOTVS RM através do TBC
            escolhido, usando o código do sistema e o código da sentença de cada uma.
          </Muted>
          <PickerField
            label="TBC"
            options={options.data.tbcs.map((t) => ({ id: t.id, name: [t.client?.name, t.name].filter(Boolean).join(" | ") }))}
            value={tbcId ? [tbcId] : []}
            onChange={(ids) => setTbcId(ids[0] ?? "")}
          />
          <PickerField
            label="Categoria"
            options={options.data.categories.map((c) => ({ id: c.id, name: c.name }))}
            value={categoryId ? [categoryId] : []}
            onChange={(ids) => setCategoryId(ids[0] ?? "")}
          />
          <Button
            title="Importar"
            icon="cloud-upload-outline"
            loading={busy}
            disabled={!tbcId || !categoryId}
            onPress={() =>
              Alert.alert("Importar sentenças?", "As sentenças serão gravadas no TOTVS RM do TBC escolhido.", [
                { text: "Cancelar", style: "cancel" },
                { text: "Importar", onPress: () => void run() },
              ])
            }
          />
          {result ? (
            <>
              <Banner
                tone={result.failed.length ? "warning" : "success"}
                message={`${result.imported} sentença(s) importada(s), ${result.failed.length} com erro.`}
              />
              {result.failed.map((f) => (
                <Muted key={f.code}>
                  {f.code}: {f.error}
                </Muted>
              ))}
            </>
          ) : null}
        </>
      )}
    </Screen>
  )
}
