"use client"

import Link from "next/link"
import { useMemo, useState, useTransition } from "react"
import { AlertTriangle, ArrowDown, ArrowUp, ArrowUpDown, Loader2, Search } from "lucide-react"
import { searchCrmContacts } from "@/actions/rubeus-crm"
import { PageHeader } from "@/components/shared/page-header"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Field, FieldLabel } from "@/components/ui/field"
import { Input } from "@/components/ui/input"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { Skeleton } from "@/components/ui/skeleton"
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table"
import { formatDocument, formatPhone } from "@/lib/masks"
import type { CrmSearchField } from "@/lib/rubeus-crm/mask"
import { TargetLabel } from "./target-label"
import type { CrmContact } from "@/lib/rubeus-crm/types"
import { toast } from "@/lib/toast"

export interface CrmTarget {
  channelId: string
  clientId: string
  clientName: string
  clientColor: string
  channelName: string
  origem: number
}

const FIELDS: { value: CrmSearchField; label: string; hint: string; placeholder: string }[] = [
  { value: "nome", label: "Nome", hint: "Mínimo de 3 letras; a busca é por trecho, sem diferenciar acentos.", placeholder: "Ex.: Maria da Silva" },
  { value: "nomeSocial", label: "Nome social", hint: "O CRM não filtra por nome social: buscamos pelo nome e filtramos o resultado aqui.", placeholder: "Nome social" },
  { value: "email", label: "E-mail", hint: "E-mail completo ou parte dele, com @.", placeholder: "nome@dominio.com" },
  { value: "cpf", label: "CPF", hint: "11 dígitos.", placeholder: "000.000.000-00" },
  { value: "cnpj", label: "CNPJ", hint: "14 dígitos.", placeholder: "00.000.000/0000-00" },
  { value: "telefone", label: "Telefone", hint: "Com DDD.", placeholder: "(00) 00000-0000" },
]

type SortKey = "nome" | "nomeSocial" | "cpf" | "email" | "telefone" | "origem"

