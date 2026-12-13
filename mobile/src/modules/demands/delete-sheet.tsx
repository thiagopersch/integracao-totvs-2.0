/**
 * "Excluir Demanda(s)" of the web demands table: the confirmation, what the demands are linked to
 * (getDemandDeleteImpact — it all disappears with them) and, for a repeated demand, "Esta demanda" /
 * "Esta e as seguintes".
 */
import { useState } from "react"
import { View } from "react-native"

import { errorMessage } from "@/api/client"
import { useRpc } from "@/api/rpc"
import type { DemandDeleteImpact, SeriesScope } from "@/api/types"
import { SheetModal } from "@/components/sheet-modal"
import { Body, Card, Chip, FieldLabel, Muted, Row, SegmentedControl, Skeleton } from "@/components/ui"
import { spacing, useTheme } from "@/theme/theme"

export function DeleteDemandsSheet({
  visible,
  ids,
  recurring,
  loading,
  onClose,
  onConfirm,
}: {
  visible: boolean
  ids: string[]
  /** One demand of a series: asks which occurrences go. */
  recurring?: boolean
  loading?: boolean
  onClose: () => void
  onConfirm: (scope: SeriesScope) => void
}) {
  const [scope, setScope] = useState<SeriesScope>("this")
  const [wasVisible, setWasVisible] = useState(visible)
  if (visible !== wasVisible) {
    setWasVisible(visible)
    if (visible) setScope("this")
  }
  const single = ids.length === 1
  return (
    <SheetModal
      visible={visible}
      title={single ? "Excluir Demanda" : "Excluir Demandas"}
      onClose={onClose}
      onApply={() => onConfirm(scope)}
      applyLabel="Excluir"
      applyLoading={loading}
    >
      <Body>
        {single
          ? "Tem certeza que deseja excluir esta demanda? Ela deixará de aparecer em todos os vínculos abaixo e pode ser restaurada depois."
          : `Tem certeza que deseja excluir ${ids.length} demanda(s)? Elas deixarão de aparecer em todos os vínculos abaixo e podem ser restauradas depois.`}
      </Body>
      {visible && ids.length ? <DeleteImpact ids={ids} /> : null}
      {recurring && single ? (
        <Card style={{ gap: spacing.sm }}>
          <Body style={{ fontWeight: "600" }}>Esta demanda faz parte de uma repetição</Body>
          <SegmentedControl
            value={scope}
            onChange={setScope}
            options={[
              { value: "this", label: "Esta demanda" },
              { value: "following", label: "Esta e as seguintes" },
            ]}
          />
        </Card>
      ) : null}
    </SheetModal>
  )
}

function DeleteImpact({ ids }: { ids: string[] }) {
  const { colors } = useTheme()
  const query = useRpc<{ success: true; data: DemandDeleteImpact }>("demands.deleteImpact", [ids], { gcTime: 0 })
  if (query.isPending) return <Skeleton height={96} />
  if (query.isError || !query.data?.data) {
    return (
      <Muted style={{ color: colors.error }}>
        {query.error ? errorMessage(query.error) : "Não foi possível carregar os vínculos."}
      </Muted>
    )
  }
  const impact = query.data.data
  const groups: [string, DemandDeleteImpact["clients"]][] = [
    ["Cliente", impact.clients],
    ["Projeto", impact.projects],
    ["Tarefa de projeto", impact.projectTasks],
    ["Analistas", impact.analysts],
    ["Solicitantes", impact.requesters],
    ["Setores", impact.departments],
    ["Tipos", impact.demandTypes],
    ["Tags", impact.tags],
  ]
  const counts: [string, number][] = [
    ["Comentários", impact.commentCount],
    ["Anexos", impact.attachmentCount],
  ]
  const visibleGroups = groups.filter(([, items]) => items.length > 0)
  const visibleCounts = counts.filter(([, count]) => count > 0)
  if (!visibleGroups.length && !visibleCounts.length) return <Muted>Nenhum vínculo encontrado.</Muted>
  return (
    <Card style={{ gap: spacing.md }}>
      <Muted>
        {impact.demandCount > 1
          ? `As ${impact.demandCount} demandas estão vinculadas a:`
          : "Esta demanda está vinculada a:"}
      </Muted>
      {visibleGroups.map(([label, items]) => (
        <View key={label} style={{ gap: 6 }}>
          <FieldLabel label={label} />
          <Row wrap gap={6}>
            {items.map((item) => (
              <Chip key={item.id} label={item.name} color={item.color || undefined} />
            ))}
          </Row>
        </View>
      ))}
      {visibleCounts.map(([label, count]) => (
        <Row key={label} style={{ justifyContent: "space-between" }}>
          <FieldLabel label={label} />
          <Body>{count}</Body>
        </Row>
      ))}
    </Card>
  )
}
