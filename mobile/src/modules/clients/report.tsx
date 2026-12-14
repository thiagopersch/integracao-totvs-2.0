/**
 * "Relatório mensal" (components/clients/dashboard/report-dialog.tsx): month, sections, samples and
 * the code theme; the server renders it (preview, .docx, .html, markdown). The report holds client
 * data, so nothing is kept after the sheet closes.
 */
import * as Clipboard from "expo-clipboard"
import { useState } from "react"
import { View } from "react-native"

import { errorMessage } from "@/api/client"
import { useRpcMutation } from "@/api/rpc"
import { PickerField } from "@/components/picker"
import { SheetModal } from "@/components/sheet-modal"
import { useToast } from "@/components/toast"
import { Button, Chip, Muted, Row, SegmentedControl, SwitchRow } from "@/components/ui"
import { WebPreview } from "@/components/web-preview"
import { shareBase64, shareText, safeFileName } from "@/lib/files"
import { spacing } from "@/theme/theme"

import type { ClientAccess } from "./tabs"

type Section = "summary" | "errors" | "integrations" | "demands" | "contracts" | "finance"
const SECTION_LABELS: Record<Section, string> = {
  summary: "Resumo do mês",
  errors: "Erros da Rubeus",
  integrations: "Integrações e backups",
  demands: "Demandas",
  contracts: "Contrato",
  finance: "Financeiro",
}
type Rendered = { success: true; title: string; preview: string; html: string; markdown: string; docxBase64: string }

const MONTH_LABEL = new Intl.DateTimeFormat("pt-BR", { month: "long", year: "numeric", timeZone: "UTC" })

/** The last 12 months, newest first; the current one is still incomplete. */
function monthOptions() {
  const now = new Date()
  return Array.from({ length: 12 }, (_, i) => {
    const date = new Date(Date.UTC(now.getFullYear(), now.getMonth() - i, 1))
    return { value: date.toISOString().slice(0, 7), label: `${MONTH_LABEL.format(date)}${i === 0 ? " (parcial)" : ""}` }
  })
}

function allowedSections(access: ClientAccess): Section[] {
  const allowed: Record<Section, boolean> = {
    summary: true,
    errors: access.logs,
    integrations: access.integrations,
    demands: access.demands,
    contracts: access.contracts,
    finance: access.finance,
  }
  return (Object.keys(SECTION_LABELS) as Section[]).filter((s) => allowed[s])
}

const slugify = (text: string) =>
  text
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "")

export function ReportSheet({
  visible,
  onClose,
  clientId,
  clientName,
  access,
  branches,
  defaultBranchId,
}: {
  visible: boolean
  onClose: () => void
  clientId: string
  clientName: string
  access: ClientAccess
  branches: { id: string; name: string; color: string }[]
  defaultBranchId?: string
}) {
  const toast = useToast()
  const [months] = useState(monthOptions)
  const [month, setMonth] = useState(months[1].value)
  const available = allowedSections(access)
  // Finance goes to the reader only when asked for.
  const [sections, setSections] = useState<Section[]>(() => available.filter((s) => s !== "finance"))
  const [codeStyle, setCodeStyle] = useState<"claro" | "escuro">("claro")
  const [samples, setSamples] = useState(false)
  // Follows the header's filial until another is chosen here.
  const [branchChoice, setBranchChoice] = useState<string | null>(null)
  const branchId = branchChoice ?? defaultBranchId ?? "all"
  const [report, setReport] = useState<Rendered | null>(null)
  const generate = useRpcMutation<Rendered | { success: false; error: string }>("clients.report")
  const fileBase = safeFileName(`relatorio-${slugify(clientName) || "cliente"}-${month}`)

  const run = (style = codeStyle) =>
    generate.mutate([clientId, { month, sections, samples: samples && sections.includes("errors"), branchId: branchId === "all" ? undefined : branchId }, style], {
      onSuccess: (result) => (result.success ? setReport(result) : toast(result.error, "error")),
      onError: (error) => toast(errorMessage(error), "error"),
    })

  const close = () => {
    setReport(null)
    onClose()
  }

  return (
    <SheetModal visible={visible} title="Relatório mensal" onClose={close}>
      <View style={{ gap: spacing.lg }}>
        <Muted>{clientName}</Muted>
        <View style={{ gap: spacing.sm }}>
          <Muted>Tema dos blocos de código</Muted>
          <SegmentedControl
            value={codeStyle}
            onChange={(style) => {
              setCodeStyle(style)
              if (report) run(style)
            }}
            options={[
              { value: "claro", label: "Claro" },
              { value: "escuro", label: "Escuro" },
            ]}
          />
        </View>
        {report ? (
          <>
            <WebPreview html={report.preview} height={480} />
            <Button title="Opções" icon="arrow-back" variant="ghost" onPress={() => setReport(null)} />
            <Button
              title="Baixar .docx"
              icon="document-outline"
              onPress={() =>
                void shareBase64(report.docxBase64, `${fileBase}.docx`).catch((e) => toast(errorMessage(e), "error"))
              }
            />
            <Button
              title="Baixar .html"
              icon="code-slash-outline"
              variant="secondary"
              onPress={() =>
                void shareText(report.html, `${fileBase}.html`).catch((e) => toast(errorMessage(e), "error"))
              }
            />
            <Button
              title="Copiar texto"
              icon="copy-outline"
              variant="secondary"
              onPress={async () => {
                await Clipboard.setStringAsync(report.markdown)
                toast("Relatório copiado")
              }}
            />
          </>
        ) : (
          <>
            {branches.length > 0 ? (
              <PickerField
                label="Filial"
                options={[{ id: "all", name: "Todas as filiais" }, ...branches]}
                value={[branchId]}
                onChange={(v) => setBranchChoice(v[0] ?? "all")}
              />
            ) : null}
            <View style={{ gap: spacing.sm }}>
              <Muted>Mês</Muted>
              <Row wrap gap={spacing.sm}>
                {months.map((m) => (
                  <Chip key={m.value} label={m.label} selected={month === m.value} onPress={() => setMonth(m.value)} />
                ))}
              </Row>
            </View>
            <View style={{ gap: spacing.sm }}>
              <Muted>Seções</Muted>
              {available.map((section) => (
                <SwitchRow
                  key={section}
                  label={SECTION_LABELS[section]}
                  value={sections.includes(section)}
                  onChange={(on) => setSections((cur) => (on ? [...cur, section] : cur.filter((s) => s !== section)))}
                />
              ))}
            </View>
            {access.logs ? (
              <SwitchRow
                label="Incluir até 3 amostras de retorno dos erros"
                description="Dados pessoais são ocultados automaticamente; revise antes de enviar."
                value={samples && sections.includes("errors")}
                onChange={setSamples}
              />
            ) : null}
            <Button
              title="Gerar relatório"
              loading={generate.isPending}
              disabled={!sections.length}
              onPress={() => run()}
            />
          </>
        )}
      </View>
    </SheetModal>
  )
}
