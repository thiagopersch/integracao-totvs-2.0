import type { useSoapStore } from "@/store/soap.store"

export type EndpointMethod = { id: string; method: string; label: string; active: boolean }
export type EndpointType = { id: string; type: string; label: string; suffix: string; active: boolean; methods: EndpointMethod[] }
export type TbcOption = {
  id: string
  name: string
  link: string
  user: string
  notRequiredLicense: boolean
  client: { id: string; name: string } | null
}
export type ClientOption = { id: string; name: string; color: string }
export type SistemaOption = { id: string; code: string; internalName: string; externalName: string }
export type DataserverOption = { id: string; code: string; name: string }
export type ProcessOption = { id: string; code: string; name: string }

export type SoapStoreState = ReturnType<typeof useSoapStore.getState>
