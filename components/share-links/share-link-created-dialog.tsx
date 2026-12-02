"use client"

import { useState } from "react"
import { Check, Copy, ShieldAlert } from "lucide-react"
import { Alert, AlertDescription } from "@/components/ui/alert"
import { Button } from "@/components/ui/button"
import { Dialog, DialogBody, DialogContent, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog"
import { buildShareUrl } from "@/lib/share/url"

/** Shows the link once. The token only exists in this component's props: it is not stored anywhere else. */
export function ShareLinkCreatedDialog({
  result,
  onClose,
}: {
  result: { name: string; token: string; title?: string } | null
  onClose: () => void
}) {
  const [copied, setCopied] = useState(false)
  // The dialog only has a result after a click in the browser, so window is always defined here.
  const url = result ? buildShareUrl(window.location.origin, result.token) : ""

  async function copy() {
    await navigator.clipboard.writeText(url)
    setCopied(true)
    window.setTimeout(() => setCopied(false), 2000)
  }

  return (
    <Dialog open={!!result} onOpenChange={(open) => !open && onClose()}>
      <DialogContent size="md">
        <DialogHeader>
          <DialogTitle>{result?.title ?? "Link criado"}</DialogTitle>
        </DialogHeader>
        <DialogBody className="space-y-4">
          <p className="text-sm text-muted-foreground">
            Envie este endereço ao cliente. Ele entra direto, sem usuário nem senha{result ? ` (${result.name})` : ""}.
          </p>
          <div className="flex items-center gap-2">
            <code className="min-w-0 flex-1 break-all rounded-md bg-muted px-3 py-2 text-xs">{url}</code>
            <Button type="button" variant="outline" size="icon" onClick={copy} aria-label="Copiar link">
              {copied ? <Check className="h-4 w-4" /> : <Copy className="h-4 w-4" />}
            </Button>
          </div>
          <Alert variant="warning">
            <ShieldAlert />
            <AlertDescription>
              Este link não será mostrado de novo. Quem o tiver acessa os módulos liberados até ele expirar ou ser cancelado; para
              recuperar o acesso, gere um novo link.
            </AlertDescription>
          </Alert>
        </DialogBody>
        <DialogFooter>
          <Button onClick={onClose}>Concluir</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
