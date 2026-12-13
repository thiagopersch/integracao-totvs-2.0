/** "Perfis e menus": the TBC user's profiles and the released menus × the reference model. */
import { useState } from "react"
import { Alert, View } from "react-native"

import { errorMessage } from "@/api/client"
import { rpc, rpcWithTimeout } from "@/api/rpc"
import { PickerField } from "@/components/picker"
import { useToast } from "@/components/toast"
import { Badge, Banner, Button, Card, Chip, Muted, Row, SectionTitle, SkeletonList, TextField } from "@/components/ui"
import { pickFile } from "@/lib/files"
import { spacing } from "@/theme/theme"

import { shareCsv } from "./csv"
import { SentenceSheet } from "./permission-sentence"
import type {
  Diff,
  DiffStatus,
  Model,
  PermissionScreen,
  ProfileLink,
  ReferenceProfile,
  Reports,
  RunResult,
  SystemTree,
} from "./permission-types"
import { Collapsible } from "./results"

const GREEN = "#22c55e"
const RED = "#ef4444"
const GRAY = "#64748b"
const LABELS: Record<DiffStatus, string> = { ok: "Liberado", missing: "Faltando", extra: "A mais" }
const COLORS: Record<DiffStatus, string> = { ok: GREEN, missing: RED, extra: GRAY }
const PAGE = 40

function SystemLinks({ name, links }: { name: string; links: ProfileLink[] }) {
  const profiles = links.filter((l) => l.codPerfil)
  const [label, color] = !links.length
    ? ["Sem acesso", RED]
    : links.some((l) => l.supervisor)
      ? ["Supervisor", GRAY]
      : profiles.length
        ? ["Com perfil", GREEN]
        : ["Sem perfil", RED]
  return (
    <Card style={{ gap: spacing.sm }}>
      <Row style={{ justifyContent: "space-between" }} gap={spacing.sm}>
        <View style={{ flex: 1 }}>
          <SectionTitle>{name}</SectionTitle>
        </View>
        <Badge label={label} color={color} />
      </Row>
      {profiles.length ? (
        profiles.map((l) => (
          <Muted key={`${l.codColigada}-${l.codPerfil}`}>
            Coligada {l.codColigada}: {l.codPerfil}
            {l.nomePerfil ? ` — ${l.nomePerfil}` : ""}
          </Muted>
        ))
      ) : (
        <Muted>{links.length ? "Acesso ao sistema sem perfil vinculado." : "O usuário do TBC não tem acesso a este sistema."}</Muted>
      )}
    </Card>
  )
}

function ResultTree({ systems, names }: { systems: SystemTree[]; names: Record<string, string> }) {
  const [search, setSearch] = useState("")
  const [status, setStatus] = useState("all")
  const term = search.trim().toLowerCase()
  return (
    <View style={{ gap: spacing.sm }}>
      <Row gap={spacing.sm} wrap>
        {[["all", "Todas"], ["enabled", "Habilitadas"], ["disabled", "Não habilitadas"]].map(([id, label]) => (
          <Chip key={id} label={label} selected={status === id} onPress={() => setStatus(id)} />
        ))}
      </Row>
      <TextField label="Buscar por grupo, funcionalidade ou menu" value={search} onChangeText={setSearch} autoCorrect={false} />
      {systems.map((system) => (
        <Collapsible
          key={system.codSistema}
          title={names[system.codSistema] ?? system.codSistema}
          subtitle={system.supervisor ? "Supervisor" : `${system.profiles.length} perfil(is)`}
        >
          {() =>
            system.profiles.map((profile) => (
              <Collapsible
                key={`${profile.codColigada}-${profile.codPerfil}`}
                title={`Coligada ${profile.codColigada}: ${profile.codPerfil ?? "sem perfil"}${profile.nomePerfil ? ` — ${profile.nomePerfil}` : ""}`}
                subtitle={`${profile.enabled} de ${profile.total} habilitadas`}
              >
                {() => {
                  const groups = profile.groups
                    .map((group) => ({
                      ...group,
                      items: group.items.filter(
                        (item) =>
                          (status === "all" || item.enabled === (status === "enabled")) &&
                          (!term || `${group.name} ${item.name} ${item.tagmenu}`.toLowerCase().includes(term))
                      ),
                    }))
                    .filter((group) => group.items.length)
                  if (!groups.length) return <Muted>Nenhuma funcionalidade para mostrar.</Muted>
                  return groups.map((group) => (
                    <Collapsible key={group.name} title={group.name} subtitle={`${group.items.length}`}>
                      {() =>
                        group.items.map((item) => (
                          <Muted key={item.key}>
                            {item.enabled ? "✓" : "–"} {item.name}
                            {item.tagmenu ? ` (${item.tagmenu})` : ""}
                          </Muted>
                        ))
                      }
                    </Collapsible>
                  ))
                }}
              </Collapsible>
            ))
          }
        </Collapsible>
      ))}
    </View>
  )
}