export function CrmSearch({ targets }: { targets: CrmTarget[] }) {
  const [channelId, setChannelId] = useState(targets[0]?.channelId ?? "")
  const [field, setField] = useState<CrmSearchField>("nome")
  const [term, setTerm] = useState("")
  const [pending, startTransition] = useTransition()
  const [result, setResult] = useState<{ contacts: CrmContact[]; total: number; truncated: boolean; localNarrowing: boolean; term: string } | null>(null)
  const [sort, setSort] = useState<{ key: SortKey; dir: "asc" | "desc" }>({ key: "nome", dir: "asc" })

  const target = targets.find((t) => t.channelId === channelId)
  const fieldInfo = FIELDS.find((f) => f.value === field)!
  const targetItems = targets.map((t) => ({ value: t.channelId, label: <TargetLabel clientName={t.clientName} color={t.clientColor} detail={`${t.channelName} (origem ${t.origem})`} /> }))
  const fieldItems = FIELDS.map((f) => ({ value: f.value, label: f.label }))

  function submit() {
    if (!target || pending) return
    startTransition(async () => {
      const res = await searchCrmContacts({ clientId: target.clientId, channelId: target.channelId, field, term })
      if (!res.success) {
        toast.error(res.error)
        return
      }
      setResult({ contacts: res.contacts, total: res.total, truncated: res.truncated, localNarrowing: res.localNarrowing, term })
    })
  }

  const rows = useMemo(() => {
    const list = [...(result?.contacts ?? [])]
    const value = (c: CrmContact) => (c[sort.key] ?? "").toString().toLowerCase()
    list.sort((a, b) => value(a).localeCompare(value(b), "pt-BR", { numeric: true }) * (sort.dir === "asc" ? 1 : -1))
    return list
  }, [result, sort])

  function head(key: SortKey, label: string) {
    const Icon = sort.key !== key ? ArrowUpDown : sort.dir === "asc" ? ArrowUp : ArrowDown
    return (
      <TableHead>
        <button type="button" className="inline-flex items-center gap-1 font-medium" onClick={() => setSort((s) => ({ key, dir: s.key === key && s.dir === "asc" ? "desc" : "asc" }))}>
          {label} <Icon className="h-3 w-3 opacity-60" />
        </button>
      </TableHead>
    )
  }

  return (
    <>
      <PageHeader title="Contatos no CRM" description="Busca de contatos no CRM Rubeus do cliente. Cada busca fica registrada no histórico (os dados pesquisados aparecem mascarados)." />
      {targets.length === 0 ? (
        <p className="rounded-md border p-4 text-sm text-muted-foreground">Nenhum canal/API Rubeus ativo. Cadastre um em Clientes → ações → Canais/API Rubeus.</p>
      ) : (
        <form
          className="mb-6 grid gap-4 md:grid-cols-[2fr_1fr_2fr_auto] md:items-end"
          onSubmit={(e) => {
            e.preventDefault()
            submit()
          }}
        >
          <Field>
            <FieldLabel>Cliente / canal</FieldLabel>
            <Select items={targetItems} value={channelId} onValueChange={(v) => v && setChannelId(v)}>
              <SelectTrigger className="w-full">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {targetItems.map((i) => (
                  <SelectItem key={i.value} value={i.value}>
                    {i.label}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </Field>
          <Field>
            <FieldLabel>Buscar por</FieldLabel>
            <Select items={fieldItems} value={field} onValueChange={(v) => v && setField(v as CrmSearchField)}>
              <SelectTrigger className="w-full">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {fieldItems.map((i) => (
                  <SelectItem key={i.value} value={i.value}>
                    {i.label}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </Field>
          <Field>
            <FieldLabel htmlFor="crm-term">Valor</FieldLabel>
            <Input id="crm-term" value={term} maxLength={200} placeholder={fieldInfo.placeholder} onChange={(e) => setTerm(e.target.value)} autoComplete="off" />
          </Field>
          <Button type="submit" disabled={pending || !term.trim()}>
            {pending ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <Search className="mr-2 h-4 w-4" />}
            Buscar
          </Button>
          <p className="text-xs text-muted-foreground md:col-span-4">{fieldInfo.hint}</p>
        </form>
      )}

      {pending ? (
        <div className="space-y-2">
          <Skeleton className="h-9 w-full" />
          <Skeleton className="h-9 w-full" />
          <Skeleton className="h-9 w-full" />
        </div>
      ) : (
        result && target && (
          <div className="space-y-3">
            <div className="flex flex-wrap items-center gap-2 text-sm text-muted-foreground">
              <span>
                {result.total} contato(s) encontrado(s){result.truncated ? " — mostrando os 100 primeiros; refine a busca." : "."}
              </span>
              {result.localNarrowing && (
                <Badge variant="outline" className="gap-1">
                  <AlertTriangle className="h-3 w-3" /> nome social filtrado aqui
                </Badge>
              )}
            </div>
            <Table>
              <TableHeader>
                <TableRow>
                  {head("nome", "Nome")}
                  {head("nomeSocial", "Nome social")}
                  {head("cpf", "CPF")}
                  {head("email", "E-mail")}
                  {head("telefone", "Telefone")}
                  {head("origem", "Origem")}
                </TableRow>
              </TableHeader>
              <TableBody>
                {rows.length === 0 && (
                  <TableRow>
                    <TableCell colSpan={6} className="text-center text-muted-foreground">
                      Nenhum contato encontrado.
                    </TableCell>
                  </TableRow>
                )}
                {rows.map((c) => (
                  <TableRow key={c.id}>
                    <TableCell className="font-medium">
                      <Link className="underline-offset-2 hover:underline" href={`/rubeus/crm/contact/${target.clientId}/${c.id}?channel=${target.channelId}`}>
                        {c.nome}
                      </Link>
                      {c.mesclada && <Badge variant="outline" className="ml-2">mesclado</Badge>}
                    </TableCell>
                    <TableCell>{c.nomeSocial ?? "—"}</TableCell>
                    <TableCell>{c.cpf ? formatDocument(c.cpf) : c.cnpj ? formatDocument(c.cnpj) : "—"}</TableCell>
                    <TableCell className="max-w-64 truncate">{c.email ?? "—"}</TableCell>
                    <TableCell>{c.telefone ? formatPhone(c.telefone) : "—"}</TableCell>
                    <TableCell>{c.origem ?? "—"}</TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </div>
        )
      )}
    </>
  )
}
