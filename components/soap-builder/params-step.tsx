"use client"

import { CircleCheck, CircleX, Loader2, Search, Table2 } from "lucide-react"
import { SoapPrimaryKeyFields } from "@/components/shared/soap-primary-key-fields"
import { PrimaryKeyInputs } from "@/components/tbc-checklist/primary-key-inputs"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Field, FieldLabel } from "@/components/ui/field"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip"
import { isSendableField, type SchemaTable } from "@/utils/soap-schema"
import { setXmlLeafValue, type getProcessPrimaryKey } from "@/utils/xml-fields"
import type { EndpointType } from "./types"

type ParamsStepProps = {
  selectedType: EndpointType | undefined
  selectedTbcId: string
  selectedSistemaCode: string
  xmlContent: string
  isConsultaSqlMethod: boolean
  isConsultaSqlContextoMethod: boolean
  isReadViewMethod: boolean
  isDataserverPkMethod: boolean
  isXmlParamMethod: boolean
  sqlCodColigada: string
  sqlCodSentenca: string
  sqlParameters: string
  sqlContext: string
  handleSqlFieldChange: (field: "codColigada" | "codSentenca" | "parameters" | "context", value: string) => void
  handleSearchSentence: () => void
  sentenceLookupLoading: boolean
  sentenceFound: boolean | null
  sentenceParams: string[]
  sentenceParamValues: Record<string, string>
  handleSentenceParamValueChange: (param: string, value: string) => void
  guidedParamsLoading: boolean
  guidedParamsPending: boolean
  dataserverSchemaTables: SchemaTable[] | null
  primaryKeyFields: { name: string; caption: string }[]
  primaryKeyValues: Record<string, string>
  handlePrimaryKeyValueChange: (field: string, value: string) => void
  readViewPkValues: Record<string, string>
  handleReadViewPkChange: (values: Record<string, string>) => void
  recordKeyTables: SchemaTable[]
  recordValues: Record<string, Record<string, string>>
  handleRecordValueChange: (table: string, field: string, value: string) => void
  processKey: ReturnType<typeof getProcessPrimaryKey>
  hasProcessFields: boolean
  setRequestXml: (xml: string) => void
  schemaFailed: boolean
  onRetrySchema: () => void
}

