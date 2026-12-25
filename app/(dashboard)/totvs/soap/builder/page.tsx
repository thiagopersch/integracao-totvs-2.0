import { Suspense } from "react"
import { listAllSoapEndpointTypes } from "@/queries/admin/soap-endpoints"
import { listAllTbcs } from "@/actions/admin/tbcs"
import { listActiveClientsWithTbc } from "@/actions/admin/clients"
import { listAllSistemas } from "@/actions/admin/sistemas"
import { listAllDataservers } from "@/actions/admin/dataservers"
import { listAllProcesses } from "@/actions/admin/processes"
import { listSoapSavedCalls } from "@/actions/soap"
import { EditorSkeleton } from "@/components/shared/skeletons"
import { securitySettingsService } from "@/services/security-settings.service"
import { getRequestContext } from "@/lib/tenant"
import { SoapBuilderClient } from "./soap-builder-client"

export default function SoapBuilderPage() {
  return (
    <Suspense fallback={<EditorSkeleton className="m-6" />}>
      <SoapBuilderContent />
    </Suspense>
  )
}

async function SoapBuilderContent() {
  const [endpointTypes, tbcs, clients, sistemas, dataservers, processes, savedCalls] = await Promise.all([
    listAllSoapEndpointTypes(),
    listAllTbcs(),
    listActiveClientsWithTbc(),
    listAllSistemas(),
    listAllDataservers(),
    listAllProcesses(),
    listSoapSavedCalls(),
  ])
  // After the reads above, which make this render request-bound.
  const policy = await securitySettingsService.get((await getRequestContext()).organizationId)

  return (
    <SoapBuilderClient
      initialEndpointTypes={endpointTypes}
      initialTbcs={tbcs.map((tbc) => ({
        id: tbc.id,
        name: tbc.name,
        link: tbc.link,
        user: tbc.user,
        notRequiredLicense: tbc.notRequiredLicense,
        client: tbc.client ?? null,
      }))}
      initialClients={clients.map((c) => ({ id: c.id, name: c.name, color: c.color }))}
      initialSistemas={sistemas.map((s) => ({ id: s.id, code: s.code, internalName: s.internalName, externalName: s.externalName }))}
      initialDataservers={dataservers.map((d) => ({ id: d.id, code: d.code, name: d.name }))}
      initialProcesses={processes.map((p) => ({ id: p.id, code: p.code, name: p.name }))}
      savedFavorites={savedCalls.favorites}
      savedTemplates={savedCalls.templates}
      confirmWrites={policy.soapConfirmWrites}
    />
  )
}
