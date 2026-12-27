import { Checkbox } from "@/components/ui/checkbox"
import { Label } from "@/components/ui/label"
import { tlsWarning } from "@/lib/tls-warning"

/** TPI/TPC: validação do certificado do portal. Ligada por padrão; desligar é só para portais de teste. */
export function TlsOption({ checked, onChange, portalLink }: { checked: boolean; onChange: (checked: boolean) => void; portalLink: string }) {
  const warning = tlsWarning(portalLink, checked)
  return (
    <div className="flex flex-col gap-1">
      <div className="flex items-center gap-2">
        <Checkbox id="useSsl" checked={checked} onCheckedChange={(v) => onChange(v === true)} />
        <Label htmlFor="useSsl">Validar certificado SSL</Label>
      </div>
      {warning && <p role="alert" className="text-sm text-destructive">{warning}</p>}
    </div>
  )
}