function DiffList({ diff }: { diff: Diff }) {
  const [status, setStatus] = useState<DiffStatus | "">("")
  const [search, setSearch] = useState("")
  const [sort, setSort] = useState<"code" | "label" | "status">("code")
  const [limit, setLimit] = useState(PAGE)
  const term = search.trim().toLowerCase()
  const filtered = diff.rows
    .filter((r) => !status || r.status === status)
    .filter((r) => !term || r.code.includes(term) || r.label.toLowerCase().includes(term))
  // The server already sorts by code; the other orders are re-sorted here.
  const rows =
    sort === "code"
      ? filtered
      : [...filtered].sort((a, b) =>
          sort === "status" ? LABELS[a.status].localeCompare(LABELS[b.status], "pt-BR") : a.label.localeCompare(b.label, "pt-BR")
        )
  return (
    <View style={{ gap: spacing.sm }}>
      <Row gap={spacing.sm} wrap>
        <Badge label={`Cobertura ${Math.round(diff.coverage * 100)}%`} color={GRAY} />
        {(["ok", "missing", "extra"] as const).map((s) => (
          <Chip key={s} label={`${LABELS[s]}: ${diff[s]}`} selected={status === s} onPress={() => setStatus(status === s ? "" : s)} />
        ))}
      </Row>
      <TextField label="Buscar por código ou menu" value={search} onChangeText={setSearch} autoCorrect={false} />
      <Row gap={spacing.sm} wrap>
        <Muted>Ordenar:</Muted>
        {([["code", "Código"], ["label", "Menu"], ["status", "Status"]] as const).map(([id, label]) => (
          <Chip key={id} label={label} selected={sort === id} onPress={() => setSort(id)} />
        ))}
      </Row>
      {rows.slice(0, limit).map((r) => (
        <Card key={r.code} style={{ gap: spacing.xs }}>
          <Row gap={spacing.sm} style={{ justifyContent: "space-between" }}>
            <View style={{ flex: 1 }}>
              <Muted>{r.code}</Muted>
              <Muted>{r.label}</Muted>
            </View>
            <Badge label={LABELS[r.status]} color={COLORS[r.status]} />
          </Row>
        </Card>
      ))}
      {!rows.length ? <Muted>Nenhum menu para o filtro aplicado.</Muted> : null}
      {rows.length > limit ? <Button title={`Mostrar mais (${rows.length - limit})`} variant="secondary" compact onPress={() => setLimit(limit + PAGE)} /> : null}
    </View>
  )
}

