import { LinkIcon } from "lucide-react"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"

/** One screen for every refusal (unknown, expired, revoked, paused, no cookie) — it must not tell them apart. */
export function ShareUnavailable({ description }: { description?: string }) {
  return (
    <div className="flex min-h-[70vh] items-center justify-center p-4">
      <Card className="w-full max-w-md text-center">
        <CardHeader className="space-y-2">
          <div className="mx-auto w-fit rounded-full bg-muted p-3">
            <LinkIcon className="h-8 w-8 text-muted-foreground" />
          </div>
          <CardTitle className="text-xl font-bold">Link indisponível</CardTitle>
          <CardDescription>
            {description ?? "Este link expirou, foi cancelado ou não existe. Peça um novo link a quem compartilhou com você."}
          </CardDescription>
        </CardHeader>
        <CardContent />
      </Card>
    </div>
  )
}

/** The link is valid but this module is switched off for it. */
export function ShareFeatureOff() {
  return <ShareUnavailable description="Este módulo não está liberado neste link." />
}
