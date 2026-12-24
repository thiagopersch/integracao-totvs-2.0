"use client"

import { useEffect, useState } from "react"
import { Loader2, Search } from "lucide-react"
import { isCnpjLookupEnabled, lookupCnpj } from "@/actions/cnpj"
import { Button } from "@/components/ui/button"
import type { CompanyData } from "@/lib/cnpj-lookup"
import { toast } from "@/lib/toast"

/** Shown only while the admin keeps the lookup on and the field holds a full CNPJ. */
export function CnpjLookupButton({ document, onFound }: { document: string; onFound: (company: CompanyData) => void }) {
  const [enabled, setEnabled] = useState(false)
  const [loading, setLoading] = useState(false)

  useEffect(() => {
    void isCnpjLookupEnabled().then(setEnabled, () => setEnabled(false))
  }, [])

  if (!enabled || document.replace(/\D/g, "").length !== 14) return null

  async function run() {
    setLoading(true)
    const result = await lookupCnpj(document)
    setLoading(false)
    if (!result.success) return toast.error(result.error)
    onFound(result.company)
    toast.success("Campos vazios preenchidos pelo CNPJ")
  }

  return (
    <Button type="button" variant="outline" size="sm" className="w-fit" onClick={run} disabled={loading}>
      {loading ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <Search className="mr-2 h-4 w-4" />}
      Buscar dados do CNPJ
    </Button>
  )
}
