import { Suspense } from "react"
import { listSoapTemplates } from "@/actions/soap"
import { listAllClients } from "@/actions/admin/clients"
import { savedCallClientId } from "@/lib/soap/saved-call-client"
import { TableSkeleton } from "@/components/shared/table-skeleton"
import { SoapTemplatesClient } from "./soap-templates-client"

export default function SoapTemplatesPage() {
  return (
    <Suspense fallback={<TableSkeleton className="m-6" />}>
      <SoapTemplatesContent />
    </Suspense>
  )
}

async function SoapTemplatesContent() {
  const [templates, clients] = await Promise.all([listSoapTemplates(), listAllClients()])
  return (
    <SoapTemplatesClient
      templates={templates.map((row) => ({ ...row, clientId: savedCallClientId(row.context) }))}
      clients={clients.map((c) => ({ id: c.id, name: c.name, color: c.color }))}
    />
  )
}
