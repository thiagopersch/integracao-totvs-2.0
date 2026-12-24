"use client"

import { useState } from "react"
import { anonymizePersonalData, findPersonalData } from "@/actions/privacy"
import { ConfirmDialog } from "@/components/shared/confirm-dialog"
import { PageHeader } from "@/components/shared/page-header"
import { Button } from "@/components/ui/button"
import { Card, CardContent } from "@/components/ui/card"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { toast } from "@/lib/toast"

type Found = Extract<Awaited<ReturnType<typeof findPersonalData>>, { success: true }>["data"]

const GROUPS = [
  { key: "users", label: "Usuário do sistema" },
  { key: "requesters", label: "Solicitante" },
  { key: "contacts", label: "Contato de cliente" },
  { key: "analysts", label: "Analista" },
] as const

export function PrivacyClient() {
  const [email, setEmail] = useState("")
  const [result, setResult] = useState<{ email: string; data: Found } | null>(null)
  const [busy, setBusy] = useState(false)
  const [confirming, setConfirming] = useState(false)
  const total = result ? GROUPS.reduce((sum, g) => sum + result.data[g.key].length, 0) : 0

  async function search(event: React.FormEvent) {
    event.preventDefault()
    setBusy(true)
    const response = await findPersonalData(email)
    setBusy(false)
    if (!response.success) return void toast.error(response.error)
    setResult({ email: email.trim(), data: response.data })
  }

  function download() {
    if (!result) return
    const url = URL.createObjectURL(new Blob([JSON.stringify(result.data, null, 2)], { type: "application/json" }))
    const link = document.createElement("a")
    link.href = url
    link.download = `dados-pessoais-${new Date().toISOString().slice(0, 10)}.json`
    link.click()
    URL.revokeObjectURL(url)
  }

  async function anonymize() {
    if (!result) return
    setBusy(true)
    const response = await anonymizePersonalData(result.email)
    setBusy(false)
    setConfirming(false)
    if (!response.success) return void toast.error(response.error)
    toast.success(`${response.count} registro(s) anonimizado(s)`)
    setResult(null)
    setEmail("")
  }

  return (
    <div className="space-y-4 p-4 md:p-6">
      <PageHeader title="Privacidade (LGPD)" description="Localizar, exportar e anonimizar os dados pessoais de um titular" />
      <form onSubmit={search} className="flex flex-wrap items-end gap-2">
        <div className="min-w-64 flex-1 space-y-1">
          <Label htmlFor="subject-email">E-mail do titular</Label>
          <Input id="subject-email" type="email" required value={email} onChange={(e) => setEmail(e.target.value)} />
        </div>
        <Button type="submit" disabled={busy}>
          Localizar
        </Button>
      </form>

      {result && total === 0 && <p className="text-sm text-muted-foreground">Nenhum registro com este e-mail.</p>}
      {result && total > 0 && (
        <>
          {GROUPS.map((group) =>
            result.data[group.key].map((record) => (
              <Card key={record.id}>
                <CardContent className="space-y-1 text-sm">
                  <p className="font-semibold">{group.label}</p>
                  <p className="break-words">{record.name}</p>
                  <p className="break-words text-muted-foreground">
                    {[record.email, "phone" in record ? record.phone : null].filter(Boolean).join(" · ")}
                  </p>
                </CardContent>
              </Card>
            ))
          )}
          <p className="text-sm text-muted-foreground">
            Textos livres (descrições de demandas, comentários, mensagens do portal) e os registros de auditoria não são alterados.
          </p>
          <div className="flex flex-wrap gap-2">
            <Button variant="outline" onClick={download}>
              Exportar em JSON
            </Button>
            <Button variant="destructive" onClick={() => setConfirming(true)}>
              Anonimizar
            </Button>
          </div>
        </>
      )}

      <ConfirmDialog
        open={confirming}
        onOpenChange={setConfirming}
        title="Anonimizar titular"
        description={`Nome, e-mail, telefone e foto de ${total} registro(s) serão substituídos. Não é possível desfazer.`}
        confirmLabel="Anonimizar"
        variant="destructive"
        loading={busy}
        onConfirm={anonymize}
      />
    </div>
  )
}
