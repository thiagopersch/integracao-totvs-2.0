"use client"

import { FileSpreadsheet, ListChecks, Loader2, Table2, Terminal, TriangleAlert } from "lucide-react"
import { CodeEditor } from "@/components/shared/code-editor"
import { PendingRegion } from "@/components/shared/pending-region"
import { SoapDataTableView } from "@/components/shared/soap-data-table-view"
import { SchemaRecordFields, XmlLeafFields } from "@/components/shared/soap-request-fields"
import { SoapSchemaView } from "@/components/shared/soap-schema-view"
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import { ScrollArea } from "@/components/ui/scroll-area"
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table"
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs"
import { tablesAsSheet } from "@/lib/soap-curl"
import { exportRowsAsXlsx } from "@/lib/table-export"
import { formatDuration } from "@/utils/format"
import type { DataTable, SchemaTable } from "@/utils/soap-schema"
import { safeFormatXmlDeep } from "@/utils/xml"
import type { EndpointType, SoapStoreState } from "./types"

function renderTable(jsonData: Record<string, unknown> | null, emptyMessage: string) {
  if (!jsonData || typeof jsonData !== "object")
    return <p className="text-muted-foreground text-sm p-4">{emptyMessage}</p>
  const entries = Object.entries(jsonData)
  if (entries.length === 0) return <p className="text-muted-foreground text-sm p-4">{emptyMessage}</p>

  const firstValue = entries[0][1]
  if (Array.isArray(firstValue)) {
    if (firstValue.length === 0) return <p className="text-muted-foreground text-sm p-4">{emptyMessage}</p>
    const columns = Object.keys(firstValue[0] || {})
    return (
      <Table>
        <TableHeader>
          <TableRow>
            {columns.map((col) => (
              <TableHead key={col}>{col}</TableHead>
            ))}
          </TableRow>
        </TableHeader>
        <TableBody>
          {(firstValue as Record<string, unknown>[]).map((row, i) => (
            <TableRow key={i}>
              {columns.map((col) => (
                <TableCell key={col}>{String(row[col] ?? "")}</TableCell>
              ))}
            </TableRow>
          ))}
        </TableBody>
      </Table>
    )
  }

  return (
    <Table>
      <TableBody>
        {entries.map(([key, value]) => (
          <TableRow key={key}>
            <TableHead className="w-1/3">{key}</TableHead>
            <TableCell>{String(value ?? "")}</TableCell>
          </TableRow>
        ))}
      </TableBody>
    </Table>
  )
}

type ResponseCardProps = {
  loading: boolean
  response: SoapStoreState["response"]
  error: string | null
  responseTab: string
  setResponseTab: (tab: string) => void
  responseVersion: number
  noDataWarning: string | null
  schemaTables: SchemaTable[] | null
  schemaSourceType: "dataserver" | "process" | null
  dataTables: DataTable[] | null
  copyAsCurl: () => void
  isXmlParamMethod: boolean
  guidedParamsLoading: boolean
  guidedParamsPending: boolean
  selectedType: EndpointType | undefined
  selectedDataserverCode: string
  dataserverSchemaTables: SchemaTable[] | null
  recordValues: Record<string, Record<string, string>>
  handleRecordValueChange: (table: string, field: string, value: string) => void
  xmlContent: string
  setRequestXml: (xml: string) => void
}