export function ProfilesTab({ screen, model }: { screen: PermissionScreen; model: Model }) {
  const toast = useToast()
  const tbc = screen.tbc
  const [links, setLinks] = useState<ProfileLink[] | null>(null)
  const [failure, setFailure] = useState<{ error: string; sentenceMissing: boolean } | null>(null)
  const [loading, setLoading] = useState(false)
  const [sheet, setSheet] = useState(false)
  const [code, setCode] = useState("")
  const [result, setResult] = useState<RunResult | null>(null)
  const [reports, setReports] = useState<Reports | null>(null)
  const [assignment, setAssignment] = useState<Record<string, number | undefined>>({})
  const [uploading, setUploading] = useState(false)
  const [refKey, setRefKey] = useState(model.profiles[0]?.key ?? "")
  const systems = [...new Set(model.profiles.map((p) => p.codSistema))]
  const reference = model.profiles.find((p) => p.key === refKey) ?? model.profiles[0]
  const diffOf = (ref: ReferenceProfile) => {
    const index = assignment[ref.key]
    return index === undefined ? null : (reports?.diffs[ref.key]?.[index] ?? null)
  }

  const loadLinks = async () => {
    if (!code.trim()) {
      Alert.alert("Consultar perfis", "Defina o código da consulta em “Como configurar” antes de consultar os perfis.")
      return setSheet(true)
    }
    setLoading(true)
    setResult(null)
    setFailure(null)
    setLinks(null)
    try {
      const res = await rpc<{ links?: ProfileLink[]; error?: string; sentenceMissing?: boolean }>("permissions.userProfiles", tbc.id, code)
      if (res.links) setLinks(res.links)
      else setFailure({ error: res.error ?? "Falha ao consultar os perfis.", sentenceMissing: !!res.sentenceMissing })
    } catch (error) {
      setFailure({ error: errorMessage(error), sentenceMissing: false })
    } finally {
      setLoading(false)
    }
  }

  const upload = async () => {
    try {
      const file = await pickFile(["application/pdf"], 5 * 1024 * 1024)
      if (!file) return
      setUploading(true)
      const res = await rpcWithTimeout<Reports & { read: number; skipped: string[] }>(
        120_000,
        "permissions.report",
        { files: { __file: { name: file.name, type: file.mimeType, base64: file.base64 } } },
        model.key,
        reports?.profiles ?? []
      )
      if (res.skipped.length) Alert.alert("Relatório ignorado", res.skipped.join("\n"))
      if (!res.read) return
      setReports(res)
      setAssignment(res.assignment)
      toast(`${res.read} perfil(is) lido(s) do relatório.`)
    } catch (error) {
      Alert.alert("Enviar relatório", errorMessage(error))
    } finally {
      setUploading(false)
    }
  }

  const exportCsv = () => {
    const rows = model.profiles.flatMap((ref) => {
      const diff = diffOf(ref)
      const index = assignment[ref.key]
      if (!diff || index === undefined) return [[model.label, ref.label, ref.codSistema, "", "", "", "Relatório não enviado"]]
      return diff.rows.map((r) => [model.label, ref.label, ref.codSistema, reports!.profiles[index].codPerfil, r.code, r.label, LABELS[r.status]])
    })
    void shareCsv(["Modelo", "Perfil de referência", "Sistema", "Perfil do cliente", "Código", "Menu", "Status"], rows, `permissoes-${model.key}`)
  }

  const options = (reports?.profiles ?? [])
    .map((p, index) => ({ p, index }))
    .filter(({ p }) => p.codSistema === null || p.codSistema === reference?.codSistema)
  const selected = reference ? assignment[reference.key] : undefined
  const actual = selected === undefined ? null : reports?.profiles[selected]
  const diff = reference ? diffOf(reference) : null
  const notLinked =
    actual && links && !links.some((l) => l.codSistema === reference.codSistema && l.codPerfil?.toLowerCase() === actual.codPerfil.toLowerCase())

  return (
    <>
      <SectionTitle>{`Perfis do usuário ${tbc.user}`}</SectionTitle>
      <Muted>Consulta SQL no RM do cliente: a quais perfis o usuário do TBC está vinculado em cada sistema.</Muted>
      <Row gap={spacing.sm} wrap>
        <Button title="Como configurar" icon="settings-outline" variant="secondary" compact onPress={() => setSheet(true)} />
        <Button title="Consultar perfis" icon="people-outline" compact loading={loading} onPress={() => void loadLinks()} />
      </Row>
      {failure ? (
        <>
          <Banner
            tone="error"
            message={failure.sentenceMissing ? "Consulta SQL não cadastrada no RM. Cadastre a consulta no RM do cliente e tente de novo." : failure.error}
          />
          <Button title="Ver como configurar" variant="secondary" compact onPress={() => setSheet(true)} />
        </>
      ) : null}
      {loading ? <SkeletonList height={72} /> : null}
      {links
        ? systems.map((sys) => (
            <SystemLinks key={sys} name={screen.systemNames[sys] ?? sys} links={links.filter((l) => l.codSistema === sys)} />
          ))
        : null}

      {result ? (
        <>
          <SectionTitle>Permissões retornadas pela consulta</SectionTitle>
          {!result.tree.some((s) => s.profiles.some((p) => p.total > 0)) ? (
            <Banner tone="info" message="A consulta não trouxe funcionalidades. Gere a SQL completa com IA ou compare pelo relatório em PDF abaixo." />
          ) : null}
          {result.tree.length ? <ResultTree systems={result.tree} names={screen.systemNames} /> : null}
        </>
      ) : null}

      <SectionTitle>{`Menus liberados × modelo ${model.label}`}</SectionTitle>
      <Muted>Envie o “Relatório de permissões dos perfis” gerado no RM do cliente (PDF).</Muted>
      <Row gap={spacing.sm} wrap>
        <Button title="Enviar relatório" icon="document-attach-outline" compact loading={uploading} onPress={() => void upload()} />
        {reports ? (
          <>
            <Button title="Exportar CSV" icon="download-outline" variant="secondary" compact onPress={exportCsv} />
            <Button
              title="Limpar"
              variant="secondary"
              compact
              onPress={() => {
                setReports(null)
                setAssignment({})
              }}
            />
          </>
        ) : null}
      </Row>
      <Row gap={spacing.sm} wrap>
        {model.profiles.map((ref) => {
          const d = diffOf(ref)
          return (
            <Chip
              key={ref.key}
              label={`${ref.label}${d ? ` · ${d.missing ? `${d.missing} faltando` : "OK"}` : ""}`}
              selected={ref.key === reference?.key}
              onPress={() => setRefKey(ref.key)}
            />
          )
        })}
      </Row>
      {reference ? (
        <>
          <Muted>
            Sistema: {screen.systemNames[reference.codSistema] ?? reference.codSistema} · Modelo: {reference.accesses.length} menus
            {reference.source ? ` (${reference.source})` : ""}
          </Muted>
          <PickerField
            label="Perfil do cliente"
            clearable
            options={options.map(({ p, index }) => ({ id: String(index), name: `${p.codPerfil} — ${p.nomePerfil}` }))}
            value={selected === undefined ? [] : [String(selected)]}
            onChange={(ids) => setAssignment({ ...assignment, [reference.key]: ids[0] === undefined ? undefined : Number(ids[0]) })}
          />
          {!diff ? (
            <Muted>
              {options.length
                ? "Escolha qual perfil do cliente corresponde a este perfil do modelo."
                : `Envie o relatório do perfil do cliente equivalente a “${reference.label}” (sugestão: ${reference.suggestedCodPerfil}).`}
            </Muted>
          ) : (
            <>
              {notLinked ? (
                <Banner tone="info" message={`O relatório é do perfil “${actual!.codPerfil}”, mas o usuário do TBC não está vinculado a ele neste sistema.`} />
              ) : null}
              <DiffList key={`${reference.key}-${selected}`} diff={diff} />
            </>
          )}
        </>
      ) : null}
      {sheet ? (
        <SentenceSheet
          screen={screen}
          code={code}
          onCodeChange={setCode}
          onClose={() => setSheet(false)}
          onResult={(next) => {
            setResult(next)
            setLinks(next.links)
            setFailure(null)
          }}
        />
      ) : null}
    </>
  )
}
