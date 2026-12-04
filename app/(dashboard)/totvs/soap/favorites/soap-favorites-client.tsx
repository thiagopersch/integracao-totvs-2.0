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
import { Star, Trash2, Play } from "lucide-react"
import Link from "next/link"
import { toast } from "@/lib/toast"
import { formatDate } from "@/utils/format"
import { deleteSoapFavorite } from "@/actions/soap"
import { WithTooltip } from "@/components/shared/with-tooltip"

export type FavoriteItem = {
  id: string
  name: string
  dataserver: string | null
  process: string | null
  method: string | null
  createdAt: Date
  clientId: string | null
}

export function SoapFavoritesClient({
  favorites,
  clients,
}: {
  favorites: FavoriteItem[]
  clients: { id: string; name: string; color: string }[]
}) {
  const { isPending, refresh } = useUrlParams()
  const [removingId, setRemovingId] = useState<string | null>(null)

  async function handleRemove(id: string) {
    setRemovingId(id)
    const result = await deleteSoapFavorite(id)
    if (result.success) {
      toast.success("Removido dos favoritos")
      refresh()
    } else {
      toast.error(result.error || "Erro ao remover favorito")
    }
    setRemovingId(null)
  }

  return (
    <div className="p-4 md:p-6">
      <PageHeader title="Favoritos SOAP" description="Chamadas SOAP favoritas" />
      {favorites.length === 0 ? (
        <EmptyState
          icon={Star}
          title="Nenhum favorito"
          description="Marque chamadas como favoritas para acesso rápido"
        />
      ) : (
        <PendingRegion pending={isPending}>
          <SavedCallGroups
            items={favorites}
            clients={clients}
            renderCard={(fav) => (
              <Card key={fav.id}>
                <CardHeader className="pb-2">
                  <CardTitle className="text-sm">{fav.name}</CardTitle>
                </CardHeader>
                <CardContent>
                  <div className="flex items-center gap-2 mb-2">
                    {fav.dataserver && (
                      <Badge variant="outline" className="text-xs">
                        {fav.dataserver}
                      </Badge>
                    )}
                    {fav.method && (
                      <Badge variant="outline" className="text-xs">
                        {fav.method}
                      </Badge>
                    )}
                  </div>
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="whitespace-nowrap text-xs text-muted-foreground">{formatDate(fav.createdAt)}</span>
                    <div className="flex items-center gap-1">
                      <Button
                        variant="outline"
                        size="sm"
                        nativeButton={false}
                        render={<Link href={`/totvs/soap/builder?favorite=${fav.id}`} />}
                      >
                        <Play className="h-4 w-4 mr-1" /> Abrir no construtor
                      </Button>
                      <WithTooltip label="Excluir favorito" disabledSafe>
                        <Button
                          aria-label="Excluir favorito"
                          variant="ghost"
                          size="icon"
                          disabled={removingId === fav.id}
                          onClick={() => handleRemove(fav.id)}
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