export function ResponseCard({ loading, response, error, responseTab, setResponseTab, responseVersion, noDataWarning, schemaTables, schemaSourceType, dataTables, copyAsCurl, isXmlParamMethod, guidedParamsLoading, guidedParamsPending, selectedType, selectedDataserverCode, dataserverSchemaTables, recordValues, handleRecordValueChange, xmlContent, setRequestXml }: ResponseCardProps) {
  return (
    <PendingRegion pending={loading}>
      <Card>
        <CardHeader className="py-3">
          <CardTitle className="text-sm flex items-center justify-between">
            <span>Resposta</span>
            {response && (
              <div className="flex items-center gap-2">
                {!!dataTables?.some((t) => t.rows.length) && (
                  <Button type="button" variant="outline" size="sm" onClick={() => void exportRowsAsXlsx(tablesAsSheet(dataTables), "resposta-soap", { autoWidth: true, autoFilter: true })}>
                    <FileSpreadsheet className="h-4 w-4 mr-1" /> Excel
                  </Button>
                )}
                <Button type="button" variant="outline" size="sm" onClick={copyAsCurl} title="Sem usuário e senha">
                  <Terminal className="h-4 w-4 mr-1" /> Copiar cURL
                </Button>
                <Badge variant="outline">{formatDuration(response.duration)}</Badge>
                <Badge variant={response.status < 400 ? "default" : "destructive"}>{response.status}</Badge>
              </div>
            )}
          </CardTitle>
        </CardHeader>
        <CardContent>
          {noDataWarning && (
            <Alert variant="destructive" className="mb-3">
              <TriangleAlert />
              <AlertTitle>Nenhum dado retornado</AlertTitle>
              <AlertDescription>{noDataWarning}</AlertDescription>
            </Alert>
          )}
          <Tabs value={responseTab} onValueChange={setResponseTab}>
            <TabsList className="mb-2">
              {isXmlParamMethod && (
                <TabsTrigger value="fields">
                  <ListChecks className="h-3 w-3 mr-1" /> Campos
                </TabsTrigger>
              )}
              <TabsTrigger value="xml">XML</TabsTrigger>
              <TabsTrigger value="json">JSON</TabsTrigger>
              <TabsTrigger value="raw">Raw</TabsTrigger>
              <TabsTrigger value="table">
                <Table2 className="h-3 w-3 mr-1" /> Tabela
              </TabsTrigger>
            </TabsList>
            {isXmlParamMethod && (
              <TabsContent value="fields" className="m-0">
                {guidedParamsLoading ? (
                  <p className="flex items-center gap-2 p-4 text-sm text-muted-foreground">
                    <Loader2 className="h-4 w-4 animate-spin" /> Carregando estrutura de campos...
                  </p>
                ) : guidedParamsPending ? (
                  <p className="p-4 text-sm text-muted-foreground">
                    Selecione a entidade e o TBC para carregar a estrutura automaticamente.
                  </p>
                ) : selectedType?.type === "dataserver" ? (
                  <SchemaRecordFields
                    dataserverCode={selectedDataserverCode}
                    tables={dataserverSchemaTables ?? []}
                    values={recordValues}
                    onChange={handleRecordValueChange}
                  />
                ) : (
                  <XmlLeafFields xml={xmlContent} onChange={setRequestXml} />
                )}
              </TabsContent>
            )}
            <TabsContent value="xml" className="m-0">
              {response ? (
                <CodeEditor
                  value={safeFormatXmlDeep(response.xmlResponse)}
                  language="xml"
                  readOnly
                  theme="dark"
                  resetKey={responseVersion}
                  minHeight="400px"
                />
              ) : error ? (
                <pre className="text-xs font-mono text-destructive whitespace-pre-wrap p-3">{error}</pre>
              ) : (
                <p className="text-muted-foreground text-sm p-4">Execute uma chamada para ver a resposta</p>
              )}
            </TabsContent>
            <TabsContent value="json" className="m-0">
              {response ? (
                <CodeEditor
                  value={JSON.stringify(response.jsonResponse, null, 2)}
                  language="json"
                  readOnly
                  theme="dark"
                  resetKey={responseVersion}
                  minHeight="400px"
                />
              ) : (
                <p className="text-muted-foreground text-sm p-4">Execute uma chamada para ver a resposta</p>
              )}
            </TabsContent>
            <TabsContent value="raw" className="m-0">
              <ScrollArea className="h-[400px] rounded-lg border border-input p-4">
                {response ? (
                  <pre className="text-xs font-mono whitespace-pre-wrap">{response.xmlResponse}</pre>
                ) : (
                  <p className="text-muted-foreground text-sm">Execute uma chamada para ver a resposta raw</p>
                )}
              </ScrollArea>
            </TabsContent>
            <TabsContent value="table" className="m-0">
              <ScrollArea
                className={
                  schemaTables || dataTables
                    ? "h-[600px] rounded-lg border border-input p-3"
                    : "h-[400px] rounded-lg border border-input"
                }
              >
                {response && schemaTables ? (
                  <SoapSchemaView tables={schemaTables} showPrimaryKey={schemaSourceType === "dataserver"} />
                ) : response && dataTables ? (
                  <SoapDataTableView tables={dataTables} />
                ) : response ? (
                  <div>{renderTable(response.jsonResponse, "Sem dados tabulares")}</div>
                ) : (
                  <p className="text-muted-foreground text-sm p-4">Execute uma chamada para ver os dados em tabela</p>
                )}
              </ScrollArea>
            </TabsContent>
          </Tabs>
        </CardContent>
      </Card>
    </PendingRegion>
  )
}
