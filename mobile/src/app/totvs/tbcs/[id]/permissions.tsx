/** TBCs › Validação de permissões (web components/tbc-permissions). */
import { Stack, useLocalSearchParams } from "expo-router"
import { useState } from "react"
import { View } from "react-native"

import { errorMessage } from "@/api/client"
import { useRpc } from "@/api/rpc"
import { useSession } from "@/auth/session"
import { PickerField } from "@/components/picker"
import { EmptyState, ErrorState, Muted, Screen, SegmentedControl, SkeletonList } from "@/components/ui"
import { DataserversTab } from "@/modules/tbc/permission-dataservers"
import { ProfilesTab } from "@/modules/tbc/permission-profiles"
import type { PermissionScreen } from "@/modules/tbc/permission-types"
import { spacing } from "@/theme/theme"

export default function PermissionsScreen() {
  const { id } = useLocalSearchParams<{ id: string }>()
  const { can } = useSession()
  const allowed = can("tbc_permissions", "read")
  const query = useRpc<PermissionScreen>("permissions.screen", [id], { enabled: allowed })
  const [modelKey, setModelKey] = useState("")
  const [tab, setTab] = useState("profiles")
  const title = <Stack.Screen options={{ title: "Permissões" }} />

  if (!allowed) {
    return (
      <Screen>
        {title}
        <EmptyState icon="lock-closed-outline" title="Sem permissão" message="Você não tem acesso à validação de permissões." />
      </Screen>
    )
  }
  if (query.isPending) {
    return (
      <Screen>
        {title}
        <SkeletonList height={64} />
      </Screen>
    )
  }
  if (query.isError) {
    return (
      <Screen>
        {title}
        <ErrorState message={errorMessage(query.error)} onRetry={() => void query.refetch()} />
      </Screen>
    )
  }
  const screen = query.data
  const model = screen.models.find((m) => m.key === modelKey) ?? screen.models[0]

  return (
    <Screen>
      {title}
      <Muted>{screen.tbc.name}</Muted>
      {screen.models.length > 1 ? (
        <PickerField
          label="Modelo"
          options={screen.models.map((m) => ({ id: m.key, name: m.label }))}
          value={[model.key]}
          onChange={(ids) => setModelKey(ids[0] ?? "")}
        />
      ) : null}
      <SegmentedControl
        value={tab}
        onChange={setTab}
        options={[
          { value: "profiles", label: "Perfis e menus" },
          { value: "dataservers", label: `Data Servers (${model.dataservers.length})` },
        ]}
      />
      {/* Both stay mounted so switching tabs keeps what was already checked (as on the web). */}
      <View style={{ gap: spacing.md, display: tab === "profiles" ? "flex" : "none" }}>
        <ProfilesTab key={model.key} screen={screen} model={model} />
      </View>
      <View style={{ gap: spacing.md, display: tab === "dataservers" ? "flex" : "none" }}>
        <DataserversTab key={model.key} tbcId={screen.tbc.id} model={model} />
      </View>
    </Screen>
  )
}
