"use client"

import { useEffect, useState } from "react"
import Link from "next/link"
import { AlertTriangle, CheckCircle2, Copy, Loader2, Play, Save, Sparkles, Wand2 } from "lucide-react"
import { toast } from "@/lib/toast"
import { ConfirmDialog } from "@/components/shared/confirm-dialog"
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert"
import { Button } from "@/components/ui/button"
import { Dialog, DialogBody, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog"
import { Input } from "@/components/ui/input"
import {
  findPermissionSentences,
  generatePermissionSql,
  runPermissionSentence,
  savePermissionSentence,
  type RmPermissionSentence,
} from "@/actions/integrations/permission-sentence"
import { getProfilesSentence, suggestPermissionSentenceCode } from "@/actions/integrations/tbc-permissions"
import { PERMISSION_SENTENCE } from "@/config/tbc-permission-sentence"
import { RM_SYSTEM_NAMES } from "@/config/tbc-permission-models"
import { stripCommentsAndStrings } from "@/lib/sql-docs/extract-tables"
import { sameSql } from "@/lib/tbc-permission/permission-sql"
import type { PermissionSystem, TbcUserProfileLink } from "@/lib/tbc-permission/permission-tree"
import { SENTENCE_CODE_MAX, sentenceCodeProblem } from "@/lib/tbc-permission/sentence-code"
import { extractSentenceParameters } from "@/utils/sql-sentence-params"

export interface PermissionRunResult {
  links: TbcUserProfileLink[]
  tree: PermissionSystem[]
  rows: number
}

interface PermissionSentenceDialogProps {
  open: boolean
  onOpenChange: (open: boolean) => void
  tbcId: string
  tbcName: string
  tbcUser: string
  /** Code the Consulta SQL is (or will be) registered under in this client's RM. */
  code: string
  onCodeChange: (code: string) => void
  onResult: (result: PermissionRunResult) => void
}

type SqlState =
  | { status: "loading" }
  | { status: "ready"; sql: string; missingColumns: string[] }
  | { status: "error"; missingLinks: string[]; error?: string }

type RmState =
  { status: "loading" } | { status: "ready"; sentences: RmPermissionSentence[] } | { status: "error"; error: string }

/**
 * The permissions Consulta SQL: shows the SQL (built by the app or written by the AI), checks whether
 * the client's RM already has it, saves it and runs it with the values of its parameters.
 */
export function PermissionSentenceDialog({
  open,
  onOpenChange,
  tbcId,
  tbcName,
  tbcUser,
  code,
  onCodeChange,
  onResult,
}: PermissionSentenceDialogProps) {
  const s = PERMISSION_SENTENCE
  const [sqlState, setSqlState] = useState<SqlState>({ status: "loading" })
  const [rm, setRm] = useState<RmState>({ status: "loading" })
  // SQL that replaces the built one: written by the AI, or the one already in the RM.
  const [custom, setCustom] = useState<{ sql: string; notes: string[] } | null>(null)
  const [generating, setGenerating] = useState(false)
  const [suggesting, setSuggesting] = useState(false)
  const [suggestionNote, setSuggestionNote] = useState<string | null>(null)
  const [confirm, setConfirm] = useState<"save" | "overwrite" | null>(null)
  const [saving, setSaving] = useState(false)
  const [values, setValues] = useState<Record<string, string>>({})
  const [running, setRunning] = useState(false)

  const sql = custom?.sql ?? (sqlState.status === "ready" ? sqlState.sql : "")
  const sentences = rm.status === "ready" ? rm.sentences : []
  const matches = sql ? sentences.filter((x) => sameSql(x.content, sql)) : []
  const registered = matches.find((x) => x.code === code) ?? matches[0]
  const sameTitle = registered ? undefined : sentences.find((x) => x.title === s.title)
  const parameters = registered ? extractSentenceParameters(stripCommentsAndStrings(registered.content)) : []
  const valueOf = (name: string) => values[name] ?? (name.toUpperCase() === "CODUSUARIO" ? tbcUser : "")
  const missingValue = parameters.some((name) => valueOf(name) === "")
  const codeProblem = code ? sentenceCodeProblem(code) : null

  /** When the RM already has this SQL, its code is the one to use. */
  function adoptCode(list: RmPermissionSentence[], current: string) {
    const match = list.find((x) => sameSql(x.content, current))
    if (match) onCodeChange(match.code)
    return match
  }

  async function suggest() {
    setSuggesting(true)
    setSuggestionNote(null)
    const res = await suggestPermissionSentenceCode({ tbcId })
    setSuggesting(false)
    if (res.success && res.suggestion) {
      onCodeChange(res.suggestion)
      setSuggestionNote(
        `Sequência RB.PS.IM encontrada no RM (${res.found} consulta(s)). Pode alterar o código se preferir.`
      )
    } else {
      setSuggestionNote(
        res.success
          ? "O RM do cliente não tem consulta com sequência numérica RB.PS.IM.NNN: informe o código manualmente."
          : `Não foi possível ler as consultas do RM (${res.error}). Informe o código manualmente.`
      )
    }
  }

  // The built SQL comes from the registries and the RM may have changed, so both are read on every open.
  useEffect(() => {
    if (!open) return
    let cancelled = false
    Promise.all([getProfilesSentence(), findPermissionSentences({ tbcId })]).then(([built, found]) => {
      if (cancelled) return
      if (built.success) setSqlState({ status: "ready", sql: built.sql, missingColumns: built.missingColumns })
      else
        setSqlState({
          status: "error",
          missingLinks: built.missingLinks,
          error: "error" in built ? built.error : undefined,
        })
      if (!found.success) {
        setRm({ status: "error", error: found.error })
        return
      }
      setRm({ status: "ready", sentences: found.sentences })
      const current = custom?.sql ?? (built.success ? built.sql : "")
      if (current && !adoptCode(found.sentences, current) && !code) void suggest()
    })
    return () => {
      cancelled = true
      setSqlState({ status: "loading" })
      setRm({ status: "loading" })
    }
    // Only opening the dialog (or changing TBC) reads again.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, tbcId])

  async function copy(value: string, what: string) {
    try {
      await navigator.clipboard.writeText(value)
      toast.success(`${what} copiado.`)
    } catch {
      toast.error("Não foi possível copiar.")
    }
  }

  async function generate() {
    setGenerating(true)
    const res = await generatePermissionSql()
    setGenerating(false)
    if (!res.success) {
      toast.error(res.error)
      return
    }
    setCustom({ sql: res.sql, notes: res.notes })
    // The code of the previous SQL belongs to another consulta: take a new one.
    if (!adoptCode(sentences, res.sql) && (registered || !code)) void suggest()
  }

  function pickFromRm(sentence: RmPermissionSentence) {
    setCustom({ sql: sentence.content, notes: [] })
    onCodeChange(sentence.code)
  }

  async function save(overwrite: boolean) {
    setSaving(true)
    const res = await savePermissionSentence({ tbcId, code, sql, overwrite })
    setSaving(false)
    if (!res.success) {
      if ("needsOverwrite" in res) setConfirm("overwrite")
      else {
        setConfirm(null)
        toast.error(res.error)
      }
      return
    }
    setConfirm(null)
    setRm({ status: "ready", sentences: [...sentences.filter((x) => x.code !== res.sentence.code), res.sentence] })
    toast.success(`Consulta ${res.sentence.code} salva no RM.`)
  }

  async function run() {
    if (!registered || missingValue) return
    setRunning(true)
    const res = await runPermissionSentence({
      tbcId,
      code: registered.code,
      parameters: Object.fromEntries(parameters.map((name) => [name, valueOf(name)])),
    })
    setRunning(false)
    if (!res.success) {
      toast.error(res.error)
      return
    }
    onResult({ links: res.links, tree: res.tree, rows: res.rows })
    onOpenChange(false)
    toast.success(res.rows ? `${res.rows} linha(s) retornada(s).` : "A consulta não retornou nenhuma linha.")
  }

  return (
    <>
      <Dialog open={open} dirty={false} onOpenChange={onOpenChange}>
        <DialogContent size="lg">
          <DialogHeader>
            <DialogTitle>Consulta de permissões do usuário</DialogTitle>
            <DialogDescription>
              A consulta precisa estar no RM do cliente (Gestão › Ferramentas de Análise › Consultas SQL) e o perfil do
              usuário do TBC precisa ter permissão para executá-la.
            </DialogDescription>
          </DialogHeader>
          <DialogBody className="flex flex-col gap-3">
            <dl className="grid grid-cols-[auto_1fr] items-center gap-x-4 gap-y-1 text-sm">
              <dt className="text-muted-foreground">Código</dt>
              <dd className="flex flex-wrap items-center gap-2">
                <Input
                  value={code}
                  onChange={(e) => onCodeChange(e.target.value.toUpperCase().slice(0, SENTENCE_CODE_MAX))}
                  readOnly={!!registered}
                  maxLength={SENTENCE_CODE_MAX}
                  placeholder="Ex: RB.PS.IM.060"
                  aria-label="Código da consulta"
                  aria-invalid={!!codeProblem}
                  className="w-56 font-mono"
                />
                {!registered && (
                  <Button variant="outline" size="sm" onClick={suggest} disabled={suggesting}>
                    {suggesting ? (
                      <Loader2 className="mr-1 h-3 w-3 animate-spin" />
                    ) : (
                      <Wand2 className="mr-1 h-3 w-3" />
                    )}
                    Sugerir código
                  </Button>
                )}
                <Button
                  variant="ghost"
                  size="icon-sm"
                  aria-label="Copiar código"
                  disabled={!code}
                  onClick={() => copy(code, "Código")}
                >
                  <Copy />
                </Button>
              </dd>
              {(codeProblem || (suggestionNote && !registered)) && (
                <>
                  <dt />
                  <dd className={codeProblem ? "text-xs text-destructive" : "text-xs text-muted-foreground"}>
                    {codeProblem ?? suggestionNote}
                  </dd>
                </>
              )}
              <dt className="text-muted-foreground">Título</dt>
              <dd>{s.title}</dd>
              <dt className="text-muted-foreground">Coligada</dt>
              <dd>{s.codColigada} (global)</dd>
              <dt className="text-muted-foreground">Aplicação</dt>
              <dd>
                {s.codSistema} ({RM_SYSTEM_NAMES[s.codSistema]})
              </dd>
            </dl>

            <div className="flex flex-wrap items-center justify-between gap-2">
              <p className="text-xs text-muted-foreground">
                {custom ? "SQL escolhida para esta consulta." : "SQL montada pelo sistema: só perfis e supervisor."}
              </p>
              <div className="flex gap-2">
                {custom && (
                  <Button size="sm" variant="ghost" onClick={() => setCustom(null)}>
                    Voltar à SQL do sistema
                  </Button>
                )}
                <Button size="sm" variant="outline" onClick={generate} disabled={generating || rm.status === "loading"}>
                  {generating ? (
                    <Loader2 className="mr-1 h-3 w-3 animate-spin" />
                  ) : (
                    <Sparkles className="mr-1 h-3 w-3" />
                  )}
                  Gerar SQL completa com IA
                </Button>
              </div>
            </div>

            {!custom && sqlState.status === "loading" && (
              <div className="flex items-center gap-2 rounded-md border bg-muted p-3 text-sm text-muted-foreground">
                <Loader2 className="h-4 w-4 animate-spin" />
                Montando a SQL a partir dos dicionários...
              </div>
            )}
            {!custom && sqlState.status === "error" && (
              <Alert variant="destructive" className="border-destructive/50 bg-destructive/10">
                <AlertTriangle />
                <AlertTitle>Não foi possível montar a SQL</AlertTitle>
                <AlertDescription>
                  {sqlState.missingLinks.length ? (
                    <p>
                      Falta cadastrar o relacionamento entre: {sqlState.missingLinks.join("; ")}. Cadastre em{" "}
                      <Link href="/totvs/table-links" className="underline">
                        Relacionamentos entre tabelas
                      </Link>
                      .
                    </p>
                  ) : (
                    <p>{sqlState.error}</p>
                  )}
                </AlertDescription>
              </Alert>
            )}
            {!custom && sqlState.status === "ready" && sqlState.missingColumns.length > 0 && (
              <Alert>
                <AlertTriangle />
                <AlertTitle>Colunas fora do dicionário de dados</AlertTitle>
                <AlertDescription>{sqlState.missingColumns.join(", ")}</AlertDescription>
              </Alert>
            )}
            {custom && custom.notes.length > 0 && (
              <Alert>
                <Sparkles />
                <AlertTitle>Observações da IA — confira a SQL antes de salvar</AlertTitle>
                <AlertDescription>
                  <ul className="list-disc pl-4">
                    {custom.notes.map((note) => (
                      <li key={note}>{note}</li>
                    ))}
                  </ul>
                </AlertDescription>
              </Alert>
            )}
            {sql && (
              <div className="relative">
                <pre className="max-h-72 overflow-auto rounded-md border bg-muted p-3 text-xs">{sql}</pre>
                <Button size="sm" variant="outline" className="absolute right-2 top-2" onClick={() => copy(sql, "SQL")}>
                  <Copy className="mr-1 h-3 w-3" />
                  Copiar SQL
                </Button>
              </div>
            )}

            {rm.status === "loading" && (
              <p className="flex items-center gap-2 text-sm text-muted-foreground">
                <Loader2 className="h-4 w-4 animate-spin" /> Verificando se a consulta já existe no RM...
              </p>
            )}
            {rm.status === "error" && (
              <Alert variant="destructive" className="border-destructive/50 bg-destructive/10">
                <AlertTriangle />
                <AlertTitle>Não foi possível ler as consultas do RM</AlertTitle>
                <AlertDescription>{rm.error}</AlertDescription>
              </Alert>
            )}
            {rm.status === "ready" && sql && !registered && (
              <Alert>
                <AlertTriangle />
                <AlertTitle>Esta consulta ainda não existe no RM</AlertTitle>
                <AlertDescription>
                  {sameTitle && (
                    <p>
                      A consulta {sameTitle.code} tem o mesmo título, com outro conteúdo.{" "}
                      <Button variant="link" className="h-auto p-0" onClick={() => pickFromRm(sameTitle)}>
                        Usar a que está no RM
                      </Button>
                    </p>
                  )}
                  <p>Salve para poder executá-la.</p>
                  <Button
                    size="sm"
                    className="mt-2"
                    onClick={() => setConfirm("save")}
                    disabled={!code || !!codeProblem}
                  >
                    <Save className="mr-1 h-3 w-3" />
                    Salvar no RM
                  </Button>
                </AlertDescription>
              </Alert>
            )}
            {registered && (
              <form
                className="flex flex-col gap-2 rounded-md border p-3"
                onSubmit={(e) => {
                  e.preventDefault()
                  void run()
                }}
              >
                <p className="flex items-center gap-2 text-sm">
                  <CheckCircle2 className="h-4 w-4 text-success" />
                  Consulta {registered.code} cadastrada no RM.
                </p>
                {parameters.map((name) => (
                  <label key={name} className="flex flex-col gap-1 text-sm sm:flex-row sm:items-center">
                    <span className="w-48 shrink-0 font-mono">{name} *</span>
                    <Input
                      value={valueOf(name)}
                      onChange={(e) => setValues((prev) => ({ ...prev, [name]: e.target.value }))}
                      aria-label={`Parâmetro ${name}`}
                      aria-required
                    />
                  </label>
                ))}
                {missingValue && (
                  <p className="text-xs text-muted-foreground">Preencha todos os parâmetros para executar.</p>
                )}
                <Button type="submit" size="sm" className="self-end" disabled={running || missingValue}>
                  {running ? <Loader2 className="mr-1 h-3 w-3 animate-spin" /> : <Play className="mr-1 h-3 w-3" />}
                  Executar
                </Button>
              </form>
            )}
          </DialogBody>
        </DialogContent>
      </Dialog>

      <ConfirmDialog
        open={confirm !== null}
        onOpenChange={(next) => !next && setConfirm(null)}
        title={confirm === "overwrite" ? "Substituir a consulta no RM" : "Salvar a consulta no RM"}
        description={
          confirm === "overwrite"
            ? `A consulta ${code} já existe no RM do TBC "${tbcName}" com outro conteúdo. Substituir pela SQL exibida?`
            : `A consulta ${code} será gravada no RM do TBC "${tbcName}" (coligada ${s.codColigada}, aplicação ${s.codSistema}).`
        }
        confirmLabel={confirm === "overwrite" ? "Substituir" : "Salvar no RM"}
        variant={confirm === "overwrite" ? "destructive" : "default"}
        loading={saving}
        onConfirm={() => void save(confirm === "overwrite")}
      />
    </>
  )
}