export function ParamsStep({ selectedType, selectedTbcId, selectedSistemaCode, xmlContent, isConsultaSqlMethod, isConsultaSqlContextoMethod, isReadViewMethod, isDataserverPkMethod, isXmlParamMethod, sqlCodColigada, sqlCodSentenca, sqlParameters, sqlContext, handleSqlFieldChange, handleSearchSentence, sentenceLookupLoading, sentenceFound, sentenceParams, sentenceParamValues, handleSentenceParamValueChange, guidedParamsLoading, guidedParamsPending, dataserverSchemaTables, primaryKeyFields, primaryKeyValues, handlePrimaryKeyValueChange, readViewPkValues, handleReadViewPkChange, recordKeyTables, recordValues, handleRecordValueChange, processKey, hasProcessFields, setRequestXml, schemaFailed, onRetrySchema }: ParamsStepProps) {
  return (
    <fieldset className="space-y-3 rounded-xl border p-3">
      <legend className="px-1 text-sm font-medium text-muted-foreground">3. Parâmetros do método</legend>

      {isConsultaSqlMethod && (
        <div className="space-y-3">
          <div className="grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-4">
            <div className="space-y-2">
              <Label>
                Coligada da sentença <span className="text-destructive">*</span>
              </Label>
              <Input
                type="number"
                value={sqlCodColigada}
                onChange={(e) => handleSqlFieldChange("codColigada", e.target.value)}
                className="w-full"
                required
              />
            </div>
            <div className="space-y-2">
              <Label>
                Código da sentença <span className="text-destructive">*</span>
              </Label>
              <Input
                value={sqlCodSentenca}
                onChange={(e) => handleSqlFieldChange("codSentenca", e.target.value)}
                className="w-full"
                required
              />
            </div>
            <div className="space-y-2">
              <Label className="text-xs text-muted-foreground">
                Código do sistema (Sistema TOTVS) <span className="text-destructive">*</span>
              </Label>
              <Input value={selectedSistemaCode} readOnly required className="w-full" />
            </div>
            {isConsultaSqlContextoMethod && (
              <Field>
                <FieldLabel>Contexto (ex.: CODCOLIGADA=1)</FieldLabel>
                <Input
                  value={sqlContext}
                  onChange={(e) => handleSqlFieldChange("context", e.target.value)}
                  className="w-full"
                />
              </Field>
            )}
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={handleSearchSentence}
              disabled={
                sentenceLookupLoading ||
                !sqlCodColigada.trim() ||
                !sqlCodSentenca.trim() ||
                !selectedSistemaCode ||
                !selectedTbcId
              }
            >
              {sentenceLookupLoading ? (
                <Loader2 className="h-4 w-4 mr-2 animate-spin" />
              ) : (
                <Search className="h-4 w-4 mr-2" />
              )}
              Buscar sentença
            </Button>
            {sentenceFound === true && (
              <span className="flex items-center gap-1 text-xs text-emerald-600 dark:text-emerald-500">
                <CircleCheck className="h-3.5 w-3.5" />
                Sentença encontrada
                {sentenceParams.length > 0
                  ? ` — ${sentenceParams.length} parâmetro(s) identificado(s)`
                  : " — sem parâmetros"}
              </span>
            )}
            {sentenceFound === false && (
              <span className="flex items-center gap-1 text-xs text-destructive">
                <CircleX className="h-3.5 w-3.5" />
                Sentença não encontrada
              </span>
            )}
          </div>

          {sentenceFound === true && sentenceParams.length > 0 ? (
            <div className="space-y-2">
              <Label>Parâmetros da sentença</Label>
              <div className="grid grid-cols-1 gap-4 md:grid-cols-3 lg:grid-cols-4">
                {sentenceParams.map((param) => (
                  <div key={param} className="space-y-2">
                    <Label className="text-xs text-muted-foreground">
                      {param} <span className="text-destructive">*</span>
                    </Label>
                    <Input
                      value={sentenceParamValues[param] ?? ""}
                      onChange={(e) => handleSentenceParamValueChange(param, e.target.value)}
                      className="w-full"
                      required
                    />
                  </div>
                ))}
              </div>
              <p className="text-xs text-muted-foreground">
                Todos os parâmetros identificados na sentença devem ser preenchidos para executar.
              </p>
            </div>
          ) : sentenceFound === true ? (
            <p className="text-sm text-muted-foreground">Esta sentença não possui parâmetros.</p>
          ) : (
            <Field>
              <FieldLabel>
                Parâmetros (ex.: CODUSUARIO=MESTRE — múltiplos separados por &quot;;&quot;)
              </FieldLabel>
              <Input
                value={sqlParameters}
                onChange={(e) => handleSqlFieldChange("parameters", e.target.value)}
                className="w-full"
              />
              <p className="text-xs text-muted-foreground">
                Ou use &quot;Buscar sentença&quot; acima para identificar os parâmetros automaticamente.
              </p>
            </Field>
          )}
          {!selectedSistemaCode && (
            <p className="text-xs text-muted-foreground">
              Selecione o Sistema TOTVS acima para preencher o codSistema automaticamente.
            </p>
          )}
        </div>
      )}

      {isReadViewMethod && (
        <div className="space-y-2">
          <div className="flex flex-wrap items-center gap-2">
            <Label className="mb-0">Tabela(s) do dataserver</Label>
            {guidedParamsLoading ? (
              <span className="flex items-center gap-1.5 text-xs text-muted-foreground">
                <Loader2 className="h-3 w-3 animate-spin" /> Identificando...
              </span>
            ) : dataserverSchemaTables && dataserverSchemaTables.length ? (
              dataserverSchemaTables.map((table) => (
                <Tooltip key={table.name}>
                  <TooltipTrigger
                    render={
                      <Badge variant="outline" className="cursor-default font-mono text-xs">
                        <Table2 className="h-3 w-3 mr-1" />
                        {table.name}
                      </Badge>
                    }
                  />
                  <TooltipContent className="max-w-xs">
                    {table.fields.length
                      ? `Campos: ${table.fields.map((f) => f.name).join(", ")}`
                      : "Sem campos"}
                  </TooltipContent>
                </Tooltip>
              ))
            ) : (
              <span className="text-xs text-muted-foreground">
                Selecione o dataserver e o TBC para identificar automaticamente.
              </span>
            )}
          </div>
          {guidedParamsPending && !guidedParamsLoading ? (
            <p className="text-sm text-muted-foreground">
              Preencha o contexto e selecione o dataserver e o TBC para carregar a chave primária.
            </p>
          ) : (
            !guidedParamsLoading && (
              <div className="space-y-2">
                <Label>Filtro pela chave primária (preencha apenas os campos desejados)</Label>
                <div className="grid grid-cols-1 gap-4 md:grid-cols-3 lg:grid-cols-4 [&>div]:contents">
                  <PrimaryKeyInputs
                    fields={primaryKeyFields}
                    values={readViewPkValues}
                    onChange={handleReadViewPkChange}
                  />
                </div>
              </div>
            )
          )}
        </div>
      )}

      {isDataserverPkMethod &&
        (guidedParamsLoading ? (
          <p className="flex items-center gap-2 text-sm text-muted-foreground">
            <Loader2 className="h-4 w-4 animate-spin" /> Carregando chave primária do dataserver...
          </p>
        ) : primaryKeyFields.length ? (
          <div className="space-y-2">
            <Label>Chave primária</Label>
            <div className="grid grid-cols-1 gap-4 md:grid-cols-3 lg:grid-cols-4">
              {primaryKeyFields.map((field) => (
                <div key={field.name} className="space-y-2">
                  <Label className="text-xs text-muted-foreground">
                    {field.caption || field.name} ({field.name})
                  </Label>
                  <Input
                    value={primaryKeyValues[field.name] ?? ""}
                    onChange={(e) => handlePrimaryKeyValueChange(field.name, e.target.value)}
                    className="w-full"
                  />
                </div>
              ))}
            </div>
          </div>
        ) : (
          <p className="text-sm text-muted-foreground">
            {guidedParamsPending
              ? "Preencha o contexto e selecione o dataserver e o TBC para carregar a chave primária."
              : "Este Data Server não declara chave primária no schema."}
          </p>
        ))}

      {isXmlParamMethod && (
        <p className="flex items-center gap-2 text-sm text-muted-foreground">
          {guidedParamsLoading ? (
            <>
              <Loader2 className="h-4 w-4 animate-spin" /> Carregando estrutura de campos...
            </>
          ) : guidedParamsPending ? (
            "Selecione a entidade e o TBC para carregar a estrutura automaticamente."
          ) : (
            'Estrutura carregada — preencha os valores na aba "Campos" do card Resposta.'
          )}
        </p>
      )}

      {recordKeyTables.map((table) => (
        <SoapPrimaryKeyFields
          key={table.name}
          title={`Chave primária — ${table.name}`}
          fields={table.fields
            .filter((f) => f.isPrimaryKey && isSendableField(f))
            .map((f) => ({
              key: `${table.name}.${f.name}`,
              label: f.caption && f.caption !== f.name ? `${f.caption} (${f.name})` : f.name,
              value: recordValues[table.name]?.[f.name] ?? "",
              onChange: (value) => handleRecordValueChange(table.name, f.name, value),
            }))}
        />
      ))}
      {recordKeyTables.length === 0 &&
        isXmlParamMethod &&
        selectedType?.type === "dataserver" &&
        !guidedParamsPending && (
          <p className="text-sm text-muted-foreground">
            Este Data Server não declara chave primária no schema.
          </p>
        )}

      {processKey ? (
        <div className="space-y-2">
          <SoapPrimaryKeyFields
            title={processKey.tableName ? `Chave primária — ${processKey.tableName}` : "Chave primária"}
            fields={processKey.fields.map(({ name, value, path }) => ({
              key: name,
              label: name,
              value,
              disabled: !path,
              onChange: (next) => path && setRequestXml(setXmlLeafValue(xmlContent, path, next)),
            }))}
          />
          {processKey.fields.some((f) => !f.path) && (
            <p className="text-xs text-muted-foreground">
              O processo declara a chave, mas o modelo não traz onde gravar o valor — informe em &quot;Ver
              requisição&quot;.
            </p>
          )}
        </div>
      ) : (
        hasProcessFields && (
          <p className="text-sm text-muted-foreground">Este processo não declara chave primária.</p>
        )
      )}

      {schemaFailed && (
        <Button type="button" variant="outline" size="sm" onClick={onRetrySchema}>
          Tentar carregar a estrutura novamente
        </Button>
      )}
    </fieldset>
  )
}
