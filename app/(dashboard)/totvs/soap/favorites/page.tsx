import { Suspense } from "react"
import { listSoapFavorites } from "@/actions/soap"
import { listAllClients } from "@/actions/admin/clients"
import { savedCallClientId } from "@/lib/soap/saved-call-client"
import { TableSkeleton } from "@/components/shared/table-skeleton"
import { SoapFavoritesClient } from "./soap-favorites-client"

export default function SoapFavoritesPage() {
  return (
    <Suspense fallback={<TableSkeleton className="m-6" />}>
      <SoapFavoritesContent />
    </Suspense>
  )
}

async function SoapFavoritesContent() {
  const [favorites, clients] = await Promise.all([listSoapFavorites(), listAllClients()])
  return (
    <SoapFavoritesClient
      favorites={favorites.map((row) => ({ ...row, clientId: savedCallClientId(row.context) }))}
      clients={clients.map((c) => ({ id: c.id, name: c.name, color: c.color }))}
    />
  )
}
