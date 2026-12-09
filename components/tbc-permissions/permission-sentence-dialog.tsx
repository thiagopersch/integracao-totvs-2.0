"use client"

import { useEffect, useState } from "react"
import Link from "next/link"
import { AlertTriangle, Copy, Loader2, Wand2 } from "lucide-react"
import { toast } from "@/lib/toast"
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert"
import { Button } from "@/components/ui/button"
import { Dialog, DialogBody, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog"
import { Input } from "@/components/ui/input"
import { getProfilesSentence, suggestPermissionSentenceCode } from "@/actions/integrations/tbc-permissions"
import { PERMISSION_SENTENCE } from "@/config/tbc-permission-sentence"
import { RM_SYSTEM_NAMES } from "@/config/tbc-permission-models"
import { SENTENCE_CODE_MAX, sentenceCodeProblem } from "@/lib/tbc-permission/sentence-code"

interface PermissionSentenceDialogProps {
  open: boolean
  onOpenChange: (open: boolean) => void
  tbcId: string
  /** Code the Consulta SQL is (or will be) registered under in this client's RM. */
  code: string
  onCodeChange: (code: string) => void
}

type SqlState =
  | { status: "loading" }
  | { status: "ready"; sql: string; missingColumns: string[] }
  | { status: "error"; missingLinks: string[]; error?: string }

/** How to register, in the client's RM, the Consulta SQL that lists the TBC user's profiles. */
export function PermissionSentenceDialog({
  open,
  onOpenChange,
  tbcId,
  code,
  onCodeChange,
}: PermissionSentenceDialogProps) {
  const s = PERMISSION_SENTENCE
  const [sqlState, setSqlState] = useState<SqlState>({ status: "loading" })
  const [suggesting, setSuggesting] = useState(false)
  const [suggestionNote, setSuggestionNote] = useState<string | null>(null)

  // The SQL comes from the table relationships registry + data dictionary, so it is rebuilt on every open.
  useEffect(() => {
    if (!open) return
    let cancelled = false
    getProfilesSentence().then((res) => {
      if (cancelled) return
      if (res.success) setSqlState({ status: "ready", sql: res.sql, missingColumns: res.missingColumns })
      else
        setSqlState({ status: "error", missingLinks: res.missingLinks, error: "error" in res ? res.error : undefined })
    })
    return () => {
      cancelled = true
      setSqlState({ status: "loading" })
    }
  }, [open])

  async function copy(value: string, what: string) {
    try {
      await navigator.clipboard.writeText(value)
      toast.success(`${what} copiado.`)
    } catch {
      toast.error("Não foi possível copiar.")
    }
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

  const codeProblem = code ? sentenceCodeProblem(code) : null

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Como configurar a consulta de perfis</DialogTitle>
          <DialogDescription>
            Cadastre uma vez no RM do cliente (Gestão › Ferramentas de Análise › Consultas SQL) e dê ao perfil do
            usuário do TBC permissão para executá-la.
          </DialogDescription>
        </DialogHeader>
        <DialogBody className="flex flex-col gap-3">
          <dl className="grid grid-cols-[auto_1fr] items-center gap-x-4 gap-y-1 text-sm">
            <dt className="text-muted-foreground">Código</dt>
            <dd className="flex flex-wrap items-center gap-2">
              <Input
                value={code}
                onChange={(e) => onCodeChange(e.target.value.toUpperCase().slice(0, SENTENCE_CODE_MAX))}
                maxLength={SENTENCE_CODE_MAX}
                placeholder="Ex: RB.PS.IM.060"
                aria-label="Código da consulta"
                aria-invalid={!!codeProblem}
                className="w-56 font-mono"
              />
              <Button variant="outline" size="sm" onClick={suggest} disabled={suggesting}>
                {suggesting ? <Loader2 className="mr-1 h-3 w-3 animate-spin" /> : <Wand2 className="mr-1 h-3 w-3" />}
                Sugerir código
              </Button>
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
            {(codeProblem || suggestionNote) && (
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
            <dt className="text-muted-foreground">Parâmetro</dt>
            <dd className="font-mono">CODUSUARIO</dd>
          </dl>

          {sqlState.status === "loading" && (
            <div className="flex items-center gap-2 rounded-md border bg-muted p-3 text-sm text-muted-foreground">
              <Loader2 className="h-4 w-4 animate-spin" />
              Montando a SQL a partir dos dicionários...
            </div>
          )}
          {sqlState.status === "error" && (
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
          {sqlState.status === "ready" && (
            <>
              {sqlState.missingColumns.length > 0 && (
                <Alert>
                  <AlertTriangle />
                  <AlertTitle>Colunas fora do dicionário de dados</AlertTitle>
                  <AlertDescription>{sqlState.missingColumns.join(", ")}</AlertDescription>
                </Alert>
              )}
              <div className="relative">
                <pre className="max-h-72 overflow-auto rounded-md border bg-muted p-3 text-xs">{sqlState.sql}</pre>
                <Button
                  size="sm"
                  variant="outline"
                  className="absolute right-2 top-2"
                  onClick={() => copy(sqlState.sql, "SQL")}
                >
                  <Copy className="mr-1 h-3 w-3" />
                  Copiar SQL
                </Button>
              </div>
            </>
          )}
        </DialogBody>
      </DialogContent>
    </Dialog>
  )
}
