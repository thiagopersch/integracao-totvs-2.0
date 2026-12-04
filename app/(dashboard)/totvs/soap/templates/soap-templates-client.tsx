"use client"

import { useState } from "react"
import { useUrlParams } from "@/hooks/use-url-params"
import { PendingRegion } from "@/components/shared/pending-region"
import { PageHeader } from "@/components/shared/page-header"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import { Button } from "@/components/ui/button"
import { Badge } from "@/components/ui/badge"
import { EmptyState } from "@/components/shared/empty-state"
import { SavedCallGroups } from "@/components/soap/saved-call-groups"
import { Bookmark, Trash2, Play } from "lucide-react"
import Link from "next/link"
import { toast } from "@/lib/toast"
import { formatDate } from "@/utils/format"
import { deleteSoapTemplate } from "@/actions/soap"
import { WithTooltip } from "@/components/shared/with-tooltip"

export type TemplateItem = {
  id: string
  name: string
  description: string | null
  dataserver: string | null
  process: string | null
  method: string | null
  createdAt: Date
  clientId: string | null
}

export function SoapTemplatesClient({
  templates,
  clients,
}: {
  templates: TemplateItem[]
  clients: { id: string; name: string; color: string }[]
}) {
  const { isPending, refresh } = useUrlParams()
  const [removingId, setRemovingId] = useState<string | null>(null)

  async function handleDelete(id: string) {
    setRemovingId(id)
    const result = await deleteSoapTemplate(id)
    if (result.success) {
      toast.success("Template removido")
      refresh()
    } else {
      toast.error(result.error || "Erro ao remover template")
    }
    setRemovingId(null)
  }

  return (
    <div className="p-4 md:p-6">
      <PageHeader title="Templates SOAP" description="Templates de requisições SOAP salvos" />
      {templates.length === 0 ? (
        <EmptyState
          icon={Bookmark}
          title="Nenhum template"
          description="Salve requisições como templates para reutilizar depois"
        />
      ) : (
        <PendingRegion pending={isPending}>
          <SavedCallGroups
            items={templates}
            clients={clients}
            renderCard={(template) => (
              <Card key={template.id}>
                <CardHeader className="pb-2">
                  <CardTitle className="text-sm">{template.name}</CardTitle>
                </CardHeader>
                <CardContent>
                  {template.description && <p className="text-xs text-muted-foreground mb-2">{template.description}</p>}
                  <div className="flex items-center gap-2 mb-2">
                    {template.dataserver && (
                      <Badge variant="outline" className="text-xs">
                        {template.dataserver}
                      </Badge>
                    )}
                    {template.method && (
                      <Badge variant="outline" className="text-xs">
                        {template.method}
                      </Badge>
                    )}
                  </div>
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="whitespace-nowrap text-xs text-muted-foreground">
                      {formatDate(template.createdAt)}
                    </span>
                    <div className="flex items-center gap-1">
                      <Button
                        variant="outline"
                        size="sm"
                        nativeButton={false}
                        render={<Link href={`/totvs/soap/builder?template=${template.id}`} />}
                      >
                        <Play className="h-4 w-4 mr-1" /> Abrir no construtor
                      </Button>
                      <WithTooltip label="Excluir template" disabledSafe>
                        <Button
                          aria-label="Excluir template"
                          variant="ghost"
                          size="icon"
                          disabled={removingId === template.id}
                          onClick={() => handleDelete(template.id)}
                        >
                          <Trash2 className="h-4 w-4" />
                        </Button>
                      </WithTooltip>
                    </div>
                  </div>
                </CardContent>
              </Card>
            )}
          />
        </PendingRegion>
      )}
    </div>
  )
}
