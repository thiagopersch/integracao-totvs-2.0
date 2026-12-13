/** "Consulta de permissões do usuário": find, generate, save and run the Consulta SQL in the client's RM. */
import { useState } from "react"
import { Alert, View } from "react-native"

import { errorMessage } from "@/api/client"
import { rpc, rpcWithTimeout, useRpc } from "@/api/rpc"
import { CodeField } from "@/components/code-field"
import { SheetModal } from "@/components/sheet-modal"
import { useToast } from "@/components/toast"
import { Banner, Button, InfoRow, Muted, SkeletonList, TextField } from "@/components/ui"
import { shareText } from "@/lib/files"
import { spacing } from "@/theme/theme"

import type { PermissionScreen, RmSentence, RunResult } from "./permission-types"

type SystemSql = { sql?: string; missingColumns?: string[]; missingLinks?: string[]; error?: string; normalized?: string }
type Custom = { sql: string; normalized: string; notes: string[] }

export function SentenceSheet({
  screen,
  code,
  onCodeChange,
  onClose,
  onResult,
}: {
  screen: PermissionScreen
  code: string
  onCodeChange: (code: string) => void
  onClose: () => void
  onResult: (result: RunResult) => void
}) {
  const toast = useToast()
  const tbcId = screen.tbc.id
  const system = useRpc<SystemSql>("permissions.systemSentence", [], { staleTime: 0, retry: false })
  const found = useRpc<{ sentences: RmSentence[]; error?: string }>("permissions.rmSentences", [tbcId], {
    staleTime: 0,
    retry: false,
  })
  const [custom, setCustom] = useState<Custom | null>(null)
  const [saved, setSaved] = useState<RmSentence | null>(null)
  const [values, setValues] = useState<Record<string, string>>({})
  const [note, setNote] = useState<string | null>(null)
  const [busy, setBusy] = useState<"suggest" | "generate" | "save" | "run" | null>(null)

  const sql = custom?.sql ?? system.data?.sql ?? ""
  const normalized = custom?.normalized ?? system.data?.normalized
  const list = [...(found.data?.sentences ?? []).filter((s) => s.code !== saved?.code), ...(saved ? [saved] : [])]
  const matches = normalized ? list.filter((s) => s.normalized === normalized) : []
  const registered = matches.find((s) => s.code === code) ?? matches[0]
  const sameTitle = registered ? undefined : list.find((s) => s.title === screen.sentence.title)
  const activeCode = registered?.code ?? code
  const parameters = registered?.parameters ?? []
  const valueOf = (name: string) => values[name] ?? (name.toUpperCase() === "CODUSUARIO" ? screen.tbc.user : "")

  const guard = async (kind: NonNullable<typeof busy>, work: () => Promise<void>) => {
    setBusy(kind)
    try {
      await work()
    } catch (error) {
      Alert.alert("Consulta de permissões", errorMessage(error))
    } finally {
      setBusy(null)
    }
  }

  const suggest = () =>
    guard("suggest", async () => {
      setNote(null)
      const result = await rpc<{ success: boolean; suggestion: string | null; found?: number }>("permissions.suggestCode", tbcId)
      if (result.suggestion) {
        onCodeChange(result.suggestion)
        setNote(`Sequência RB.PS.IM encontrada no RM (${result.found} consulta(s)). Pode alterar o código se preferir.`)
      } else {
        setNote("O RM do cliente não tem consulta com sequência numérica RB.PS.IM.NNN: informe o código manualmente.")
      }
    })

  const generate = () =>
    guard("generate", async () => {
      const result = await rpcWithTimeout<Custom>(180_000, "permissions.generateSql")
      setCustom(result)
    })

  const save = (overwrite: boolean) =>
    guard("save", async () => {
      const result = await rpc<{ sentence?: RmSentence; needsOverwrite?: boolean; error?: string }>("permissions.save", {
        tbcId,
        code: activeCode,
        sql,
        overwrite,
      })
      if (result.needsOverwrite) {
        Alert.alert("Sobrescrever a consulta?", result.error, [
          { text: "Cancelar", style: "cancel" },
          { text: "Sobrescrever", style: "destructive", onPress: () => void save(true) },
        ])
        return
      }
      if (result.sentence) {
        setSaved(result.sentence)
        toast(`Consulta ${result.sentence.code} salva no RM.`)
      }
    })

  const run = () =>
    guard("run", async () => {
      if (!registered) return
      const result = await rpc<RunResult>("permissions.run", {
        tbcId,
        code: registered.code,
        parameters: Object.fromEntries(parameters.map((name) => [name, valueOf(name)])),
      })
      onResult(result)
      onClose()
      toast(result.rows ? `${result.rows} linha(s) retornada(s).` : "A consulta não retornou nenhuma linha.")
    })

  const confirmSave = () =>
    Alert.alert("Salvar no RM?", `A consulta ${activeCode} será gravada no RM do cliente.`, [
      { text: "Cancelar", style: "cancel" },
      { text: "Salvar", onPress: () => void save(false) },
    ])

  return (
    <SheetModal visible title="Consulta de permissões" onClose={onClose}>
      <Muted>
        A consulta precisa estar no RM do cliente (Gestão › Ferramentas de Análise › Consultas SQL) e o perfil do usuário
        do TBC precisa ter permissão para executá-la.
      </Muted>
      <TextField
        label="Código"
        value={activeCode}
        editable={!registered}
        maxLength={16}
        autoCapitalize="characters"
        autoCorrect={false}
        placeholder="Ex: RB.PS.IM.060"
        onChangeText={(t) => onCodeChange(t.toUpperCase())}
      />
      {!registered ? (
        <Button title="Sugerir código" icon="color-wand-outline" variant="secondary" compact loading={busy === "suggest"} onPress={() => void suggest()} />
      ) : null}
      {note && !registered ? <Muted>{note}</Muted> : null}
      <View>
        <InfoRow label="Título">{screen.sentence.title}</InfoRow>
        <InfoRow label="Coligada">{`${screen.sentence.codColigada} (global)`}</InfoRow>
        <InfoRow label="Aplicação">{`${screen.sentence.codSistema} (${screen.systemNames[screen.sentence.codSistema]})`}</InfoRow>
      </View>

      <Muted>{custom ? "SQL escolhida para esta consulta." : "SQL montada pelo sistema: só perfis e supervisor."}</Muted>
      {custom ? <Button title="Voltar à SQL do sistema" variant="secondary" compact onPress={() => setCustom(null)} /> : null}
      <Button title="Gerar SQL completa com IA" icon="sparkles-outline" variant="secondary" compact loading={busy === "generate"} onPress={() => void generate()} />
      {!custom && system.isFetching ? <SkeletonList height={48} /> : null}
      {!custom && system.data && !system.data.sql ? (
        <Banner
          tone="error"
          message={
            system.data.missingLinks?.length
              ? `Falta cadastrar o relacionamento entre: ${system.data.missingLinks.join("; ")}. Cadastre em Relacionamentos entre tabelas.`
              : (system.data.error ?? "Não foi possível montar a SQL.")
          }
        />
      ) : null}
      {system.error && !custom ? <Banner tone="error" message={errorMessage(system.error)} /> : null}
      {!custom && system.data?.missingColumns?.length ? (
        <Banner tone="info" message={`Colunas fora do dicionário de dados: ${system.data.missingColumns.join(", ")}`} />
      ) : null}
      {custom?.notes.length ? <Banner tone="info" message={`Observações da IA — confira a SQL antes de salvar:\n${custom.notes.join("\n")}`} /> : null}
      {sql ? (
        <>
          <CodeField value={sql} readOnly language="sql" />
          <Button title="Compartilhar SQL" icon="share-outline" variant="secondary" compact onPress={() => void shareText(sql, `${activeCode || "consulta"}.sql`)} />
        </>
      ) : null}

      {found.isFetching ? <Muted>Verificando se a consulta já existe no RM…</Muted> : null}
      {found.data?.error ? <Banner tone="error" message={`Não foi possível ler as consultas do RM: ${found.data.error}`} /> : null}
      {found.data && !found.data.error && sql && !registered ? (
        <View style={{ gap: spacing.sm }}>
          <Banner tone="info" message="Esta consulta ainda não existe no RM. Salve para poder executá-la." />
          {sameTitle ? (
            <Button
              title={`Usar a ${sameTitle.code} (mesmo título)`}
              variant="secondary"
              compact
              onPress={() => {
                setCustom({ sql: sameTitle.content, normalized: sameTitle.normalized, notes: [] })
                onCodeChange(sameTitle.code)
              }}
            />
          ) : null}
          <Button title="Salvar no RM" icon="save-outline" loading={busy === "save"} disabled={!activeCode} onPress={confirmSave} />
        </View>
      ) : null}
      {registered ? (
        <View style={{ gap: spacing.sm }}>
          <Banner tone="info" message={`Consulta ${registered.code} cadastrada no RM.`} />
          {parameters.map((name) => (
            <TextField key={name} label={`${name} *`} value={valueOf(name)} autoCorrect={false} onChangeText={(t) => setValues({ ...values, [name]: t })} />
          ))}
          <Button title="Executar" icon="play" loading={busy === "run"} disabled={parameters.some((n) => valueOf(n) === "")} onPress={() => void run()} />
        </View>
      ) : null}
    </SheetModal>
  )
}
