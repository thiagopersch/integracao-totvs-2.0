"use client"

// "Relatório mensal": choose the month, the sections and the code theme, then preview and export.

import { useMemo, useState } from "react"
import ToggleButton from "@mui/material/ToggleButton"
import ToggleButtonGroup from "@mui/material/ToggleButtonGroup"
import { ArrowLeft, ClipboardCopy, FileCode, FileText, Loader2 } from "lucide-react"
import { generateClientReport } from "@/actions/client-report"
import { DocPreviewHtml } from "@/components/ps-docs/doc-preview-html"
import { Button } from "@/components/ui/button"
import { DocxDownloadButton } from "@/components/shared/docx-download-button"
import { Card, CardContent } from "@/components/ui/card"
import { Checkbox } from "@/components/ui/checkbox"
import {
  Dialog,
  DialogBody,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog"
import { Field, FieldLabel } from "@/components/ui/field"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { appDayKey } from "@/lib/app-time"
import {
  clientReportToMarkdown,
  renderClientReportFragment,
  renderClientReportStandaloneHtml,
} from "@/lib/client-report/render"
import {
  REPORT_SECTIONS,
  REPORT_SECTION_LABELS,
  type ClientReport,
  type ReportSectionId,
} from "@/lib/client-report/types"
import { copyForGoogleDocs } from "@/lib/ps-docs/copy-for-docs"
import { downloadBlob, slugify } from "@/lib/ps-docs/download-utils"
import { DEFAULT_STYLE, type CodeStyle } from "@/lib/ps-docs/types"
import { toast } from "@/lib/toast"
import type { ClientDashboardAccess } from "@/components/clients/dashboard/tabs"

const MONTH_LABEL = new Intl.DateTimeFormat("pt-BR", { month: "long", year: "numeric", timeZone: "UTC" })

/** The last 12 months, newest first; the current one is still incomplete. */
function monthOptions() {
  const [year, month] = appDayKey(new Date()).split("-").map(Number)
  return Array.from({ length: 12 }, (_, i) => {
    const date = new Date(Date.UTC(year, month - 1 - i, 1))
    return { value: date.toISOString().slice(0, 7), label: `${MONTH_LABEL.format(date)}${i === 0 ? " (parcial)" : ""}` }
  })
}

function allowedSections(access: ClientDashboardAccess): ReportSectionId[] {
  const allowed: Record<ReportSectionId, boolean> = {
    summary: true,
    errors: access.logs,
    integrations: access.integrations,
    demands: access.demands,
    contracts: access.contracts,
    finance: access.finance,
  }
  return REPORT_SECTIONS.filter((section) => allowed[section])
}

export function ReportButton({
  clientId,
  clientName,
  access,
  branches,
  defaultBranchId,
}: {
  clientId: string
  clientName: string
  access: ClientDashboardAccess
  branches: { id: string; name: string }[]
  /** Filial picked on the dashboard ("" = all). */
  defaultBranchId: string
}) {
  const [branchId, setBranchId] = useState("")
  const branchItems = [
    { value: "all", label: "Todas as filiais" },
    ...branches.map((b) => ({ value: b.id, label: b.name })),
  ]
  const [open, setOpen] = useState(false)
  const [months] = useState(monthOptions)
  const [month, setMonth] = useState(months[1].value)
  const available = allowedSections(access)
  // Finance goes to the reader only when asked for.
  const [sections, setSections] = useState<ReportSectionId[]>(() => available.filter((s) => s !== "finance"))
  const [codeStyle, setCodeStyle] = useState<CodeStyle>("claro")
  const [samples, setSamples] = useState(false)
  const [loading, setLoading] = useState(false)
  const [report, setReport] = useState<ClientReport | null>(null)

  const previewHtml = useMemo(
    () => (report ? renderClientReportFragment(report, DEFAULT_STYLE, codeStyle) : ""),
    [report, codeStyle]
  )
  const fileBase = `relatorio-${slugify(clientName) || "cliente"}-${month}`

  async function generate() {
    setLoading(true)
    try {
      const result = await generateClientReport(clientId, { month, sections, samples, branchId: branchId || undefined })
      if (result.success) setReport(result.report)
      else toast.error(result.error)
    } catch {
      toast.error("Não foi possível gerar o relatório")
    } finally {
      setLoading(false)
    }
  }

  async function downloadDocx() {
    if (!report) return
    const { buildClientReportDocx } = await import("@/lib/client-report/export-docx")
    downloadBlob(await buildClientReportDocx(report, DEFAULT_STYLE, codeStyle), `${fileBase}.docx`)
  }

  function toggle(section: ReportSectionId, checked: boolean) {
    setSections((current) => (checked ? [...current, section] : current.filter((s) => s !== section)))
  }

  const themeToggle = (
    <div className="space-y-1">
      <p className="text-sm font-medium">Tema dos blocos de código</p>
      <ToggleButtonGroup
        exclusive
        size="small"
        color="primary"
        value={codeStyle}
        onChange={(_e, v: CodeStyle | null) => v && setCodeStyle(v)}
        aria-label="Tema dos blocos de código"
      >
        <ToggleButton value="claro">Claro</ToggleButton>
        <ToggleButton value="escuro">Escuro</ToggleButton>
      </ToggleButtonGroup>
    </div>
  )

  return (
    <>
      <Button
        variant="outline"
        size="sm"
        onClick={() => {
          setBranchId(defaultBranchId)
          setOpen(true)
        }}
      >
        <FileText className="mr-2 h-4 w-4" /> Relatório mensal
      </Button>
      <Dialog
        open={open}
        dirty={false}
        onOpenChange={(next) => {
          setOpen(next)
          // The report holds client data: it is not kept after the window closes.
          if (!next) setReport(null)
        }}
      >
        <DialogContent size={report ? "lg" : "md"}>
          <DialogHeader>
            <DialogTitle>Relatório mensal</DialogTitle>
            <DialogDescription>{clientName}</DialogDescription>
          </DialogHeader>
          <DialogBody className="space-y-4">
            {report && themeToggle}
            {report ? (
              <Card className={DEFAULT_STYLE.followAppTheme ? undefined : "doc-preview-light"}>
                <CardContent className="pt-6">
                  <DocPreviewHtml html={previewHtml} />
                </CardContent>
              </Card>
            ) : (
              <>
                <Field>
                  <FieldLabel>Mês</FieldLabel>
                  <Select items={months} value={month} onValueChange={(v) => v && setMonth(v)}>
                    <SelectTrigger className="w-full">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      {months.map((m) => (
                        <SelectItem key={m.value} value={m.value}>
                          {m.label}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </Field>
                {branches.length > 0 && (
                  <Field>
                    <FieldLabel>Filial</FieldLabel>
                    <Select
                      items={branchItems}
                      value={branchId || "all"}
                      onValueChange={(v) => v && setBranchId(v === "all" ? "" : v)}
                    >
                      <SelectTrigger className="w-full">
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        {branchItems.map((b) => (
                          <SelectItem key={b.value} value={b.value}>
                            {b.label}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </Field>
                )}
                <fieldset className="space-y-1">
                  <legend className="text-sm font-medium">Seções</legend>
                  {available.map((section) => (
                    <label key={section} className="flex items-center gap-2 text-sm">
                      <Checkbox
                        checked={sections.includes(section)}
                        onCheckedChange={(checked) => toggle(section, checked)}
                      />
                      {REPORT_SECTION_LABELS[section]}
                    </label>
                  ))}
                </fieldset>
                {access.logs && (
                  <label className="flex items-start gap-2 text-sm">
                    <Checkbox
                      checked={samples && sections.includes("errors")}
                      disabled={!sections.includes("errors")}
                      onCheckedChange={setSamples}
                    />
                    <span>
                      Incluir até 3 amostras de retorno dos erros
                      <span className="block text-xs text-muted-foreground">
                        Dados pessoais são ocultados automaticamente; revise antes de enviar.
                      </span>
                    </span>
                  </label>
                )}
              </>
            )}
            {!report && themeToggle}
          </DialogBody>
          <DialogFooter>
            {report ? (
              <>
                <Button variant="ghost" size="sm" onClick={() => setReport(null)}>
                  <ArrowLeft className="mr-2 h-4 w-4" /> Opções
                </Button>
                <DocxDownloadButton onDownload={downloadDocx} />
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() =>
                    downloadBlob(
                      new Blob([renderClientReportStandaloneHtml(report, DEFAULT_STYLE, codeStyle)], {
                        type: "text/html",
                      }),
                      `${fileBase}.html`
                    )
                  }
                >
                  <FileCode className="mr-2 h-4 w-4" /> Baixar .html
                </Button>
                <Button size="sm" onClick={() => void copyForGoogleDocs(previewHtml, clientReportToMarkdown(report))}>
                  <ClipboardCopy className="mr-2 h-4 w-4" /> Copiar para Google Docs
                </Button>
              </>
            ) : (
              <Button onClick={() => void generate()} disabled={loading || !sections.length}>
                {loading && <Loader2 className="mr-2 h-4 w-4 animate-spin" />} Gerar relatório
              </Button>
            )}
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  )
}
