/** The "Resposta" card: XML, JSON and table views of an executed call. */
import { useState } from "react"
import { ScrollView, View } from "react-native"

import { CodeField } from "@/components/code-field"
import { Badge, Banner, Button, Card, Chip, Muted, Row, SectionTitle } from "@/components/ui"
import { shareText } from "@/lib/files"
import { Collapsible } from "@/modules/tbc/results"
import { spacing } from "@/theme/theme"

import type { Response, ResultTable, SchemaResult } from "./types"

const PAGE = 25

function DataTable({ table }: { table: ResultTable }) {
  const [page, setPage] = useState(0)
  const rows = table.rows.slice(page * PAGE, (page + 1) * PAGE)
  return (
    <View style={{ gap: spacing.sm }}>
      <SectionTitle>{`${table.name} (${table.total} registro(s))`}</SectionTitle>
      {!table.rows.length ? <Muted>Não há valor informado para esta tabela</Muted> : null}
      {rows.map((row, i) => (
        <Collapsible key={page * PAGE + i} title={`${page * PAGE + i + 1}. ${table.columns.slice(0, 2).map((c) => row[c]).filter(Boolean).join(" · ") || "Registro"}`}>
          {() =>
            table.columns.map((column) => (
              <Muted key={column}>
                {column}: {row[column] ?? ""}
              </Muted>
            ))
          }
        </Collapsible>
      ))}
      {table.rows.length > PAGE ? (
        <Row style={{ justifyContent: "space-between" }}>
          <Button title="Anterior" variant="secondary" compact disabled={!page} onPress={() => setPage(page - 1)} />
          <Muted>
            {page * PAGE + 1}–{Math.min((page + 1) * PAGE, table.rows.length)} de {table.rows.length}
          </Muted>
          <Button title="Próxima" variant="secondary" compact disabled={(page + 1) * PAGE >= table.rows.length} onPress={() => setPage(page + 1)} />
        </Row>
      ) : null}
      {table.total > table.rows.length ? <Muted>Mostrando as primeiras {table.rows.length} linhas. Compartilhe o XML para ver tudo.</Muted> : null}
    </View>
  )
}

function Schema({ tables, showPrimaryKey }: { tables: SchemaResult[]; showPrimaryKey: boolean }) {
  if (!tables.length) return <Muted>Não foi possível interpretar o schema automaticamente — veja a aba XML.</Muted>
  return (
    <>
      <Muted>{tables.length === 1 ? "Tabela encontrada:" : `Tabelas encontradas (${tables.length}):`}</Muted>
      {tables.map((table) => (
        <Collapsible key={table.name} title={table.name} subtitle={`${table.fields.length} campo(s)`}>
          {() =>
            table.fields.map((f, i) => (
              <View key={`${f.name}-${i}`}>
                <SectionTitle>{`${showPrimaryKey && f.isPrimaryKey ? "★ " : ""}${f.name}`}</SectionTitle>
                <Muted>
                  {[f.caption, f.type, f.defaultValue ? `Default ${f.defaultValue}` : "", f.maxLength ? `Máx. ${f.maxLength}` : ""].filter(Boolean).join(" · ")}
                </Muted>
              </View>
            ))
          }
        </Collapsible>
      ))}
    </>
  )
}

export function ResponseView({ response }: { response: Response }) {
  const [tab, setTab] = useState(response.tables || response.schema ? "table" : "xml")
  return (
    <Card style={{ gap: spacing.sm }}>
      <Row style={{ justifyContent: "space-between" }} gap={spacing.sm}>
        <SectionTitle>Resposta</SectionTitle>
        <Row gap={spacing.sm}>
          <Badge label={`${(response.duration / 1000).toFixed(2)} s`} color="#64748b" />
          <Badge label={String(response.status)} color={response.status < 400 ? "#22c55e" : "#ef4444"} />
        </Row>
      </Row>
      {response.warning ? <Banner tone="warning" message={response.warning} /> : null}
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: spacing.sm }}>
        {([["table", "Tabela"], ["xml", "XML"], ["json", "JSON"]] as const).map(([id, label]) => (
          <Chip key={id} label={label} selected={tab === id} onPress={() => setTab(id)} />
        ))}
      </ScrollView>
      {response.truncated ? <Muted>Resposta muito grande: exibindo só o começo.</Muted> : null}
      {tab === "table" ? (
        response.schema ? (
          <Schema tables={response.schema} showPrimaryKey={response.showPrimaryKey} />
        ) : response.tables?.length ? (
          response.tables.map((t) => <DataTable key={t.name} table={t} />)
        ) : (
          <Muted>Nenhum registro retornado — veja a aba XML para o retorno bruto.</Muted>
        )
      ) : null}
      {tab !== "table" ? (
        <>
          <CodeField value={(tab === "xml" ? response.xml : response.json).slice(0, 60_000)} readOnly language={tab === "xml" ? "xml" : "json"} />
          <Button
            title={`Compartilhar ${tab.toUpperCase()}`}
            icon="share-outline"
            variant="secondary"
            compact
            onPress={() => void shareText(tab === "xml" ? response.xml : response.json, `resposta.${tab}`)}
          />
        </>
      ) : null}
    </Card>
  )
}
